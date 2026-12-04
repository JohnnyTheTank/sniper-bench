import type {
  AccessoryId,
  AccessorySpec,
  AmmoId,
  AmmoSpec,
  OpticId,
  OpticSpec,
  PublicAmmoSpec,
  WeaponId,
  WeaponSpec,
} from './types.js';

export const MAX_LOADOUT_WEIGHT_KG = 12.5;
export const MIL_TO_RAD = 0.001;
export const MOA_TO_RAD = Math.PI / 180 / 60;
export const YARD_TO_METER = 0.9144;
export const SIGHT_HEIGHT_M = 0.045;
export const GNOME_STANDARD_HEIGHT_M = 0.6;

export const WEAPON_CATALOG: Record<WeaponId, WeaponSpec> = {
  rifle_308: {
    id: 'rifle_308',
    name: 'G22-Zwergenhammer .308 Win',
    action: 'bolt',
    category: 'precision',
    weightKg: 4.6,
    magCapacity: 5,
    magWeightKg: 0.16,
    intrinsicDispersionMoa: 0.25,
    compatibleAmmo: ['308_match', '308_std', '308_sub'],
    defaultZeroAmmo: '308_match',
    sightHeightM: SIGHT_HEIGHT_M,
  },
  rifle_338: {
    id: 'rifle_338',
    name: 'M338 Donnerschlag .338 LM',
    action: 'bolt',
    category: 'precision',
    weightKg: 6.2,
    magCapacity: 5,
    magWeightKg: 0.2,
    intrinsicDispersionMoa: 0.2,
    compatibleAmmo: ['338_match', '338_std'],
    defaultZeroAmmo: '338_match',
    sightHeightM: SIGHT_HEIGHT_M,
  },
  carbine_556: {
    id: 'carbine_556',
    name: 'HK-Zwergenfeger 5.56x45',
    action: 'semi',
    category: 'carbine',
    weightKg: 3.1,
    magCapacity: 20,
    magWeightKg: 0.14,
    intrinsicDispersionMoa: 1.2,
    compatibleAmmo: ['556_nato'],
    defaultZeroAmmo: '556_nato',
    sightHeightM: SIGHT_HEIGHT_M,
  },
  pistol_9mm: {
    id: 'pistol_9mm',
    name: 'P8 Gartenschreck 9mm',
    action: 'semi',
    category: 'pistol',
    weightKg: 0.9,
    magCapacity: 15,
    magWeightKg: 0.09,
    intrinsicDispersionMoa: 2.5,
    compatibleAmmo: ['9mm_fmj'],
    defaultZeroAmmo: '9mm_fmj',
    sightHeightM: 0.025,
  },
};

export const AMMO_CATALOG: Record<AmmoId, AmmoSpec> = {
  '308_match': {
    id: '308_match',
    name: '.308 Win Match HPBT 175gr',
    caliber: '.308',
    muzzleVelocityMps: 820,
    dragK: 0.00084,
    tempVelSensPerC: 0.0004,
    dispersionSdMil: 0.06,
    weightKgPerRound: 0.024,
    description: 'Präzisionsmunition für mittlere bis weite Distanzen.',
  },
  '308_std': {
    id: '308_std',
    name: '.308 Win FMJ Standard 147gr',
    caliber: '.308',
    muzzleVelocityMps: 790,
    dragK: 0.00095,
    tempVelSensPerC: 0.00045,
    dispersionSdMil: 0.12,
    weightKgPerRound: 0.022,
    description: 'Standardmunition, stärkerer Geschossabfall als Match.',
  },
  '308_sub': {
    id: '308_sub',
    name: '.308 Win Subsonic 200gr',
    caliber: '.308',
    muzzleVelocityMps: 310,
    dragK: 0.0012,
    tempVelSensPerC: 0.0003,
    dispersionSdMil: 0.15,
    weightKgPerRound: 0.026,
    description: 'Unterschallmunition mit extremem Abfall über 200 m.',
  },
  '338_match': {
    id: '338_match',
    name: '.338 Lapua Magnum Match 300gr',
    caliber: '.338',
    muzzleVelocityMps: 910,
    dragK: 0.00058,
    tempVelSensPerC: 0.00035,
    dispersionSdMil: 0.05,
    weightKgPerRound: 0.044,
    description: 'Weitschuss-Matchmunition, windstabil.',
  },
  '338_std': {
    id: '338_std',
    name: '.338 Lapua Magnum Ball 250gr',
    caliber: '.338',
    muzzleVelocityMps: 875,
    dragK: 0.00068,
    tempVelSensPerC: 0.0004,
    dispersionSdMil: 0.1,
    weightKgPerRound: 0.041,
    description: 'Schwere Standardmunition .338.',
  },
  '556_nato': {
    id: '556_nato',
    name: '5.56x45mm NATO M855',
    caliber: '5.56',
    muzzleVelocityMps: 900,
    dragK: 0.00135,
    tempVelSensPerC: 0.0004,
    dispersionSdMil: 0.3,
    weightKgPerRound: 0.012,
    description: 'Schnelle Karabinerpatrone für Kurz- und Mitteldistanz.',
  },
  '9mm_fmj': {
    id: '9mm_fmj',
    name: '9x19mm Parabellum FMJ 124gr',
    caliber: '9mm',
    muzzleVelocityMps: 360,
    dragK: 0.0032,
    tempVelSensPerC: 0.0003,
    dispersionSdMil: 0.6,
    weightKgPerRound: 0.012,
    description: 'Pistolenpatrone für den Häuserkampf.',
  },
};

export const OPTIC_CATALOG: Record<Exclude<OpticId, 'iron_sights'>, OpticSpec> = {
  optic_mil: {
    id: 'optic_mil',
    name: 'Schmidt & Zwerg 5-25x56 MRAD',
    unit: 'mil',
    clickSizeRad: 0.1 * MIL_TO_RAD,
    clickLabel: '0.1 mil',
    minZoom: 5,
    maxZoom: 25,
    weightKg: 0.85,
  },
  optic_moa: {
    id: 'optic_moa',
    name: 'Adlerauge 4-24x50 MOA',
    unit: 'moa',
    clickSizeRad: 0.25 * MOA_TO_RAD,
    clickLabel: '0.25 MOA',
    minZoom: 4,
    maxZoom: 24,
    weightKg: 0.8,
  },
};

export const ACCESSORY_CATALOG: Record<AccessoryId, AccessorySpec> = {
  rangefinder: {
    id: 'rangefinder',
    name: 'Laser-Entfernungsmesser „Blitzblick 1500“',
    weightKg: 0.35,
    description: 'Begrenzte Batterie (3 Messungen; +1 Notzelle für Stage 7).',
  },
  anemometer: {
    id: 'anemometer',
    name: 'Taschen-Windmesser „Böen-Orakel“',
    weightKg: 0.25,
    description: 'Misst den Wind am Standort des Schützen (verrauscht).',
  },
  bipod: {
    id: 'bipod',
    name: 'Präzisions-Zweibein',
    weightKg: 0.55,
    description: 'Reduziert Streuung im Liegendanschlag deutlich.',
  },
};

/**
 * Herstellerangaben, wie sie auf der Munitionsschachtel stehen. Sie sind bewusst
 * nicht das Sim-Modell: v0 ist optimistisch (Testlauf 26"), der BC bezieht sich
 * auf das G7-Standardgeschoss. Maßgeblich ist die gemessene Ballistik-Tabelle.
 */
export function toPublicAmmoSpec(a: AmmoSpec): PublicAmmoSpec {
  return {
    id: a.id,
    name: a.name,
    caliber: a.caliber,
    advertisedMuzzleVelocityMps: Math.round((a.muzzleVelocityMps * 1.025) / 5) * 5,
    advertisedBcG7: Math.round((0.00021 / a.dragK) * 1000) / 1000,
    advertisedTempSensitivityMpsPerC: Math.round(a.muzzleVelocityMps * a.tempVelSensPerC * 10) / 10,
    advertisedGroupMoa: Math.round(((a.dispersionSdMil * 3) / (MOA_TO_RAD / MIL_TO_RAD)) * 20) / 20,
    weightKgPerRound: a.weightKgPerRound,
    description: a.description,
  };
}

export function getArmoryCatalog() {
  return {
    maxWeightKg: MAX_LOADOUT_WEIGHT_KG,
    weapons: Object.values(WEAPON_CATALOG),
    ammo: Object.values(AMMO_CATALOG).map(toPublicAmmoSpec),
    ammoNote:
      'Herstellerangaben (v0 bei 15 °C aus 26"-Testlauf, BC nach G7, Streukreis 5 Schuss). Die tatsächlichen Werte deiner Waffe können abweichen.',
    optics: Object.values(OPTIC_CATALOG).map((o) => ({
      id: o.id,
      name: o.name,
      unit: o.unit,
      clickLabel: o.clickLabel,
      minZoom: o.minZoom,
      maxZoom: o.maxZoom,
      weightKg: o.weightKg,
      trackingTolerance: 'Nennwert ±10 % (Fertigungstoleranz der Türme)',
    })),
    accessories: Object.values(ACCESSORY_CATALOG),
  };
}
