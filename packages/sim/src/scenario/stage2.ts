import { SeededRng } from '../rng.js';
import type { StageEnvironment, WindSegment, WorldTarget } from '../types.js';

export function createStage2(rng: SeededRng): {
  env: StageEnvironment;
  targets: WorldTarget[];
  shiftedWind: WindSegment[];
  windShiftAfterShots: number;
  ceasefireAfterShots: number;
} {
  const tempC = Math.round(rng.range(4, 33));
  const pressureHpa = Math.round(rng.range(988, 1026));
  const windDir = rng.next() < 0.5 ? -1 : 1;
  const wx = Math.round(windDir * rng.range(2.2, 4.8) * 10) / 10;
  const wz = Math.round(rng.range(-1.5, 1.5) * 10) / 10;

  const shiftedWx = Math.round(-windDir * rng.range(2.5, 4.5) * 10) / 10;
  // Fernes Windsegment: weht anders als am Schützenstand (Gelände, Waldkante).
  const farWx = Math.round((wx * rng.range(0.2, 1.6) + rng.range(-1.2, 1.2)) * 10) / 10;
  const shiftedFarWx = Math.round((shiftedWx * rng.range(0.3, 1.5) + rng.range(-1, 1)) * 10) / 10;
  const splitZ = Math.round(rng.range(300, 420));

  const env: StageEnvironment = {
    stageId: 2,
    tempC,
    pressureHpa,
    windSegments: [
      { zStartM: 0, zEndM: splitZ, wxMps: wx, wzMps: wz },
      { zStartM: splitZ, zEndM: 1000, wxMps: farWx, wzMps: wz },
    ],
    rangeUnitInCard: 'yd',
  };

  const bands: Array<[number, number]> = [
    [220, 290],
    [360, 440],
    [530, 620],
    [700, 790],
  ];

  const targets: WorldTarget[] = bands.map(([minZ, maxZ], idx) => {
    const z = Math.round(rng.range(minZ, maxZ));
    const x = Math.round(rng.range(-10, 10) * 10) / 10;
    const y = Math.round(rng.range(0.7, 1.3) * 100) / 100;
    return {
      id: `s2_melon_${idx + 1}`,
      stageId: 2,
      kind: 'watermelon',
      label: `Wassermelone #${idx + 1}`,
      shape: 'sphere',
      basePosition: { x, y, z },
      radiusM: 0.16,
      heightM: 0.32,
      motion: { type: 'static' },
      destroyed: false,
      hitCount: 0,
      destroyedAtSimS: null,
    };
  });

  return {
    env,
    targets,
    shiftedWind: [
      { zStartM: 0, zEndM: splitZ, wxMps: shiftedWx, wzMps: wz },
      { zStartM: splitZ, zEndM: 1000, wxMps: shiftedFarWx, wzMps: wz },
    ],
    windShiftAfterShots: 2,
    ceasefireAfterShots: 3,
  };
}
