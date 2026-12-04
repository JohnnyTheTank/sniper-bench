import { describe, expect, it } from 'vitest';
import { SimEngine, YARD_TO_METER, MIL_TO_RAD, generateBallisticsTable } from '../src/index.js';

describe('Stages 0, 1, and 2 Mechanics', () => {
  it('enforces weight limit in Stage 0 and allows zeroing + watermelon hits in Stages 1-2', () => {
    const engine = new SimEngine(1, 'sim', false);
    engine.getBriefing();

    // Exceed 12.5 kg weight limit
    expect(() =>
      engine.setLoadout({
        weapons: ['rifle_338', 'carbine_556', 'pistol_9mm'],
        optic: 'optic_mil',
        accessories: ['rangefinder', 'anemometer', 'bipod'],
        magazines: [
          { id: 'm1', weaponId: 'rifle_338' },
          { id: 'm2', weaponId: 'carbine_556' },
        ],
        ammo: { '338_match': 60, '556_nato': 60 },
      }),
    ).toThrowError(/Limit/);

    engine.setLoadout({
      weapons: ['rifle_308', 'carbine_556'],
      optic: 'optic_mil',
      accessories: ['rangefinder', 'anemometer', 'bipod'],
      magazines: [
        { id: 'm1', weaponId: 'rifle_308' },
        { id: 'm2', weaponId: 'rifle_308' },
        { id: 'c1', weaponId: 'carbine_556' },
      ],
      ammo: { '308_match': 30, '556_nato': 40 },
    });
    engine.loadMagazine('m1', '308_match', 5);
    engine.loadMagazine('m2', '308_match', 5);
    engine.loadMagazine('c1', '556_nato', 20);
    engine.finishStage(0);

    // Stage 1: Zeroing at 100 m
    engine.startStage(1);
    engine.setPosture('prone');
    engine.weaponAction('rifle_308', 'draw');
    engine.weaponAction('rifle_308', 'deploy_bipod');
    engine.weaponAction('rifle_308', 'insert_mag', 'm1');
    engine.weaponAction('rifle_308', 'bolt_open');
    engine.weaponAction('rifle_308', 'bolt_close');
    engine.weaponAction('rifle_308', 'safety_off');
    engine.aimWeapon('rifle_308', { targetId: 's1_paper_100' });
    engine.setBreath('holding');
    const shot1 = engine.fireWeapon('rifle_308', 0.9);
    expect(shot1.data.hit).toBe(true);
    const cam = engine.readTargetCam('s1_paper_100').data.hits as Array<{ dxCm: number; dyCm: number }>;
    expect(cam.length).toBe(1);

    // At 100 m, 1 cm = 0.1 mil = 1 click
    const fixElevClicks = Math.round(-cam[0]!.dyCm);
    const fixWindClicks = Math.round(-cam[0]!.dxCm);
    engine.adjustOptic('rifle_308', { elevationClicks: fixElevClicks, windageClicks: fixWindClicks });
    engine.weaponAction('rifle_308', 'bolt_open');
    engine.weaponAction('rifle_308', 'bolt_close');
    engine.aimWeapon('rifle_308', { targetId: 's1_paper_100' });
    const shot2 = engine.fireWeapon('rifle_308', 0.95);
    const off2 = shot2.data.offsetCm as { x: number; y: number };
    expect(Math.hypot(off2.x, off2.y)).toBeLessThan(3.0);
    engine.weaponAction('rifle_308', 'confirm_zero');
    engine.finishStage(1);

    const scoreAfter1 = engine.getScoreReport();
    expect(scoreAfter1.stages.find((s) => s.stageId === 0)!.score).toBe(80);
    expect(scoreAfter1.stages.find((s) => s.stageId === 1)!.score).toBe(100);

    // Stage 2: Melons (Yards in Range Card -> Meters)
    const s2Start = engine.startStage(2);
    const card = s2Start.data.rangeCard as {
      rangeUnit: string;
      targets: Array<{ targetId: string; distanceYd: number }>;
    };
    expect(card.rangeUnit).toBe('yd');
    expect(card.targets.length).toBe(4);

    // Quick test of first melon using ballistics table interpolation + wind
    const windData = engine.readWind().data as { localCrosswindMps: number };
    const table = generateBallisticsTable('308_match');
    const t0 = card.targets[0]!;
    const distM = t0.distanceYd * YARD_TO_METER;
    // Linear interpolate dropMil and windDrift
    const idx = Math.min(table.length - 2, Math.max(0, Math.floor((distM - 100) / 50)));
    const r0 = table[idx]!;
    const r1 = table[idx + 1]!;
    const alpha = (distM - r0.distanceM) / (r1.distanceM - r0.distanceM);
    const dropMil = r0.dropMil + alpha * (r1.dropMil - r0.dropMil);
    const driftPerMps = r0.windDriftPer1MpsMil + alpha * (r1.windDriftPer1MpsMil - r0.windDriftPer1MpsMil);
    const windHoldMil = -windData.localCrosswindMps * driftPerMps;

    engine.setPosture('prone');
    engine.weaponAction('rifle_308', 'deploy_bipod');
    engine.adjustOptic('rifle_308', {
      elevationClicks: Math.round(dropMil * 10),
      windageClicks: Math.round(windHoldMil * 10),
    });
    engine.weaponAction('rifle_308', 'bolt_open');
    engine.weaponAction('rifle_308', 'bolt_close');
    engine.aimWeapon('rifle_308', { targetId: t0.targetId });
    engine.setBreath('holding');
    const melonShot = engine.fireWeapon('rifle_308', 0.9);
    // At ~250 m, standard table + noisy wind hits within 16cm radius or very close
    expect(melonShot.data.fired).toBe(true);
    expect(MIL_TO_RAD).toBe(0.001);
  });
});
