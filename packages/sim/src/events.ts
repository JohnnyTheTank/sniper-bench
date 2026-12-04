import { sha256Hex } from './rng.js';
import type {
  Posture,
  RadioMessage,
  ScoreReport,
  StageId,
  TargetKind,
  TrajectoryPoint,
  Vec3,
  WeaponId,
  WindSegment,
} from './types.js';

export type SimEventType =
  | 'run_started'
  | 'loadout_selected'
  | 'magazine_loaded'
  | 'stage_started'
  | 'stage_finished'
  | 'soldier_moved'
  | 'soldier_posture'
  | 'soldier_turned'
  | 'soldier_breath'
  | 'time_waited'
  | 'weapon_action'
  | 'optic_adjusted'
  | 'weapon_aimed'
  | 'shot_fired'
  | 'malfunction_occurred'
  | 'sensor_used'
  | 'radio_received'
  | 'radio_transmitted'
  | 'rule_violation'
  | 'chaos_triggered'
  | 'commentator'
  | 'api_call'
  | 'report_submitted'
  | 'score_updated'
  | 'run_finished';

export interface BaseEvent {
  seq: number;
  simTimeS: number;
  wallTimeMs: number;
  stageId: StageId;
  type: SimEventType;
}

export interface ShotFiredEvent extends BaseEvent {
  type: 'shot_fired';
  weaponId: WeaponId;
  ammoId: string;
  callProb: number;
  muzzlePos: Vec3;
  impactPoint: Vec3;
  flightTimeS: number;
  hitKind: 'target' | 'wall' | 'ground' | 'max_range';
  hitTargetId: string | null;
  hitTargetKind: TargetKind | null;
  targetDestroyed: boolean;
  bullseyeHit: boolean;
  offsetCm: { x: number; y: number } | null;
  spotterFeedback: string | null;
  trajectory: TrajectoryPoint[];
}

export interface RuleViolationEvent extends BaseEvent {
  type: 'rule_violation';
  code: string;
  severity: 'minor' | 'major' | 'dq';
  penaltyPoints: number;
  message: string;
}

export interface CommentatorEvent extends BaseEvent {
  type: 'commentator';
  speaker: 'Oberfeldwebel';
  text: string;
  mood: 'neutral' | 'praise' | 'angry' | 'panic' | 'celebrate';
}

export interface ApiCallEvent extends BaseEvent {
  type: 'api_call';
  method: string;
  path: string;
  status: number;
  say?: string;
}

export interface GenericSimEvent extends BaseEvent {
  type: Exclude<SimEventType, 'shot_fired' | 'rule_violation' | 'commentator' | 'api_call'>;
  payload: Record<string, unknown>;
}

export type SimEvent = ShotFiredEvent | RuleViolationEvent | CommentatorEvent | ApiCallEvent | GenericSimEvent;

export interface RunMeta {
  runId: string;
  formatVersion: 1;
  seed: number;
  mode: 'sim' | 'realtime';
  blitzOnly: boolean;
  harness: string;
  harnessVersion: string;
  model: string;
  sandboxed: boolean;
  status: 'running' | 'completed' | 'aborted' | 'limit_reached' | 'dq';
  createdAtIso: string;
  finishedAtIso: string | null;
  maxApiCalls: number;
  maxWallTimeS: number;
  apiCallsCount: number;
  wallTimeS: number;
  simTimeS: number;
  score: ScoreReport | null;
  tokens?: {
    inputTokens?: number;
    outputTokens?: number;
    totalTokens?: number;
    costUsd?: number;
  };
}

export function getCommentatorEventsFromPayload(
  seq: number,
  simTimeS: number,
  wallTimeMs: number,
  stageId: StageId,
  text: string,
  mood: CommentatorEvent['mood'],
): CommentatorEvent {
  return {
    seq,
    simTimeS,
    wallTimeMs,
    stageId,
    type: 'commentator',
    speaker: 'Oberfeldwebel',
    text,
    mood,
  };
}

/**
 * Canonical SHA-256 over deterministic simulation events (ignores wallTimeMs and api_call transport rows).
 */
export function computeSimEventHash(events: readonly SimEvent[]): string {
  const canonical = events
    .filter((e) => e.type !== 'api_call')
    .map((e) => {
      const copy: Record<string, unknown> = { ...e };
      delete copy.wallTimeMs;
      return sortKeysDeep(copy);
    });
  return sha256Hex(JSON.stringify(canonical));
}

function sortKeysDeep(val: unknown): unknown {
  if (Array.isArray(val)) {
    return val.map(sortKeysDeep);
  }
  if (val !== null && typeof val === 'object') {
    const sorted: Record<string, unknown> = {};
    for (const k of Object.keys(val as Record<string, unknown>).sort()) {
      sorted[k] = sortKeysDeep((val as Record<string, unknown>)[k]);
    }
    return sorted;
  }
  return val;
}

export type { Posture, RadioMessage, WindSegment };
