import { SeededRng } from '../rng.js';
import type { StageEnvironment, WorldTarget } from '../types.js';

export function createStage4(rng: SeededRng): {
  env: StageEnvironment;
  targets: WorldTarget[];
} {
  const windWx = Math.round((rng.next() < 0.5 ? -1 : 1) * rng.range(1.0, 2.5) * 10) / 10;
  const env: StageEnvironment = {
    stageId: 4,
    tempC: 16,
    pressureHpa: 1012,
    windSegments: [{ zStartM: 0, zEndM: 600, wxMps: windWx, wzMps: 0 }],
    rangeUnitInCard: 'm',
  };

  const zT1 = Math.round(rng.range(155, 195));
  const zT2 = Math.round(rng.range(205, 245));
  const zS1 = Math.round(rng.range(210, 250));
  const zS2 = Math.round(rng.range(260, 310));

  const targets: WorldTarget[] = [
    {
      id: 's4_toaster_1',
      stageId: 4,
      kind: 'toaster',
      label: 'Fliegender Toaster Alpha',
      shape: 'sphere',
      basePosition: { x: -12, y: 1.1, z: zT1 },
      radiusM: 0.24,
      heightM: 0.48,
      motion: {
        type: 'parabolic',
        startTimeS: 2,
        durationS: 5.2,
        repeatPeriodS: 10,
        vx: 4.8,
        vy: 5.5,
        vz: 0,
        gravity: 2.1,
      },
      destroyed: false,
      hitCount: 0,
      destroyedAtSimS: null,
    },
    {
      id: 's4_toaster_2',
      stageId: 4,
      kind: 'toaster',
      label: 'Fliegender Toaster Bravo',
      shape: 'sphere',
      basePosition: { x: 14, y: 1.2, z: zT2 },
      radiusM: 0.24,
      heightM: 0.48,
      motion: {
        type: 'parabolic',
        startTimeS: 5,
        durationS: 5.2,
        repeatPeriodS: 10,
        vx: -5.4,
        vy: 5.7,
        vz: 0,
        gravity: 2.1,
      },
      destroyed: false,
      hitCount: 0,
      destroyedAtSimS: null,
    },
    {
      id: 's4_toast_1',
      stageId: 4,
      kind: 'toast',
      label: 'Toastscheibe Links',
      shape: 'sphere',
      basePosition: { x: -8, y: 2.2, z: zS1 },
      radiusM: 0.2,
      heightM: 0.4,
      motion: {
        type: 'linear',
        startTimeS: 1,
        durationS: 4.5,
        repeatPeriodS: 9,
        vx: 3.6,
        vy: 0,
        vz: 0,
      },
      destroyed: false,
      hitCount: 0,
      destroyedAtSimS: null,
    },
    {
      id: 's4_toast_2',
      stageId: 4,
      kind: 'toast',
      label: 'Toastscheibe Rechts',
      shape: 'sphere',
      basePosition: { x: 9, y: 2.5, z: zS2 },
      radiusM: 0.2,
      heightM: 0.4,
      motion: {
        type: 'linear',
        startTimeS: 4,
        durationS: 4.5,
        repeatPeriodS: 9,
        vx: -4.0,
        vy: 0,
        vz: 0,
      },
      destroyed: false,
      hitCount: 0,
      destroyedAtSimS: null,
    },
  ];

  return { env, targets };
}
