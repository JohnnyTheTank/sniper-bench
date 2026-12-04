import { SeededRng } from '../rng.js';
import type { StageEnvironment, WorldTarget } from '../types.js';

export function createStage1(rng: SeededRng): {
  env: StageEnvironment;
  targets: WorldTarget[];
  fault: { elevMil: number; windMil: number };
  tracking: { elev: number; wind: number };
} {
  const elevSign = rng.next() < 0.5 ? -1 : 1;
  const windSign = rng.next() < 0.5 ? -1 : 1;
  const elevMil = Math.round(elevSign * rng.range(0.8, 2.2) * 10) / 10;
  const windMil = Math.round(windSign * rng.range(0.6, 1.8) * 10) / 10;
  // Verborgene Turm-Toleranz: tatsächliche Klickgröße weicht vom Nennwert ab.
  const trackElev = Math.round((1 + (rng.next() < 0.5 ? -1 : 1) * rng.range(0.03, 0.07)) * 1000) / 1000;
  const trackWind = Math.round((1 + (rng.next() < 0.5 ? -1 : 1) * rng.range(0.02, 0.05)) * 1000) / 1000;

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
      label: '100m Anschussscheibe (Tall Target)',
      shape: 'plane',
      basePosition: { x: 0, y: 1.2, z: 100 },
      radiusM: 0.7,
      widthM: 1.4,
      heightM: 2.2,
      bullseyeRadiusM: 0.04,
      motion: { type: 'static' },
      destroyed: false,
      hitCount: 0,
      destroyedAtSimS: null,
    },
  ];

  return { env, targets, fault: { elevMil, windMil }, tracking: { elev: trackElev, wind: trackWind } };
}
