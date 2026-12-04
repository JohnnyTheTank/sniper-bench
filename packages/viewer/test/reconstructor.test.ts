import { describe, expect, it } from 'vitest';
import { SimEngine, type SimEvent } from '@sniper-bench/sim';
import { parseJsonlEvents, reconstructStateAt } from '../src/reconstructor.js';

describe('Viewer Replay Reconstructor', () => {
  it('matches live SimEngine score, ammo, posture, and hits identically at every simTimeS checkpoint', () => {
    const engine = new SimEngine(1, 'sim', false);
    const checkpoints: Array<{
      simTimeS: number;
      score: number;
      magRoundsRemaining: number;
      hitsTotal: number;
      posture: string;
    }> = [];

    const snap = () => {
      const st = engine.getStateSnapshot();
      const sc = engine.getScoreReport();
      checkpoints.push({
        simTimeS: st.simTimeS,
        score: sc.totalScore,
        magRoundsRemaining: st.weapons[0]?.magRoundsRemaining ?? 0,
        hitsTotal: sc.hitsTotal,
        posture: st.soldier.posture,
      });
    };

    engine.getBriefing();
    engine.setLoadout({
      weapons: ['rifle_308'],
      optic: 'optic_mil',
      accessories: ['rangefinder', 'anemometer', 'bipod'],
      magazines: [{ id: 'm1', weaponId: 'rifle_308' }],
      ammo: { '308_match': 10 },
    });
    engine.loadMagazine('m1', '308_match', 5);
    snap();

    engine.finishStage(0);
    engine.startStage(1);
    engine.setPosture('prone');
    engine.weaponAction('rifle_308', 'draw');
    engine.weaponAction('rifle_308', 'deploy_bipod');
    engine.weaponAction('rifle_308', 'insert_mag', 'm1');
    engine.weaponAction('rifle_308', 'bolt_open');
    engine.weaponAction('rifle_308', 'bolt_close');
    engine.weaponAction('rifle_308', 'safety_off');
    engine.aimWeapon('rifle_308', { targetId: 's1_paper_100' });
    engine.fireWeapon('rifle_308', 0.9);
    snap();

    const cam = engine.readTargetCam('s1_paper_100').data.hits as Array<{ dxCm: number; dyCm: number }>;
    engine.adjustOptic('rifle_308', {
      elevationClicks: Math.round(-cam[0]!.dyCm),
      windageClicks: Math.round(-cam[0]!.dxCm),
    });
    engine.weaponAction('rifle_308', 'bolt_open');
    engine.weaponAction('rifle_308', 'bolt_close');
    engine.aimWeapon('rifle_308', { targetId: 's1_paper_100' });
    engine.fireWeapon('rifle_308', 0.98);
    engine.weaponAction('rifle_308', 'confirm_zero');
    engine.finishStage(1);
    snap();

    const events = engine.getEvents();
    for (const cp of checkpoints) {
      const rec = reconstructStateAt(engine.world, events, cp.simTimeS, 'sim');
      expect(rec.liveScoreEstimate).toBe(cp.score);
      expect(rec.activeWeapon.magRoundsRemaining).toBe(cp.magRoundsRemaining);
      expect(rec.hitsCount).toBe(cp.hitsTotal);
      expect(rec.soldier.posture).toBe(cp.posture);
    }
  });

  it('parses offline JSONL event stream safely even with a truncated crash trailing line', () => {
    const engine = new SimEngine(2, 'sim', false);
    engine.getBriefing();
    engine.setLoadout({
      weapons: ['rifle_308'],
      optic: 'optic_mil',
      accessories: ['bipod'],
      magazines: [{ id: 'm1', weaponId: 'rifle_308' }],
      ammo: { '308_match': 5 },
    });
    const fullEvents: SimEvent[] = engine.getEvents();
    const jsonlWithCrashTail = fullEvents.map((e) => JSON.stringify(e)).join('\n') + '\n{"seq":999,"truncated":';

    const parsed = parseJsonlEvents(jsonlWithCrashTail);
    expect(parsed.length).toBe(fullEvents.length);

    const lastT = parsed[parsed.length - 1]!.simTimeS;
    const rec = reconstructStateAt(engine.world, parsed, lastT, 'sim');
    expect(rec.liveScoreEstimate).toBe(engine.getScoreReport().totalScore);
  });
});
