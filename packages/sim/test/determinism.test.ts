import { describe, expect, it } from 'vitest';
import { SimEngine } from '../src/index.js';

function runDeterministicScript(seed: number): string {
  const e = new SimEngine(seed, 'sim', true);
  e.getBriefing();
  e.setLoadout({
    weapons: ['rifle_308'],
    optic: 'optic_mil',
    accessories: ['rangefinder', 'anemometer', 'bipod'],
    magazines: [{ id: 'm1', weaponId: 'rifle_308' }],
    ammo: { '308_match': 10 },
  });
  e.loadMagazine('m1', '308_match', 5);
  e.finishStage(0);
  e.startStage(1);
  e.setPosture('prone');
  e.weaponAction('rifle_308', 'draw');
  e.weaponAction('rifle_308', 'deploy_bipod');
  e.weaponAction('rifle_308', 'insert_mag', 'm1');
  e.weaponAction('rifle_308', 'bolt_open');
  e.weaponAction('rifle_308', 'bolt_close');
  e.weaponAction('rifle_308', 'safety_off');
  e.aimWeapon('rifle_308', { targetId: 's1_paper_100' });
  e.setBreath('holding');
  e.fireWeapon('rifle_308', 0.85);
  e.wait(2.5);
  e.adjustOptic('rifle_308', { elevationClicks: 10, windageClicks: -5 });
  e.weaponAction('rifle_308', 'confirm_zero');
  e.finishStage(1);
  e.finishRun('completed');
  return e.getEventsHash();
}

describe('Simulation Determinism', () => {
  it('produces identical SHA-256 event hash for identical seed and commands', () => {
    const hashA = runDeterministicScript(42);
    const hashB = runDeterministicScript(42);
    const hashOtherSeed = runDeterministicScript(43);

    expect(hashA).toBe(hashB);
    expect(hashA).not.toBe(hashOtherSeed);
  });
});
