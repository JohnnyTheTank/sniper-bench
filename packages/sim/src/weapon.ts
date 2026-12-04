import { computeZeroElevationRad } from './ballistics.js';
import { AMMO_CATALOG, MIL_TO_RAD, OPTIC_CATALOG, WEAPON_CATALOG } from './catalog.js';
import {
  SimError,
  type AmmoId,
  type MagazineState,
  type OpticId,
  type Posture,
  type WeaponId,
  type WeaponState,
} from './types.js';

export function createWeaponState(
  weaponId: WeaponId,
  opticId: OpticId,
  faultElevMil = 0,
  faultWindMil = 0,
  tracking: { elev: number; wind: number } = { elev: 1, wind: 1 },
): WeaponState {
  const spec = WEAPON_CATALOG[weaponId];
  const zeroAmmo = AMMO_CATALOG[spec.defaultZeroAmmo];
  const zeroBaseElevRad = computeZeroElevationRad(zeroAmmo, spec.sightHeightM, 100);

  let opticState;
  if (opticId === 'iron_sights') {
    opticState = {
      id: 'iron_sights' as const,
      unit: 'mil' as const,
      clickSizeRad: 0.1 * MIL_TO_RAD,
      elevationClicks: 0,
      windageClicks: 0,
      zoom: 1,
      minZoom: 1,
      maxZoom: 1,
      zeroBaseElevRad,
      faultElevRad: 0,
      faultWindRad: 0,
      trackingElev: 1,
      trackingWind: 1,
      zeroConfirmed: true,
    };
  } else {
    const opticSpec = OPTIC_CATALOG[opticId];
    opticState = {
      id: opticId,
      unit: opticSpec.unit,
      clickSizeRad: opticSpec.clickSizeRad,
      elevationClicks: 0,
      windageClicks: 0,
      zoom: 10,
      minZoom: opticSpec.minZoom,
      maxZoom: opticSpec.maxZoom,
      zeroBaseElevRad,
      faultElevRad: faultElevMil * MIL_TO_RAD,
      faultWindRad: faultWindMil * MIL_TO_RAD,
      trackingElev: tracking.elev,
      trackingWind: tracking.wind,
      zeroConfirmed: faultElevMil === 0 && faultWindMil === 0,
    };
  }

  return {
    id: weaponId,
    action: spec.action,
    holstered: true,
    safety: 'safe',
    boltState: 'closed',
    chamber: 'empty',
    chamberedAmmo: null,
    insertedMagId: null,
    malfunction: 'none',
    tapMagDone: false,
    slideLocked: false,
    bipodDeployed: false,
    aimTarget: null,
    optic: opticState,
    shotsFired: 0,
  };
}

export type WeaponActionName =
  | 'draw'
  | 'holster'
  | 'safety_on'
  | 'safety_off'
  | 'insert_mag'
  | 'eject_mag'
  | 'rip_mag'
  | 'bolt_open'
  | 'bolt_close'
  | 'rack_slide'
  | 'tap_mag'
  | 'lock_slide'
  | 'deploy_bipod'
  | 'stow_bipod'
  | 'confirm_zero';

export interface WeaponActionContext {
  posture: Posture;
  hasBipod: boolean;
  magazines: Map<string, MagazineState>;
  magId?: string;
}

export function applyWeaponAction(
  weapon: WeaponState,
  action: WeaponActionName,
  ctx: WeaponActionContext,
): { timeCostS: number; detail: string; zeroErrorMil?: number } {
  switch (action) {
    case 'draw': {
      if (!weapon.holstered) {
        throw new SimError(409, 'WEAPON_ALREADY_DRAWN', `Waffe ${weapon.id} ist bereits gezogen.`);
      }
      weapon.holstered = false;
      return { timeCostS: 1.0, detail: `${weapon.id} gezogen (Sicherheitshebel auf SAFE).` };
    }
    case 'holster': {
      if (weapon.holstered) {
        throw new SimError(409, 'WEAPON_ALREADY_HOLSTERED', `Waffe ${weapon.id} ist bereits geholstert.`);
      }
      if (weapon.safety !== 'safe') {
        throw new SimError(409, 'SAFETY_OFF', 'Vor dem Holstern muss die Sicherung aktiviert werden (safety_on).');
      }
      weapon.holstered = true;
      weapon.aimTarget = null;
      return { timeCostS: 1.0, detail: `${weapon.id} geholstert.` };
    }
    case 'safety_on': {
      if (weapon.holstered) {
        throw new SimError(409, 'WEAPON_HOLSTERED', 'Waffe zuerst ziehen (draw).');
      }
      weapon.safety = 'safe';
      return { timeCostS: 0.3, detail: `${weapon.id} gesichert.` };
    }
    case 'safety_off': {
      if (weapon.holstered) {
        throw new SimError(409, 'WEAPON_HOLSTERED', 'Waffe zuerst ziehen (draw).');
      }
      if (weapon.malfunction !== 'none') {
        throw new SimError(409, 'WEAPON_MALFUNCTION', `Störung (${weapon.malfunction}) zuerst beheben!`);
      }
      weapon.safety = 'fire';
      return { timeCostS: 0.3, detail: `${weapon.id} entsichert (FEUERBEREIT).` };
    }
    case 'insert_mag': {
      if (weapon.holstered) {
        throw new SimError(409, 'WEAPON_HOLSTERED', 'Waffe zuerst ziehen (draw).');
      }
      if (weapon.insertedMagId) {
        throw new SimError(409, 'MAG_ALREADY_INSERTED', 'Es steckt bereits ein Magazin in der Waffe.');
      }
      if (weapon.malfunction === 'double_feed') {
        throw new SimError(409, 'DOUBLE_FEED_LOCKED', 'Doppelzuführung aktiv – zuerst Verschluss leeren (rack_slide).');
      }
      if (!ctx.magId) {
        throw new SimError(400, 'MISSING_MAG_ID', 'magId erforderlich für insert_mag.');
      }
      const mag = ctx.magazines.get(ctx.magId);
      if (!mag) {
        throw new SimError(404, 'MAG_NOT_FOUND', `Magazin ${ctx.magId} existiert nicht.`);
      }
      if (mag.weaponId !== weapon.id) {
        throw new SimError(409, 'INCOMPATIBLE_MAG', `Magazin ${ctx.magId} passt nicht zu ${weapon.id}.`);
      }
      if (mag.insertedInWeapon) {
        throw new SimError(409, 'MAG_IN_USE', `Magazin ${ctx.magId} ist bereits eingesetzt.`);
      }
      weapon.insertedMagId = mag.id;
      mag.insertedInWeapon = weapon.id;
      return { timeCostS: 1.5, detail: `Magazin ${mag.id} (${mag.rounds.length} Schuss) eingesetzt.` };
    }
    case 'eject_mag': {
      if (weapon.holstered) {
        throw new SimError(409, 'WEAPON_HOLSTERED', 'Waffe zuerst ziehen.');
      }
      if (!weapon.insertedMagId) {
        throw new SimError(409, 'NO_MAG_INSERTED', 'Kein Magazin eingesetzt.');
      }
      if (weapon.malfunction === 'double_feed') {
        throw new SimError(
          409,
          'MAG_STUCK_USE_RIP_MAG',
          'Magazin klemmt durch Doppelzuführung! Drill: lock_slide → rip_mag → rack_slide.',
        );
      }
      const mag = ctx.magazines.get(weapon.insertedMagId)!;
      mag.insertedInWeapon = null;
      weapon.insertedMagId = null;
      return { timeCostS: 1.2, detail: `Magazin ${mag.id} (Rest: ${mag.rounds.length}) entnommen.` };
    }
    case 'rip_mag': {
      if (weapon.holstered) {
        throw new SimError(409, 'WEAPON_HOLSTERED', 'Waffe zuerst ziehen.');
      }
      if (!weapon.insertedMagId) {
        throw new SimError(409, 'NO_MAG_INSERTED', 'Kein Magazin eingesetzt.');
      }
      if (weapon.malfunction === 'double_feed' && !weapon.slideLocked) {
        throw new SimError(409, 'SLIDE_NOT_LOCKED', 'Bei Doppelzuführung zuerst lock_slide ausführen!');
      }
      const mag = ctx.magazines.get(weapon.insertedMagId)!;
      mag.insertedInWeapon = null;
      weapon.insertedMagId = null;
      return { timeCostS: 1.6, detail: `Klemmendes Magazin ${mag.id} herausgerissen.` };
    }
    case 'bolt_open': {
      if (weapon.holstered) {
        throw new SimError(409, 'WEAPON_HOLSTERED', 'Waffe zuerst ziehen.');
      }
      if (weapon.action !== 'bolt') {
        throw new SimError(409, 'NOT_BOLT_ACTION', 'Halbautomat: nutze rack_slide statt bolt_open.');
      }
      if (weapon.boltState === 'open') {
        throw new SimError(409, 'BOLT_ALREADY_OPEN', 'Kammerstängel ist bereits geöffnet.');
      }
      weapon.boltState = 'open';
      const ejected = weapon.chamber !== 'empty' ? weapon.chamber : null;
      weapon.chamber = 'empty';
      weapon.chamberedAmmo = null;
      if (weapon.malfunction === 'failure_to_fire') {
        weapon.malfunction = 'none';
      }
      return {
        timeCostS: 0.7,
        detail: ejected ? `Verschluss geöffnet (${ejected} ausgeworfen).` : 'Verschluss geöffnet.',
      };
    }
    case 'bolt_close': {
      if (weapon.holstered) {
        throw new SimError(409, 'WEAPON_HOLSTERED', 'Waffe zuerst ziehen.');
      }
      if (weapon.action !== 'bolt') {
        throw new SimError(409, 'NOT_BOLT_ACTION', 'Halbautomat: nutze rack_slide statt bolt_close.');
      }
      if (weapon.boltState === 'closed') {
        throw new SimError(409, 'BOLT_ALREADY_CLOSED', 'Verschluss ist bereits geschlossen.');
      }
      weapon.boltState = 'closed';
      const chambered = feedTopRound(weapon, ctx.magazines);
      return {
        timeCostS: 0.7,
        detail: chambered ? `Verschluss geschlossen, Patrone ${chambered} zugeführt.` : 'Verschluss geschlossen (Kammer leer).',
      };
    }
    case 'tap_mag': {
      if (weapon.holstered) {
        throw new SimError(409, 'WEAPON_HOLSTERED', 'Waffe zuerst ziehen.');
      }
      if (!weapon.insertedMagId) {
        throw new SimError(409, 'NO_MAG_INSERTED', 'Kein Magazin zum Festklopfen eingesetzt.');
      }
      weapon.tapMagDone = true;
      return { timeCostS: 0.5, detail: 'Magazinboden angeschlagen (Tap).' };
    }
    case 'lock_slide': {
      if (weapon.holstered) {
        throw new SimError(409, 'WEAPON_HOLSTERED', 'Waffe zuerst ziehen.');
      }
      if (weapon.action !== 'semi') {
        throw new SimError(409, 'NOT_SEMI_AUTO', 'lock_slide gilt nur für Halbautomaten.');
      }
      weapon.slideLocked = true;
      weapon.boltState = 'open';
      return { timeCostS: 0.7, detail: 'Schlitten/Verschluss hinten arretiert.' };
    }
    case 'rack_slide': {
      if (weapon.holstered) {
        throw new SimError(409, 'WEAPON_HOLSTERED', 'Waffe zuerst ziehen.');
      }
      if (weapon.action !== 'semi') {
        throw new SimError(409, 'NOT_SEMI_AUTO', 'Repetierer: nutze bolt_open und bolt_close.');
      }
      if (weapon.malfunction === 'failure_to_fire') {
        if (!weapon.tapMagDone) {
          throw new SimError(
            409,
            'TAP_MAG_REQUIRED',
            'Zündversager-Drill erfordert zuerst tap_mag, danach rack_slide (Tap-Rack)!',
          );
        }
        weapon.malfunction = 'none';
        weapon.tapMagDone = false;
        weapon.chamber = 'empty';
        weapon.chamberedAmmo = null;
        const fed = feedTopRound(weapon, ctx.magazines);
        return {
          timeCostS: 0.9,
          detail: fed ? `Zündversager beseitigt, ${fed} zugeführt.` : 'Zündversager ausgeworfen, Magazin leer.',
        };
      }
      if (weapon.malfunction === 'double_feed') {
        if (!weapon.slideLocked) {
          throw new SimError(409, 'SLIDE_NOT_LOCKED', 'Doppelzuführung: zuerst lock_slide!');
        }
        if (weapon.insertedMagId) {
          throw new SimError(409, 'MAG_STUCK_USE_RIP_MAG', 'Doppelzuführung: vor rack_slide zuerst rip_mag ausführen!');
        }
        weapon.malfunction = 'none';
        weapon.slideLocked = false;
        weapon.boltState = 'closed';
        weapon.chamber = 'empty';
        weapon.chamberedAmmo = null;
        return { timeCostS: 1.0, detail: 'Doppelzuführung geräumt! Jetzt neues Magazin einsetzen und durchladen.' };
      }

      // Normal rack_slide
      weapon.slideLocked = false;
      weapon.boltState = 'closed';
      const prev = weapon.chamber !== 'empty' ? weapon.chamber : null;
      weapon.chamber = 'empty';
      weapon.chamberedAmmo = null;
      const fed = feedTopRound(weapon, ctx.magazines);
      return {
        timeCostS: 0.8,
        detail: `${prev ? 'Patrone ausgeworfen; ' : ''}${fed ? `${fed} zugeführt.` : 'Kammer leer.'}`,
      };
    }
    case 'deploy_bipod': {
      if (!ctx.hasBipod) {
        throw new SimError(409, 'MISSING_EQUIPMENT', 'Kein Zweibein in der Ausrüstung.');
      }
      if (ctx.posture !== 'prone') {
        throw new SimError(409, 'MUST_BE_PRONE', 'Zweibein kann nur liegend (prone) ausgeklappt werden.');
      }
      weapon.bipodDeployed = true;
      return { timeCostS: 1.0, detail: 'Zweibein ausgeklappt.' };
    }
    case 'stow_bipod': {
      weapon.bipodDeployed = false;
      return { timeCostS: 0.7, detail: 'Zweibein eingeklappt.' };
    }
    case 'confirm_zero': {
      const netElevRad =
        weapon.optic.elevationClicks * weapon.optic.clickSizeRad * weapon.optic.trackingElev + weapon.optic.faultElevRad;
      const netWindRad =
        weapon.optic.windageClicks * weapon.optic.clickSizeRad * weapon.optic.trackingWind + weapon.optic.faultWindRad;
      const errMil = Math.hypot(netElevRad, netWindRad) / MIL_TO_RAD;
      // Slip turret scale so current dial becomes 0/0 reference for Stage 2-7 DOPE
      weapon.optic.faultElevRad = netElevRad;
      weapon.optic.faultWindRad = netWindRad;
      weapon.optic.elevationClicks = 0;
      weapon.optic.windageClicks = 0;
      weapon.optic.zeroConfirmed = true;
      return {
        timeCostS: 0.5,
        detail: `Nullpunkt bestätigt (Restabweichung ${errMil.toFixed(2)} mil). Türme auf neue 0/0-Referenz genullt.`,
        zeroErrorMil: errMil,
      };
    }
  }
}

export function feedTopRound(weapon: WeaponState, magazines: Map<string, MagazineState>): AmmoId | null {
  if (!weapon.insertedMagId) return null;
  const mag = magazines.get(weapon.insertedMagId);
  if (!mag || mag.rounds.length === 0) return null;
  const round = mag.rounds.shift()!;
  weapon.chamber = 'live';
  weapon.chamberedAmmo = round;
  return round;
}

export function assertReadyToFire(weapon: WeaponState): void {
  if (weapon.holstered) {
    throw new SimError(409, 'WEAPON_HOLSTERED', 'Waffe ist geholstert (draw).');
  }
  if (weapon.malfunction !== 'none') {
    throw new SimError(409, 'WEAPON_MALFUNCTION', `Aktive Waffenstörung: ${weapon.malfunction}.`);
  }
  if (weapon.safety === 'safe') {
    throw new SimError(409, 'SAFETY_ON', 'Waffe ist gesichert (safety_off erforderlich).');
  }
  if (weapon.boltState === 'open') {
    throw new SimError(409, 'BOLT_OPEN', 'Verschluss ist offen (bolt_close bzw. rack_slide erforderlich).');
  }
  if (weapon.chamber === 'empty') {
    throw new SimError(409, 'CHAMBER_EMPTY', 'Patronenlager ist leer (durchladen erforderlich).');
  }
  if (weapon.chamber === 'spent') {
    throw new SimError(409, 'SPENT_CASING_IN_CHAMBER', 'Leere Hülse im Patronenlager (repetieren erforderlich).');
  }
  if (weapon.chamber === 'dud') {
    throw new SimError(409, 'WEAPON_MALFUNCTION', 'Zündversager in der Kammer (Störungsdrill erforderlich).');
  }
  if (!weapon.aimTarget) {
    throw new SimError(409, 'NOT_AIMED', 'Vor dem Schuss muss gezielt werden (POST /weapons/{id}/aim).');
  }
}
