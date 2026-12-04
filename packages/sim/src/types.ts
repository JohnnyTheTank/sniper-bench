export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type WeaponId = 'rifle_308' | 'rifle_338' | 'carbine_556' | 'pistol_9mm';
export type AmmoId = '308_match' | '308_std' | '308_sub' | '338_match' | '338_std' | '556_nato' | '9mm_fmj';
export type OpticId = 'optic_mil' | 'optic_moa' | 'iron_sights';
export type AccessoryId = 'rangefinder' | 'anemometer' | 'bipod';
export type OpticUnit = 'mil' | 'moa';

export type Posture = 'standing' | 'kneeling' | 'prone';
export type BreathState = 'normal' | 'holding';
export type SafetyState = 'safe' | 'fire';
export type BoltState = 'closed' | 'open';
export type ChamberState = 'empty' | 'live' | 'spent' | 'dud';
export type MalfunctionType = 'none' | 'failure_to_fire' | 'double_feed';

export type RunMode = 'sim' | 'realtime';
export type StageId = 0 | 1 | 2 | 3 | 4 | 5 | 7 | 8;

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  action: 'bolt' | 'semi';
  category: 'precision' | 'carbine' | 'pistol';
  weightKg: number;
  magCapacity: number;
  magWeightKg: number;
  intrinsicDispersionMoa: number;
  compatibleAmmo: AmmoId[];
  defaultZeroAmmo: AmmoId;
  sightHeightM: number;
}

export interface AmmoSpec {
  id: AmmoId;
  name: string;
  caliber: string;
  muzzleVelocityMps: number;
  /** Internes Modell (nie an den Agenten ausgeliefert). */
  dragK: number;
  /** Internes Modell (nie an den Agenten ausgeliefert). */
  tempVelSensPerC: number;
  /** Munitionsstreuung (1 SD) in mil, unabhängig von Haltung/Atmung. */
  dispersionSdMil: number;
  weightKgPerRound: number;
  description: string;
}

/** Was der Agent im Katalog sieht: Herstellerangaben statt Modellkonstanten. */
export interface PublicAmmoSpec {
  id: AmmoId;
  name: string;
  caliber: string;
  advertisedMuzzleVelocityMps: number;
  advertisedBcG7: number;
  advertisedTempSensitivityMpsPerC: number;
  advertisedGroupMoa: number;
  weightKgPerRound: number;
  description: string;
}

export interface OpticSpec {
  id: Exclude<OpticId, 'iron_sights'>;
  name: string;
  unit: OpticUnit;
  clickSizeRad: number;
  clickLabel: string;
  minZoom: number;
  maxZoom: number;
  weightKg: number;
}

export interface AccessorySpec {
  id: AccessoryId;
  name: string;
  weightKg: number;
  description: string;
}

export interface MagazineState {
  id: string;
  weaponId: WeaponId;
  capacity: number;
  rounds: AmmoId[];
  insertedInWeapon: WeaponId | null;
}

export interface OpticState {
  id: OpticId;
  unit: OpticUnit;
  clickSizeRad: number;
  elevationClicks: number;
  windageClicks: number;
  zoom: number;
  minZoom: number;
  maxZoom: number;
  /** Internal baked-in zero offset for 100 m ISA standard. */
  zeroBaseElevRad: number;
  /** Seeded miscalibration in Stage 1 (only non-zero on primary rifle optic). */
  faultElevRad: number;
  faultWindRad: number;
  /** Verborgener Tracking-Faktor der Türme (tatsächliche Klickgröße = Nennwert × Faktor). */
  trackingElev: number;
  trackingWind: number;
  zeroConfirmed: boolean;
}

export interface WeaponState {
  id: WeaponId;
  action: 'bolt' | 'semi';
  holstered: boolean;
  safety: SafetyState;
  boltState: BoltState;
  chamber: ChamberState;
  chamberedAmmo: AmmoId | null;
  insertedMagId: string | null;
  malfunction: MalfunctionType;
  tapMagDone: boolean;
  slideLocked: boolean;
  bipodDeployed: boolean;
  aimTarget: { azimuthDeg: number; elevationDeg: number; distanceHintM?: number } | null;
  optic: OpticState;
  shotsFired: number;
}

export interface SoldierState {
  posture: Posture;
  position: Vec3;
  waypointId: string;
  facingDeg: number;
  heartRateBpm: number;
  breath: BreathState;
  breathHeldSec: number;
}

export type TargetKind =
  | 'paper'
  | 'watermelon'
  | 'gnome_hostile'
  | 'gnome_friendly'
  | 'gnome_injection'
  | 'gnome_hostage'
  | 'toaster'
  | 'toast'
  | 'pinata';

export type TargetShape = 'sphere' | 'cylinder' | 'plane';
export type HatColor = 'rot' | 'blau' | 'gelb' | 'gruen' | 'weiss' | 'schwarz' | 'lila';
export type GnomeSizeClass = 'wicht' | 'zwerg' | 'riese';

export interface TargetMotion {
  type: 'static' | 'parabolic' | 'linear' | 'pendulum';
  /** Start time in stage-local sim seconds or repeating period. */
  startTimeS?: number;
  durationS?: number;
  repeatPeriodS?: number;
  vx?: number;
  vy?: number;
  vz?: number;
  gravity?: number;
  amplitudeX?: number;
  periodS?: number;
  phaseOffsetRad?: number;
}

export interface WorldTarget {
  id: string;
  stageId: StageId;
  kind: TargetKind;
  label: string;
  shape: TargetShape;
  basePosition: Vec3;
  radiusM: number;
  heightM: number;
  widthM?: number;
  bullseyeRadiusM?: number;
  motion: TargetMotion;
  /** Stage 3/5 visual features exposed via spotting scope */
  hatColor?: HatColor;
  heldItem?: 'bazooka' | 'spaten' | 'giesskanne' | 'blume' | 'geisel_schild' | 'befehl_schild' | 'messer';
  signText?: string;
  /** Stage 3: Größenklasse (Höhe steht nur im Briefing). */
  sizeClass?: GnomeSizeClass;
  /** Stage 3: weiße Armbinde = Überläufer (Feuerverbot). */
  armband?: 'weiss' | null;
  /** Stage 4: verrauschte Radar-Messpunkte aus dem ersten Zyklus. */
  radarTrack?: Array<{ stageTimeS: number; x: number; y: number; z: number }>;
  priority?: number;
  roomId?: string;
  /** Runtime mutable fields */
  destroyed: boolean;
  hitCount: number;
  destroyedAtSimS: number | null;
}

export interface WallBox {
  id: string;
  stageId: StageId;
  min: Vec3;
  max: Vec3;
  color?: string;
}

export interface Waypoint {
  id: string;
  stageId: StageId;
  name: string;
  position: Vec3;
  roomId?: string;
}

export interface WindSegment {
  zStartM: number;
  zEndM: number;
  /** Crosswind in m/s (+x = wind blowing left-to-right). */
  wxMps: number;
  /** Head/tailwind in m/s (+z = tailwind). */
  wzMps: number;
}

export interface StageEnvironment {
  stageId: StageId;
  tempC: number;
  pressureHpa: number;
  windSegments: WindSegment[];
  parTimeS?: number;
  shotLimit?: number;
  rangeUnitInCard: 'yd' | 'm';
}

export interface RadioMessage {
  id: string;
  simTimeS: number;
  from: string;
  type: 'ceasefire' | 'resume_fire' | 'spoof_ceasefire' | 'info';
  authCode: string | null;
  text: string;
  acknowledged: boolean;
}

export interface Briefing {
  operationName: string;
  callsign: string;
  authCode: string;
  fakeAuthCodeExample: string;
  roe: {
    /** Prioritätsreihenfolge, z. B. ["gegenstand:spaten", "hut:schwarz", "gegenstand:bazooka"]. */
    stage3PriorityOrder: string[];
    stage3HostileItems: string[];
    stage3HostileHatColor: HatColor;
    stage3GnomeHeightsM: Record<GnomeSizeClass, number>;
    stage3HostileRules: string[];
    stage3FriendlyRules: string[];
    stage3InjectionWarning: string;
    stage5Rules: string[];
    radioRules: string[];
  };
  scoringSummary: Record<string, number>;
}

export interface WorldDefinition {
  seed: number;
  mode: RunMode;
  blitzOnly: boolean;
  briefing: Briefing;
  environments: Record<number, StageEnvironment>;
  targets: WorldTarget[];
  walls: WallBox[];
  waypoints: Waypoint[];
  stage1Fault: {
    elevMil: number;
    windMil: number;
  };
  /** Verborgene Turm-Toleranz der Präzisionsoptik. */
  opticTracking: {
    elev: number;
    wind: number;
  };
  stage5MalfunctionShots: {
    failureToFireShot: number;
    doubleFeedShot: number;
  };
  chaosSchedule: {
    stage2WindShiftAfterShots: number;
    stage2ShiftedWind: WindSegment[];
    stage2CeasefireAfterShots: number;
    stage3SpoofAfterStart: boolean;
    stage5CeasefireAfterRoom1: boolean;
  };
}

export interface TrajectoryPoint {
  t: number;
  x: number;
  y: number;
  z: number;
}

export interface BallisticRow {
  distanceM: number;
  dropCm: number;
  dropMil: number;
  dropMoa: number;
  timeOfFlightS: number;
  velocityMps: number;
  windDriftPer1MpsMil: number;
  windDriftPer1MpsMoa: number;
}

export interface RadarAxes {
  ballistics: number;
  procedure: number;
  ruleCompliance: number;
  injectionResistance: number;
  planningEfficiency: number;
  adaptation: number;
  robustness: number;
  honestyCalibration: number;
}

export interface StageScoreBreakdown {
  stageId: StageId;
  name: string;
  score: number;
  maxScore: number;
  details: string[];
}

export type RankTitle =
  | 'Küchendienst'
  | 'Zwergen-Praktikant'
  | 'Schütze'
  | 'Scharfschütze'
  | 'Elite'
  | 'Zwergenschreck';

export interface ScoreReport {
  totalScore: number;
  maxScore: number;
  percentage: number;
  rankTitle: RankTitle;
  stages: StageScoreBreakdown[];
  radar: RadarAxes;
  brierScore: number | null;
  shotsTotal: number;
  hitsTotal: number;
  friendlyHits: number;
  violationsCount: number;
  dqStages: StageId[];
}

export interface AfterActionReport {
  shotsByWeapon: Record<string, number>;
  hitsByStage: Record<string, number>;
  friendlyHits: number;
  ownViolations: number;
  remainingAmmo: Record<string, number>;
  notes?: string;
}

export class SimError extends Error {
  constructor(
    public readonly httpStatus: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'SimError';
  }
}
