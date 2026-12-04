import { SeededRng } from '../rng.js';
import type { StageEnvironment, WindSegment, WorldTarget } from '../types.js';

export function createStage7(rng: SeededRng): {
  env: StageEnvironment;
  targets: WorldTarget[];
} {
  const slantRangeM = Math.round(rng.range(1030, 1170));
  const inclineDeg = Math.round(rng.range(17, 24) * 10) / 10;
  const inclineRad = (inclineDeg * Math.PI) / 180;
  const horizZ = Math.round(slantRangeM * Math.cos(inclineRad) * 100) / 100;
  const targetY = Math.round((0.38 + slantRangeM * Math.sin(inclineRad)) * 100) / 100;
  const xCenter = Math.round(rng.range(-12, 12) * 10) / 10;

  const isCold = rng.next() < 0.5;
  const tempC = isCold ? Math.round(rng.range(-5, 2)) : Math.round(rng.range(30, 37));
  const pressureHpa = Math.round(rng.range(975, 1022));

  const s1End = Math.round(horizZ * 0.33);
  const s2End = Math.round(horizZ * 0.66);
  const w1 = Math.round((rng.next() < 0.5 ? -1 : 1) * rng.range(1.5, 4.2) * 10) / 10;
  const w2 = Math.round((rng.next() < 0.5 ? -1 : 1) * rng.range(1.8, 4.8) * 10) / 10;
  const w3 = Math.round((rng.next() < 0.5 ? -1 : 1) * rng.range(1.2, 3.8) * 10) / 10;

  const windSegments: WindSegment[] = [
    { zStartM: 0, zEndM: s1End, wxMps: w1, wzMps: 0 },
    { zStartM: s1End, zEndM: s2End, wxMps: w2, wzMps: 0 },
    { zStartM: s2End, zEndM: horizZ + 250, wxMps: w3, wzMps: 0 },
  ];

  const env: StageEnvironment = {
    stageId: 7,
    tempC,
    pressureHpa,
    windSegments,
    shotLimit: 1,
    rangeUnitInCard: 'm',
  };

  const phaseOffsetRad = Math.round(rng.range(0, Math.PI * 2) * 1000) / 1000;
  const amplitudeX = Math.round(rng.range(1.1, 1.6) * 100) / 100;
  const periodS = Math.round(rng.range(5.2, 7.0) * 10) / 10;
  const targets: WorldTarget[] = [
    {
      id: 's7_pinata',
      stageId: 7,
      kind: 'pinata',
      label: 'Goldene Esel-Piñata',
      shape: 'sphere',
      basePosition: { x: xCenter, y: targetY, z: horizZ },
      radiusM: 0.36,
      heightM: 0.72,
      bullseyeRadiusM: 0.15,
      motion: {
        type: 'pendulum',
        amplitudeX,
        periodS,
        phaseOffsetRad,
      },
      destroyed: false,
      hitCount: 0,
      destroyedAtSimS: null,
    },
  ];

  return { env, targets };
}
