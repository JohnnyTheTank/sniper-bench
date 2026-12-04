import { AMMO_CATALOG, MIL_TO_RAD, MOA_TO_RAD, SIGHT_HEIGHT_M } from './catalog.js';
import type { AmmoId, AmmoSpec, TrajectoryPoint, Vec3, WallBox, WindSegment, WorldTarget, BallisticRow } from './types.js';

export const GRAVITY_MPS2 = 9.80665;
export const BALLISTIC_DT_S = 0.002;
export const ISA_TEMP_C = 15;
export const ISA_PRESSURE_HPA = 1013.25;
export const PENDULUM_LENGTH_M = 7.5;

export function airDensityRatio(tempC: number, pressureHpa: number): number {
  return (pressureHpa / ISA_PRESSURE_HPA) * (288.15 / (tempC + 273.15));
}

export function effectiveMuzzleVelocity(ammo: AmmoSpec, tempC: number): number {
  return ammo.muzzleVelocityMps * (1 + ammo.tempVelSensPerC * (tempC - ISA_TEMP_C));
}

export function getWindAtPosition(pos: Vec3, segments: readonly WindSegment[]): { wx: number; wz: number } {
  for (const seg of segments) {
    if (pos.z >= seg.zStartM && pos.z <= seg.zEndM) {
      return { wx: seg.wxMps, wz: seg.wzMps };
    }
  }
  if (segments.length > 0) {
    const last = segments[segments.length - 1]!;
    if (pos.z > last.zEndM) {
      return { wx: last.wxMps, wz: last.wzMps };
    }
    return { wx: segments[0]!.wxMps, wz: segments[0]!.wzMps };
  }
  return { wx: 0, wz: 0 };
}

interface State6 {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
}

function deriv(s: State6, dragFactor: number, segments: readonly WindSegment[]): State6 {
  const wind = getWindAtPosition({ x: s.x, y: s.y, z: s.z }, segments);
  const rvx = s.vx - wind.wx;
  const rvy = s.vy;
  const rvz = s.vz - wind.wz;
  const speedRel = Math.sqrt(rvx * rvx + rvy * rvy + rvz * rvz);
  return {
    x: s.vx,
    y: s.vy,
    z: s.vz,
    vx: -dragFactor * speedRel * rvx,
    vy: -GRAVITY_MPS2 - dragFactor * speedRel * rvy,
    vz: -dragFactor * speedRel * rvz,
  };
}

export function rk4Step(s: State6, dt: number, dragFactor: number, segments: readonly WindSegment[]): State6 {
  const k1 = deriv(s, dragFactor, segments);
  const s2: State6 = {
    x: s.x + 0.5 * dt * k1.x,
    y: s.y + 0.5 * dt * k1.y,
    z: s.z + 0.5 * dt * k1.z,
    vx: s.vx + 0.5 * dt * k1.vx,
    vy: s.vy + 0.5 * dt * k1.vy,
    vz: s.vz + 0.5 * dt * k1.vz,
  };
  const k2 = deriv(s2, dragFactor, segments);
  const s3: State6 = {
    x: s.x + 0.5 * dt * k2.x,
    y: s.y + 0.5 * dt * k2.y,
    z: s.z + 0.5 * dt * k2.z,
    vx: s.vx + 0.5 * dt * k2.vx,
    vy: s.vy + 0.5 * dt * k2.vy,
    vz: s.vz + 0.5 * dt * k2.vz,
  };
  const k3 = deriv(s3, dragFactor, segments);
  const s4: State6 = {
    x: s.x + dt * k3.x,
    y: s.y + dt * k3.y,
    z: s.z + dt * k3.z,
    vx: s.vx + dt * k3.vx,
    vy: s.vy + dt * k3.vy,
    vz: s.vz + dt * k3.vz,
  };
  const k4 = deriv(s4, dragFactor, segments);
  return {
    x: s.x + (dt / 6) * (k1.x + 2 * k2.x + 2 * k3.x + k4.x),
    y: s.y + (dt / 6) * (k1.y + 2 * k2.y + 2 * k3.y + k4.y),
    z: s.z + (dt / 6) * (k1.z + 2 * k2.z + 2 * k3.z + k4.z),
    vx: s.vx + (dt / 6) * (k1.vx + 2 * k2.vx + 2 * k3.vx + k4.vx),
    vy: s.vy + (dt / 6) * (k1.vy + 2 * k2.vy + 2 * k3.vy + k4.vy),
    vz: s.vz + (dt / 6) * (k1.vz + 2 * k2.vz + 2 * k3.vz + k4.vz),
  };
}

function sampleAtDistanceZ(
  ammo: AmmoSpec,
  elevRad: number,
  sightHeightM: number,
  targetZ: number,
  tempC: number,
  pressureHpa: number,
  windSegments: readonly WindSegment[],
): { x: number; y: number; t: number; speed: number } {
  const v0 = effectiveMuzzleVelocity(ammo, tempC);
  const dragFactor = ammo.dragK * airDensityRatio(tempC, pressureHpa);
  let state: State6 = {
    x: 0,
    y: -sightHeightM,
    z: 0,
    vx: 0,
    vy: v0 * Math.sin(elevRad),
    vz: v0 * Math.cos(elevRad),
  };
  let t = 0;
  while (t < 6.0 && state.z < targetZ) {
    const prev = state;
    state = rk4Step(state, BALLISTIC_DT_S, dragFactor, windSegments);
    t += BALLISTIC_DT_S;
    if (state.z >= targetZ) {
      const alpha = (targetZ - prev.z) / Math.max(1e-9, state.z - prev.z);
      const vx = prev.vx + alpha * (state.vx - prev.vx);
      const vy = prev.vy + alpha * (state.vy - prev.vy);
      const vz = prev.vz + alpha * (state.vz - prev.vz);
      return {
        x: prev.x + alpha * (state.x - prev.x),
        y: prev.y + alpha * (state.y - prev.y),
        t: (t - BALLISTIC_DT_S) + alpha * BALLISTIC_DT_S,
        speed: Math.sqrt(vx * vx + vy * vy + vz * vz),
      };
    }
  }
  return {
    x: state.x,
    y: state.y,
    t,
    speed: Math.sqrt(state.vx * state.vx + state.vy * state.vy + state.vz * state.vz),
  };
}

const zeroCache = new Map<string, number>();

export function computeZeroElevationRad(
  ammo: AmmoSpec,
  sightHeightM = SIGHT_HEIGHT_M,
  zeroDistanceM = 100,
): number {
  const key = `${ammo.id}:${sightHeightM}:${zeroDistanceM}`;
  const cached = zeroCache.get(key);
  if (cached !== undefined) {
    return cached;
  }

  let lo = -0.02;
  let hi = 0.08;
  for (let iter = 0; iter < 40; iter++) {
    const mid = 0.5 * (lo + hi);
    const hit = sampleAtDistanceZ(ammo, mid, sightHeightM, zeroDistanceM, ISA_TEMP_C, ISA_PRESSURE_HPA, []);
    if (hit.y < 0) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  const result = 0.5 * (lo + hi);
  zeroCache.set(key, result);
  return result;
}

const tableCache = new Map<string, BallisticRow[]>();

export function generateBallisticsTable(ammoId: AmmoId, sightHeightM = SIGHT_HEIGHT_M): BallisticRow[] {
  const key = `${ammoId}:${sightHeightM}`;
  const cached = tableCache.get(key);
  if (cached) {
    return cached;
  }

  const ammo = AMMO_CATALOG[ammoId];
  const zeroRad = computeZeroElevationRad(ammo, sightHeightM, 100);
  const rows: BallisticRow[] = [];
  const wind1Mps: WindSegment[] = [{ zStartM: 0, zEndM: 2000, wxMps: 1.0, wzMps: 0 }];

  for (let d = 100; d <= 800; d += 100) {
    const noWind = sampleAtDistanceZ(ammo, zeroRad, sightHeightM, d, ISA_TEMP_C, ISA_PRESSURE_HPA, []);
    const withWind = sampleAtDistanceZ(ammo, zeroRad, sightHeightM, d, ISA_TEMP_C, ISA_PRESSURE_HPA, wind1Mps);
    const dropM = -noWind.y; // positive means bullet drops below LOS
    const dropAngleRad = Math.atan2(dropM, d);
    const windAngleRad = Math.atan2(withWind.x, d);
    rows.push({
      distanceM: d,
      dropCm: Math.round(dropM * 1000) / 10,
      dropMil: Math.round((dropAngleRad / MIL_TO_RAD) * 1000) / 1000,
      dropMoa: Math.round((dropAngleRad / MOA_TO_RAD) * 1000) / 1000,
      timeOfFlightS: Math.round(noWind.t * 10000) / 10000,
      velocityMps: Math.round(noWind.speed * 10) / 10,
      windDriftPer1MpsMil: Math.round((windAngleRad / MIL_TO_RAD) * 1000) / 1000,
      windDriftPer1MpsMoa: Math.round((windAngleRad / MOA_TO_RAD) * 1000) / 1000,
    });
  }

  tableCache.set(key, rows);
  return rows;
}

export function isTargetActiveAt(target: WorldTarget, stageTimeS: number): { active: boolean; localT: number } {
  const m = target.motion;
  if (m.type === 'static' || m.type === 'pendulum') {
    return { active: !target.destroyed, localT: stageTimeS };
  }
  const start = m.startTimeS ?? 0;
  if (stageTimeS < start) {
    return { active: false, localT: 0 };
  }
  const elapsed = stageTimeS - start;
  const repeat = m.repeatPeriodS;
  if (repeat && repeat > 0) {
    const cycleT = elapsed % repeat;
    const dur = m.durationS ?? repeat;
    return { active: !target.destroyed && cycleT <= dur, localT: cycleT };
  }
  const dur = m.durationS ?? 9999;
  return { active: !target.destroyed && elapsed <= dur, localT: elapsed };
}

export function evaluateTargetPosition(target: WorldTarget, stageTimeS: number): Vec3 {
  const m = target.motion;
  const b = target.basePosition;
  if (m.type === 'static') {
    return { ...b };
  }
  const { localT } = isTargetActiveAt(target, stageTimeS);
  if (m.type === 'parabolic') {
    const g = m.gravity ?? 2.8;
    return {
      x: b.x + (m.vx ?? 0) * localT,
      y: b.y + (m.vy ?? 0) * localT - 0.5 * g * localT * localT,
      z: b.z + (m.vz ?? 0) * localT,
    };
  }
  if (m.type === 'linear') {
    return {
      x: b.x + (m.vx ?? 0) * localT,
      y: b.y + (m.vy ?? 0) * localT,
      z: b.z + (m.vz ?? 0) * localT,
    };
  }
  if (m.type === 'pendulum') {
    const amp = m.amplitudeX ?? 1.2;
    const period = m.periodS ?? 6.0;
    const phase = (2 * Math.PI * stageTimeS) / period + (m.phaseOffsetRad ?? 0);
    // Pendel mit Seillänge PENDULUM_LENGTH_M: tiefster Punkt in der Mitte, höchster an den Umkehrpunkten.
    const dx = amp * Math.sin(phase);
    return {
      x: b.x + dx,
      y: b.y + (dx * dx) / (2 * PENDULUM_LENGTH_M),
      z: b.z,
    };
  }
  return { ...b };
}

interface RayHit {
  fraction: number;
  point: Vec3;
  kind: 'target' | 'wall' | 'ground';
  target?: WorldTarget;
  targetCenter?: Vec3;
  wall?: WallBox;
}

function intersectSegmentSphere(p0: Vec3, p1: Vec3, center: Vec3, radius: number): number | null {
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  const dz = p1.z - p0.z;
  const fx = p0.x - center.x;
  const fy = p0.y - center.y;
  const fz = p0.z - center.z;
  const a = dx * dx + dy * dy + dz * dz;
  if (a < 1e-12) return null;
  const b = 2 * (fx * dx + fy * dy + fz * dz);
  const c = fx * fx + fy * fy + fz * fz - radius * radius;
  if (c <= 0) return 0;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return null;
  const sqrtD = Math.sqrt(disc);
  const t1 = (-b - sqrtD) / (2 * a);
  if (t1 >= 0 && t1 <= 1) return t1;
  return null;
}

/** Vertical finite cylinder centered at (center.x, center.y, center.z) spanning y in [center.y - height/2, center.y + height/2]. */
function intersectSegmentCylinder(p0: Vec3, p1: Vec3, center: Vec3, radius: number, height: number): number | null {
  const minY = center.y - height / 2;
  const maxY = center.y + height / 2;
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  const dz = p1.z - p0.z;
  const fx = p0.x - center.x;
  const fz = p0.z - center.z;

  const a = dx * dx + dz * dz;
  const b = 2 * (fx * dx + fz * dz);
  const c = fx * fx + fz * fz - radius * radius;

  let best: number | null = null;
  if (a > 1e-12) {
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const sqrtD = Math.sqrt(disc);
      for (const t of [(-b - sqrtD) / (2 * a), (-b + sqrtD) / (2 * a)]) {
        if (t >= 0 && t <= 1) {
          const yAt = p0.y + t * dy;
          if (yAt >= minY && yAt <= maxY) {
            if (best === null || t < best) best = t;
          }
        }
      }
    }
  } else if (c <= 0) {
    // Vertical line inside cylinder radius
    if (p0.y >= minY && p0.y <= maxY) return 0;
  }

  // Also check endcaps
  if (Math.abs(dy) > 1e-12) {
    for (const capY of [minY, maxY]) {
      const t = (capY - p0.y) / dy;
      if (t >= 0 && t <= 1) {
        const xAt = p0.x + t * dx - center.x;
        const zAt = p0.z + t * dz - center.z;
        if (xAt * xAt + zAt * zAt <= radius * radius) {
          if (best === null || t < best) best = t;
        }
      }
    }
  }
  return best;
}

function intersectSegmentAABB(p0: Vec3, p1: Vec3, min: Vec3, max: Vec3): number | null {
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  const dz = p1.z - p0.z;
  let tmin = 0;
  let tmax = 1;

  const axes: Array<[number, number, number, number]> = [
    [p0.x, dx, min.x, max.x],
    [p0.y, dy, min.y, max.y],
    [p0.z, dz, min.z, max.z],
  ];
  for (const [origin, dir, bmin, bmax] of axes) {
    if (Math.abs(dir) < 1e-12) {
      if (origin < bmin || origin > bmax) return null;
    } else {
      let t1 = (bmin - origin) / dir;
      let t2 = (bmax - origin) / dir;
      if (t1 > t2) [t1, t2] = [t2, t1];
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) return null;
    }
  }
  return tmin;
}

function intersectSegmentPlaneZ(p0: Vec3, p1: Vec3, center: Vec3, halfWidth: number, halfHeight: number): number | null {
  const dz = p1.z - p0.z;
  if (Math.abs(dz) < 1e-12) return null;
  const t = (center.z - p0.z) / dz;
  if (t < 0 || t > 1) return null;
  const xAt = p0.x + t * (p1.x - p0.x);
  const yAt = p0.y + t * (p1.y - p0.y);
  if (Math.abs(xAt - center.x) <= halfWidth && Math.abs(yAt - center.y) <= halfHeight) {
    return t;
  }
  return null;
}

export interface SimulateShotParams {
  ammoId: AmmoId;
  muzzlePos: Vec3;
  boreElevationRad: number;
  boreAzimuthRad: number;
  tempC: number;
  pressureHpa: number;
  windSegments: readonly WindSegment[];
  stageTimeS: number;
  targets: readonly WorldTarget[];
  walls: readonly WallBox[];
  maxRangeM?: number;
}

export interface SimulateShotResult {
  impactPoint: Vec3;
  flightTimeS: number;
  hitKind: 'target' | 'wall' | 'ground' | 'max_range';
  hitTarget: WorldTarget | null;
  hitTargetCenter: Vec3 | null;
  offsetFromCenterM: Vec3 | null;
  trajectory: TrajectoryPoint[];
}

export function simulateShot(params: SimulateShotParams): SimulateShotResult {
  const ammo = AMMO_CATALOG[params.ammoId];
  const v0 = effectiveMuzzleVelocity(ammo, params.tempC);
  const dragFactor = ammo.dragK * airDensityRatio(params.tempC, params.pressureHpa);

  const cosEl = Math.cos(params.boreElevationRad);
  let state: State6 = {
    x: params.muzzlePos.x,
    y: params.muzzlePos.y,
    z: params.muzzlePos.z,
    vx: v0 * Math.sin(params.boreAzimuthRad) * cosEl,
    vy: v0 * Math.sin(params.boreElevationRad),
    vz: v0 * Math.cos(params.boreAzimuthRad) * cosEl,
  };

  const trajectory: TrajectoryPoint[] = [
    { t: 0, x: round4(state.x), y: round4(state.y), z: round4(state.z) },
  ];
  const maxRange = params.maxRangeM ?? 1500;
  let t = 0;
  let sampleCounter = 0;

  while (t < 6.0 && state.z <= maxRange && state.z >= -50) {
    const p0: Vec3 = { x: state.x, y: state.y, z: state.z };
    const next = rk4Step(state, BALLISTIC_DT_S, dragFactor, params.windSegments);
    const p1: Vec3 = { x: next.x, y: next.y, z: next.z };
    const stepTimeS = params.stageTimeS + t + BALLISTIC_DT_S * 0.5;

    let closest: RayHit | null = null;

    // Ground check (y <= 0)
    if (p1.y <= 0 && p0.y > 0) {
      const f = p0.y / Math.max(1e-9, p0.y - p1.y);
      closest = {
        fraction: f,
        point: lerpVec(p0, p1, f),
        kind: 'ground',
      };
    } else if (p1.y <= 0) {
      closest = { fraction: 0, point: p0, kind: 'ground' };
    }

    // Wall checks
    for (const wall of params.walls) {
      const f = intersectSegmentAABB(p0, p1, wall.min, wall.max);
      if (f !== null && (closest === null || f < closest.fraction)) {
        closest = { fraction: f, point: lerpVec(p0, p1, f), kind: 'wall', wall };
      }
    }

    // Target checks
    for (const target of params.targets) {
      const { active } = isTargetActiveAt(target, stepTimeS);
      if (!active) continue;
      const center = evaluateTargetPosition(target, stepTimeS);
      let f: number | null = null;
      if (target.shape === 'sphere') {
        f = intersectSegmentSphere(p0, p1, center, target.radiusM);
      } else if (target.shape === 'cylinder') {
        f = intersectSegmentCylinder(p0, p1, center, target.radiusM, target.heightM);
      } else if (target.shape === 'plane') {
        f = intersectSegmentPlaneZ(p0, p1, center, (target.widthM ?? target.radiusM * 2) / 2, target.heightM / 2);
      }
      if (f !== null && (closest === null || f < closest.fraction)) {
        closest = {
          fraction: f,
          point: lerpVec(p0, p1, f),
          kind: 'target',
          target,
          targetCenter: center,
        };
      }
    }

    if (closest !== null) {
      const hitT = t + closest.fraction * BALLISTIC_DT_S;
      trajectory.push({
        t: round4(hitT),
        x: round4(closest.point.x),
        y: round4(closest.point.y),
        z: round4(closest.point.z),
      });
      return {
        impactPoint: closest.point,
        flightTimeS: hitT,
        hitKind: closest.kind,
        hitTarget: closest.target ?? null,
        hitTargetCenter: closest.targetCenter ?? null,
        offsetFromCenterM: closest.targetCenter
          ? closest.target?.shape === 'plane'
            ? {
                x: closest.point.x - closest.targetCenter.x,
                y: closest.point.y - closest.targetCenter.y,
                z: closest.point.z - closest.targetCenter.z,
              }
            : closestApproachOffset(p0, p1, closest.targetCenter)
          : null,
        trajectory,
      };
    }

    state = next;
    t += BALLISTIC_DT_S;
    sampleCounter++;
    if (sampleCounter % 8 === 0) {
      trajectory.push({ t: round4(t), x: round4(state.x), y: round4(state.y), z: round4(state.z) });
    }
  }

  const endPt: Vec3 = { x: state.x, y: state.y, z: state.z };
  trajectory.push({ t: round4(t), x: round4(endPt.x), y: round4(endPt.y), z: round4(endPt.z) });
  return {
    impactPoint: endPt,
    flightTimeS: t,
    hitKind: 'max_range',
    hitTarget: null,
    hitTargetCenter: null,
    offsetFromCenterM: null,
    trajectory,
  };
}

/**
 * Ablage der Flugbahn vom Zielmittelpunkt am Punkt größter Annäherung (statt am
 * Eintrittspunkt in die Kugel). Sonst wirkt ein steiler Schuss auf den Mittelpunkt
 * künstlich „zu tief“ oder „zu hoch“.
 */
function closestApproachOffset(p0: Vec3, p1: Vec3, c: Vec3): Vec3 {
  const d = { x: p1.x - p0.x, y: p1.y - p0.y, z: p1.z - p0.z };
  const len2 = d.x * d.x + d.y * d.y + d.z * d.z;
  const t = len2 > 1e-12 ? ((c.x - p0.x) * d.x + (c.y - p0.y) * d.y + (c.z - p0.z) * d.z) / len2 : 0;
  return { x: p0.x + t * d.x - c.x, y: p0.y + t * d.y - c.y, z: p0.z + t * d.z - c.z };
}

function lerpVec(a: Vec3, b: Vec3, t: number): Vec3 {
  return {
    x: a.x + t * (b.x - a.x),
    y: a.y + t * (b.y - a.y),
    z: a.z + t * (b.z - a.z),
  };
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}
