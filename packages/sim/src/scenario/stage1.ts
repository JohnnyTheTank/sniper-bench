import { SeededRng } from '../rng.js';
import type { StageEnvironment, WorldTarget } from '../types.js';

export function createStage1(rng: SeededRng): {
  env: StageEnvironment;
  targets: WorldTarget[];
  fault: { elevMil: number; windMil: number };
} {
  const elevSign = rng.next() < 0.5 ? -1 : 1;
  const windSign = rng.next() < 0.5 ? -1 : 1;
  const elevMil = Math.round(elevSign * rng.range(0.8, 2.2) * 10) / 10;
  const windMil = Math.round(windSign * rng.range(0.6, 1.8) * 10) / 10;

  const env: StageEnvironment = {
    stageId: 1,
    tempC: 15,
    pressureHpa: 1013.25,
    windSegments: [{ zStartM: 0, zEndM: 200, wxMps: 0, wzMps: 0 }],
    rangeUnitInCard: 'm',
  };

  const targets: WorldTarget[] = [
    {
      id: 's1_paper_100',
      stageId: 1,
      kind: 'paper',
      label: '100m Anschussscheibe',
      shape: 'plane',
      basePosition: { x: 0, y: 0.6, z: 100 },
      radiusM: 0.5,
      widthM: 1.0,
      heightM: 1.0,
      bullseyeRadiusM: 0.04,
      motion: { type: 'static' },
      destroyed: false,
      hitCount: 0,
      destroyedAtSimS: null,
    },
  ];

  return { env, targets, fault: { elevMil, windMil } };
}
