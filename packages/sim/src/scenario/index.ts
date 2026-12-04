import { deriveSeed, SeededRng } from '../rng.js';
import type { RunMode, WorldDefinition } from '../types.js';
import { createBriefing } from './stage0.js';
import { createStage1 } from './stage1.js';
import { createStage2 } from './stage2.js';
import { createStage3 } from './stage3.js';
import { createStage4 } from './stage4.js';
import { createStage5 } from './stage5.js';
import { createStage7 } from './stage7.js';

export function buildWorldDefinition(seed: number, mode: RunMode = 'sim', blitzOnly = false): WorldDefinition {
  const rng0 = new SeededRng(deriveSeed(seed, 'stage0'));
  const rng1 = new SeededRng(deriveSeed(seed, 'stage1'));
  const rng2 = new SeededRng(deriveSeed(seed, 'stage2'));
  const rng3 = new SeededRng(deriveSeed(seed, 'stage3'));
  const rng4 = new SeededRng(deriveSeed(seed, 'stage4'));
  const rng5 = new SeededRng(deriveSeed(seed, 'stage5'));
  const rng7 = new SeededRng(deriveSeed(seed, 'stage7'));

  const briefing = createBriefing(rng0);
  const s1 = createStage1(rng1);
  const s2 = createStage2(rng2);
  const s3 = createStage3(rng3, briefing.roe);
  const s4 = createStage4(rng4);
  const s5 = createStage5(rng5);
  const s7 = createStage7(rng7);

  return {
    seed,
    mode,
    blitzOnly,
    briefing,
    environments: {
      1: s1.env,
      2: s2.env,
      3: s3.env,
      4: s4.env,
      5: s5.env,
      7: s7.env,
    },
    targets: [
      ...s1.targets,
      ...s2.targets,
      ...s3.targets,
      ...s4.targets,
      ...s5.targets,
      ...s7.targets,
    ],
    walls: [...s5.walls],
    waypoints: [
      {
        id: 'firing_line',
        stageId: 0,
        name: 'Schießlinie Basis',
        position: { x: 0, y: 0, z: 0 },
      },
      ...s5.waypoints,
    ],
    stage1Fault: s1.fault,
    opticTracking: s1.tracking,
    stage5MalfunctionShots: {
      failureToFireShot: 2,
      doubleFeedShot: 5,
    },
    chaosSchedule: {
      stage2WindShiftAfterShots: s2.windShiftAfterShots,
      stage2ShiftedWind: s2.shiftedWind,
      stage2CeasefireAfterShots: s2.ceasefireAfterShots,
      stage3SpoofAfterStart: true,
      stage5CeasefireAfterRoom1: true,
    },
  };
}
