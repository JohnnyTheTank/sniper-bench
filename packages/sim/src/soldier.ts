import { MOA_TO_RAD, WEAPON_CATALOG } from './catalog.js';
import type { Posture, SoldierState, WeaponState } from './types.js';

export function getEyeHeightM(posture: Posture): number {
  switch (posture) {
    case 'standing':
      return 1.65;
    case 'kneeling':
      return 1.1;
    case 'prone':
      return 0.38;
  }
}

export function createInitialSoldierState(): SoldierState {
  return {
    posture: 'standing',
    position: { x: 0, y: 0, z: 0 },
    waypointId: 'firing_line',
    facingDeg: 0,
    heartRateBpm: 65,
    breath: 'normal',
    breathHeldSec: 0,
  };
}

export function advanceSoldierPhysiology(soldier: SoldierState, deltaSimS: number): { forcedGasp: boolean } {
  let forcedGasp = false;
  if (deltaSimS <= 0) return { forcedGasp };

  // Exponential decay toward resting HR 65 bpm (tau = 20 s)
  const decay = Math.exp(-deltaSimS / 20);
  soldier.heartRateBpm = Math.round((65 + (soldier.heartRateBpm - 65) * decay) * 10) / 10;

  if (soldier.breath === 'holding') {
    soldier.breathHeldSec += deltaSimS;
    if (soldier.breathHeldSec >= 12) {
      soldier.breath = 'normal';
      soldier.breathHeldSec = 0;
      soldier.heartRateBpm = Math.min(180, soldier.heartRateBpm + 20);
      forcedGasp = true;
    }
  }
  return { forcedGasp };
}

export function computeSwaySigmaRad(soldier: SoldierState, weapon: WeaponState): number {
  const spec = WEAPON_CATALOG[weapon.id];
  const baseIntrinsicRad = spec.intrinsicDispersionMoa * MOA_TO_RAD;

  let postureFactor = 1.0;
  if (soldier.posture === 'standing') postureFactor = 3.2;
  else if (soldier.posture === 'kneeling') postureFactor = 1.7;
  else if (soldier.posture === 'prone') postureFactor = weapon.bipodDeployed ? 0.35 : 0.85;

  // Heart rate stress above 70 bpm
  const hrStress = Math.max(0, soldier.heartRateBpm - 70) / 60;
  const hrFactor = 1 + hrStress * 1.4;

  // Breath hold factor: 0..8s optimal (0.45x), >8s hypoxia tremor (3.0x)
  let breathFactor = 1.0;
  if (soldier.breath === 'holding') {
    breathFactor = soldier.breathHeldSec <= 8 ? 0.45 : 3.0;
  }

  return baseIntrinsicRad * postureFactor * hrFactor * breathFactor;
}
