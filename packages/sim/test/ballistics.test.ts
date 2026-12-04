import { describe, expect, it } from 'vitest';
import {
  AMMO_CATALOG,
  MIL_TO_RAD,
  SIGHT_HEIGHT_M,
  airDensityRatio,
  computeZeroElevationRad,
  effectiveMuzzleVelocity,
  generateBallisticsTable,
  simulateShot,
} from '../src/index.js';

describe('Ballistics RK4 Core', () => {
  it('zeros accurately at 100 m under ISA conditions', () => {
    const ammo = AMMO_CATALOG['308_match'];
    const zeroElev = computeZeroElevationRad(ammo, SIGHT_HEIGHT_M, 100);
    const res = simulateShot({
      ammoId: '308_match',
      muzzlePos: { x: 0, y: 1.0 - SIGHT_HEIGHT_M, z: 0 },
      boreElevationRad: zeroElev,
      boreAzimuthRad: 0,
      tempC: 15,
      pressureHpa: 1013.25,
      windSegments: [],
      stageTimeS: 0,
      targets: [
        {
          id: 'p100',
          stageId: 1,
          kind: 'paper',
          label: '100m',
          shape: 'plane',
          basePosition: { x: 0, y: 1.0, z: 100 },
          radiusM: 0.5,
          widthM: 1.0,
          heightM: 1.0,
          motion: { type: 'static' },
          destroyed: false,
          hitCount: 0,
          destroyedAtSimS: null,
        },
      ],
      walls: [],
    });

    expect(res.hitKind).toBe('target');
    expect(Math.abs(res.offsetFromCenterM!.x)).toBeLessThan(0.001);
    expect(Math.abs(res.offsetFromCenterM!.y)).toBeLessThan(0.002);
  });

  it('matches hand calculation for drop & drag at 500 m', () => {
    const table = generateBallisticsTable('308_match');
    const row500 = table.find((r) => r.distanceM === 500)!;
    // Compare time-of-flight and drop against 0.5*g*t^2 approximation minus sight/zero offset
    // With v0 = 820 m/s and drag, velocity at 500 m < 820 m/s, TOF > 500/820 = 0.610 s
    expect(row500.timeOfFlightS).toBeGreaterThan(500 / 820);
    expect(row500.timeOfFlightS).toBeLessThan(0.95);
    expect(row500.velocityMps).toBeLessThan(820);
    expect(row500.dropMil).toBeGreaterThan(2.0);
    expect(row500.dropMil).toBeLessThan(5.0);
    // Verify consistency between dropCm and dropMil at 500 m: dropCm ≈ tan(dropMil*1e-3) * 50000
    const expectedCm = Math.tan(row500.dropMil * MIL_TO_RAD) * 50000;
    expect(Math.abs(row500.dropCm - expectedCm)).toBeLessThan(0.2);
  });

  it('deflects bullet downwind proportionally to crosswind', () => {
    const ammo = AMMO_CATALOG['308_match'];
    const zeroElev = computeZeroElevationRad(ammo, SIGHT_HEIGHT_M, 100);
    const res = simulateShot({
      ammoId: '308_match',
      muzzlePos: { x: 0, y: 1.5 - SIGHT_HEIGHT_M, z: 0 },
      boreElevationRad: zeroElev + 3.0 * MIL_TO_RAD,
      boreAzimuthRad: 0,
      tempC: 15,
      pressureHpa: 1013.25,
      windSegments: [{ zStartM: 0, zEndM: 1000, wxMps: 4.0, wzMps: 0 }],
      stageTimeS: 0,
      targets: [
        {
          id: 'wall500',
          stageId: 2,
          kind: 'paper',
          label: '500m',
          shape: 'plane',
          basePosition: { x: 0, y: 1.5, z: 500 },
          radiusM: 10,
          widthM: 20,
          heightM: 20,
          motion: { type: 'static' },
          destroyed: false,
          hitCount: 0,
          destroyedAtSimS: null,
        },
      ],
      walls: [],
    });

    expect(res.hitKind).toBe('target');
    // Positive crosswind (+x) pushes impact to +x
    expect(res.impactPoint.x).toBeGreaterThan(0.4);
    expect(res.impactPoint.x).toBeLessThan(2.0);
  });

  it('produces less perpendicular drop on uphill shot (cosine effect) and higher impact in hot air', () => {
    expect(airDensityRatio(35, 1013.25)).toBeLessThan(airDensityRatio(-5, 1013.25));
    expect(effectiveMuzzleVelocity(AMMO_CATALOG['338_match'], 35)).toBeGreaterThan(
      effectiveMuzzleVelocity(AMMO_CATALOG['338_match'], -5),
    );

    const ammo = AMMO_CATALOG['338_match'];
    const zeroElev = computeZeroElevationRad(ammo, SIGHT_HEIGHT_M, 100);
    const slantD = 800;
    const inclineRad = (25 * Math.PI) / 180;
    const horizD = slantD * Math.cos(inclineRad);
    const upY = 1.0 + slantD * Math.sin(inclineRad);

    // Table drop at 800 m flat (Tabelle endet bei 800 m)
    const row1000 = generateBallisticsTable('338_match').find((r) => r.distanceM === 800)!;

    // Fire uphill with FULL flat drop angle (without cosine correction) -> should hit HIGH above target
    const resNoCosine = simulateShot({
      ammoId: '338_match',
      muzzlePos: { x: 0, y: 1.0 - SIGHT_HEIGHT_M, z: 0 },
      boreElevationRad: inclineRad + zeroElev + row1000.dropMil * MIL_TO_RAD,
      boreAzimuthRad: 0,
      tempC: 15,
      pressureHpa: 1013.25,
      windSegments: [],
      stageTimeS: 0,
      targets: [
        {
          id: 'uphill',
          stageId: 7,
          kind: 'paper',
          label: 'uphill',
          shape: 'plane',
          basePosition: { x: 0, y: upY, z: horizD },
          radiusM: 20,
          widthM: 40,
          heightM: 40,
          motion: { type: 'static' },
          destroyed: false,
          hitCount: 0,
          destroyedAtSimS: null,
        },
      ],
      walls: [],
    });

    // Cosine rule predicts hitting ~ (1 - cos(25°)) * dropM high (~0.094 * dropM)
    expect(resNoCosine.offsetFromCenterM!.y).toBeGreaterThan(0.15);
  });
});
