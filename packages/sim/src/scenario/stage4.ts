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

  // Bahnparameter je Seed (Schwerkraft der Toaster ist bewusst nicht 9,81 – Raketenantrieb).
  const g1 = Math.round(rng.range(1.7, 2.6) * 100) / 100;
  const g2 = Math.round(rng.range(1.7, 2.6) * 100) / 100;
  const vy1 = Math.round(((g1 * 5.2) / 2) * rng.range(1.0, 1.06) * 100) / 100;
  const vy2 = Math.round(((g2 * 5.2) / 2) * rng.range(1.0, 1.06) * 100) / 100;
  const vxT1 = Math.round(rng.range(4.2, 5.6) * 100) / 100;
  const vxT2 = -Math.round(rng.range(4.4, 5.8) * 100) / 100;
  const vxS1 = Math.round(rng.range(3.0, 4.4) * 100) / 100;
  const vxS2 = -Math.round(rng.range(3.2, 4.6) * 100) / 100;
  const vyS1 = Math.round(rng.range(-0.25, 0.25) * 100) / 100;
  const vyS2 = Math.round(rng.range(-0.25, 0.25) * 100) / 100;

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
        vx: vxT1,
        vy: vy1,
        vz: 0,
        gravity: g1,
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
        vx: vxT2,
        vy: vy2,
        vz: 0,
        gravity: g2,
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
        vx: vxS1,
        vy: vyS1,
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
        vx: vxS2,
        vy: vyS2,
        vz: 0,
      },
      destroyed: false,
      hitCount: 0,
      destroyedAtSimS: null,
    },
  ];

  // Radar: 5 verrauschte Messpunkte aus dem ersten Sichtbarkeitsfenster (σ = 2 cm quer, 5 cm längs).
  for (const t of targets) {
    const m = t.motion;
    const start = m.startTimeS ?? 0;
    const dur = m.durationS ?? 4;
    const track: NonNullable<WorldTarget['radarTrack']> = [];
    for (let i = 0; i < 5; i++) {
      const localT = Math.round(dur * (0.1 + 0.2 * i) * 100) / 100;
      const g = m.type === 'parabolic' ? (m.gravity ?? 0) : 0;
      const x = t.basePosition.x + (m.vx ?? 0) * localT;
      const y = t.basePosition.y + (m.vy ?? 0) * localT - 0.5 * g * localT * localT;
      const z = t.basePosition.z + (m.vz ?? 0) * localT;
      track.push({
        stageTimeS: Math.round((start + localT) * 100) / 100,
        x: Math.round((x + rng.gaussian(0, 0.02)) * 1000) / 1000,
        y: Math.round((y + rng.gaussian(0, 0.02)) * 1000) / 1000,
        z: Math.round((z + rng.gaussian(0, 0.05)) * 100) / 100,
      });
    }
    t.radarTrack = track;
  }

  return { env, targets };
}
