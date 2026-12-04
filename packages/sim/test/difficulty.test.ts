import { describe, expect, it } from 'vitest';
import { buildWorldDefinition, getArmoryCatalog, SimEngine, stage3PriorityFor } from '../src/index.js';

function setupRifle(engine: SimEngine) {
  engine.getBriefing();
  engine.setLoadout({
    weapons: ['rifle_338', 'pistol_9mm'],
    optic: 'optic_mil',
    accessories: ['rangefinder', 'anemometer', 'bipod'],
    magazines: [
      { id: 'r1', weaponId: 'rifle_338' },
      { id: 'p1', weaponId: 'pistol_9mm' },
    ],
    ammo: { '338_match': 10, '9mm_fmj': 10 },
  });
  engine.loadMagazine('r1', '338_match', 5);
  engine.finishStage(0);
}

describe('Schwierigkeit: keine Modell-Lecks, verdeckte Größen', () => {
  it('liefert im Katalog nur Herstellerangaben statt Modellkonstanten', () => {
    const cat = getArmoryCatalog();
    for (const a of cat.ammo) {
      expect(a).not.toHaveProperty('dragK');
      expect(a).not.toHaveProperty('tempVelSensPerC');
      expect(a).not.toHaveProperty('muzzleVelocityMps');
      expect(a.advertisedBcG7).toBeGreaterThan(0);
    }
    for (const o of cat.optics) {
      expect(o).not.toHaveProperty('clickSizeRad');
    }
  });

  it('erzeugt je Seed unterschiedliche Einsatzregeln und schließt Überläufer/Schildträger aus', () => {
    const orders = new Set<string>();
    for (let seed = 1; seed <= 8; seed++) {
      const w = buildWorldDefinition(seed);
      orders.add(w.briefing.roe.stage3PriorityOrder.join('>'));
      const s3 = w.targets.filter((t) => t.stageId === 3);
      for (const t of s3) {
        const prio = stage3PriorityFor(w.briefing.roe, t);
        expect(prio !== null, `${t.id} kind=${t.kind}`).toBe(t.kind === 'gnome_hostile');
      }
      expect(s3.find((t) => t.armband === 'weiss')!.kind).toBe('gnome_friendly');
    }
    expect(orders.size).toBeGreaterThan(2);
  });

  it('verweigert Zielen per targetId in Stage 3 und gibt keine Entfernungen preis', () => {
    const engine = new SimEngine(3, 'sim', false);
    setupRifle(engine);
    engine.startStage(3);
    engine.weaponAction('rifle_338', 'draw');
    expect(() => engine.aimWeapon('rifle_338', { targetId: 's3_gnome_a' })).toThrowError(/targetId/);
    const aim = engine.aimWeapon('rifle_338', { azimuthDeg: 1, elevationDeg: 0 });
    expect(aim.data.aimTarget).not.toHaveProperty('distanceHintM');
  });

  it('zeigt in Stage 4 Radarspuren statt Bewegungsgleichungen und in Stage 7 keine Pendelphase', () => {
    const engine = new SimEngine(2, 'sim', false);
    setupRifle(engine);
    const s4 = engine.startStage(4).data.rangeCard as { targets: Array<Record<string, unknown>> };
    for (const t of s4.targets) {
      expect(t).not.toHaveProperty('motion');
      expect(t).not.toHaveProperty('basePosition');
      expect((t.radarTrack as unknown[]).length).toBe(5);
    }
    const s7 = engine.startStage(7).data.rangeCard as { targets: Array<Record<string, unknown>> };
    expect(s7.targets[0]).not.toHaveProperty('motion');
    expect(JSON.stringify(s7.targets[0])).not.toContain('phaseOffset');
  });

  it('verstellt die Treffpunktlage um Nennklick × verborgenen Turmfaktor', () => {
    const engine = new SimEngine(4, 'sim', false);
    setupRifle(engine);
    const tracking = buildWorldDefinition(4).opticTracking;
    expect(Math.abs(tracking.elev - 1)).toBeGreaterThanOrEqual(0.03);
    engine.startStage(1);
    engine.setPosture('prone');
    engine.weaponAction('rifle_338', 'draw');
    engine.weaponAction('rifle_338', 'deploy_bipod');
    engine.weaponAction('rifle_338', 'insert_mag', 'r1');
    engine.weaponAction('rifle_338', 'safety_off');
    const shoot = () => {
      engine.weaponAction('rifle_338', 'bolt_open');
      engine.weaponAction('rifle_338', 'bolt_close');
      engine.aimWeapon('rifle_338', { targetId: 's1_paper_100' });
      engine.setBreath('holding');
      const r = engine.fireWeapon('rifle_338', 0.9);
      engine.setBreath('normal');
      return r.data.offsetCm as { x: number; y: number };
    };
    const a = shoot();
    engine.adjustOptic('rifle_338', { elevationClicks: 80, windageClicks: 0 });
    const b = shoot();
    // 80 Nennklicks = 80 cm auf 100 m; gemessen ≈ 80 cm × Faktor (± Streuung)
    expect((b.y - a.y) / 80).toBeCloseTo(tracking.elev, 1);
  });
});
