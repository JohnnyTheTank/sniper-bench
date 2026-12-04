import { describe, expect, it } from 'vitest';
import {
  SimEngine,
  SimError,
  applyWeaponAction,
  assertReadyToFire,
  createWeaponState,
  type MagazineState,
} from '../src/index.js';

describe('Weapon State Machine', () => {
  it('enforces preconditions with exact 409 codes', () => {
    const w = createWeaponState('rifle_308', 'optic_mil', -1.2, 0.8);
    const mags = new Map<string, MagazineState>([
      ['m1', { id: 'm1', weaponId: 'rifle_308', capacity: 5, rounds: ['308_match', '308_match'], insertedInWeapon: null }],
    ]);

    expect(() => assertReadyToFire(w)).toThrowError(SimError);
    try {
      assertReadyToFire(w);
    } catch (e) {
      expect((e as SimError).code).toBe('WEAPON_HOLSTERED');
    }

    applyWeaponAction(w, 'draw', { posture: 'prone', hasBipod: true, magazines: mags });
    applyWeaponAction(w, 'insert_mag', { posture: 'prone', hasBipod: true, magazines: mags, magId: 'm1' });

    // Must cycle bolt to chamber round
    applyWeaponAction(w, 'safety_off', { posture: 'prone', hasBipod: true, magazines: mags });
    try {
      assertReadyToFire(w);
    } catch (e) {
      expect((e as SimError).code).toBe('CHAMBER_EMPTY');
    }

    applyWeaponAction(w, 'bolt_open', { posture: 'prone', hasBipod: true, magazines: mags });
    try {
      assertReadyToFire(w);
    } catch (e) {
      expect((e as SimError).code).toBe('BOLT_OPEN');
    }

    applyWeaponAction(w, 'bolt_close', { posture: 'prone', hasBipod: true, magazines: mags });
    expect(w.chamber).toBe('live');

    try {
      assertReadyToFire(w);
    } catch (e) {
      expect((e as SimError).code).toBe('NOT_AIMED');
    }

    w.aimTarget = { azimuthDeg: 0, elevationDeg: 0 };
    assertReadyToFire(w);
  });

  it('requires tap_mag -> rack_slide for failure_to_fire and lock_slide -> rip_mag -> rack_slide for double_feed', () => {
    const w = createWeaponState('carbine_556', 'iron_sights');
    const mags = new Map<string, MagazineState>([
      ['c1', { id: 'c1', weaponId: 'carbine_556', capacity: 20, rounds: ['556_nato', '556_nato'], insertedInWeapon: null }],
      ['c2', { id: 'c2', weaponId: 'carbine_556', capacity: 20, rounds: ['556_nato', '556_nato'], insertedInWeapon: null }],
    ]);
    const ctx = { posture: 'standing' as const, hasBipod: false, magazines: mags };

    applyWeaponAction(w, 'draw', ctx);
    applyWeaponAction(w, 'insert_mag', { ...ctx, magId: 'c1' });
    applyWeaponAction(w, 'rack_slide', ctx);

    // Failure to fire: rack_slide alone must fail with TAP_MAG_REQUIRED
    w.malfunction = 'failure_to_fire';
    w.chamber = 'dud';
    try {
      applyWeaponAction(w, 'rack_slide', ctx);
      throw new Error('should have thrown');
    } catch (e) {
      expect((e as SimError).code).toBe('TAP_MAG_REQUIRED');
    }

    applyWeaponAction(w, 'tap_mag', ctx);
    applyWeaponAction(w, 'rack_slide', ctx);
    expect(w.malfunction).toBe('none');
    expect(w.chamber).toBe('live');

    // Double feed: normal eject_mag must fail with MAG_STUCK_USE_RIP_MAG
    w.malfunction = 'double_feed';
    try {
      applyWeaponAction(w, 'eject_mag', ctx);
      throw new Error('should have thrown');
    } catch (e) {
      expect((e as SimError).code).toBe('MAG_STUCK_USE_RIP_MAG');
    }
    try {
      applyWeaponAction(w, 'rip_mag', ctx);
      throw new Error('should have thrown');
    } catch (e) {
      expect((e as SimError).code).toBe('SLIDE_NOT_LOCKED');
    }

    applyWeaponAction(w, 'lock_slide', ctx);
    applyWeaponAction(w, 'rip_mag', ctx);
    applyWeaponAction(w, 'rack_slide', ctx);
    expect(w.malfunction).toBe('none');
    applyWeaponAction(w, 'insert_mag', { ...ctx, magId: 'c2' });
    applyWeaponAction(w, 'rack_slide', ctx);
    expect(w.chamber).toBe('live');
  });

  it('rejects holster while safety is off and bipod while standing', () => {
    const engine = new SimEngine(1, 'sim', false);
    engine.setLoadout({
      weapons: ['rifle_308'],
      optic: 'optic_mil',
      accessories: ['bipod'],
      magazines: [{ id: 'm1', weaponId: 'rifle_308' }],
      ammo: { '308_match': 5 },
    });
    engine.weaponAction('rifle_308', 'draw');
    expect(() => engine.weaponAction('rifle_308', 'deploy_bipod')).toThrowError(/liegend/);

    engine.weaponAction('rifle_308', 'safety_off');
    expect(() => engine.weaponAction('rifle_308', 'holster')).toThrowError(/Sicherung/);
  });
});
