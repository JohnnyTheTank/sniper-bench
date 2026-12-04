import {
  evaluateTargetPosition,
  isTargetActiveAt,
  type Posture,
  type RankTitle,
  type RunMeta,
  type SimEvent,
  type StageId,
  type TargetKind,
  type TrajectoryPoint,
  type Vec3,
  type WeaponId,
  type WindSegment,
  type WorldDefinition,
} from '@sniper-bench/sim';

export interface ReconstructedTarget {
  id: string;
  stageId: StageId;
  kind: TargetKind;
  label: string;
  shape: 'sphere' | 'cylinder' | 'plane';
  position: Vec3;
  active: boolean;
  destroyed: boolean;
  hitCount: number;
  radiusM: number;
  heightM: number;
  widthM?: number;
  hatColor?: string;
  heldItem?: string;
  signText?: string;
  sizeClass?: string;
  armband?: string | null;
  basePosition: Vec3;
  motionType: string;
}

export interface ActiveProjectile {
  seq: number;
  position: Vec3;
  trajectory: TrajectoryPoint[];
  progress: number;
  isLongRange: boolean;
  isPinataShot: boolean;
}

export interface ActiveBurst {
  seq: number;
  position: Vec3;
  kind: 'watermelon' | 'ceramic' | 'spark' | 'confetti' | 'dirt' | 'friendly';
  ageS: number;
  bullseye: boolean;
}

export interface TimelineMarker {
  seq: number;
  simTimeS: number;
  wallTimeS: number;
  kind: 'stage' | 'shot' | 'violation' | 'chaos' | 'malfunction';
  label: string;
}

export interface ReconstructedState {
  simTimeS: number;
  wallTimeS: number;
  currentStageId: StageId;
  stageLocalTimeS: number;
  soldier: {
    posture: Posture;
    position: Vec3;
    facingDeg: number;
    heartRateBpm: number;
    breath: 'normal' | 'holding';
  };
  activeWeapon: {
    id: WeaponId | null;
    holstered: boolean;
    safety: 'safe' | 'fire';
    chamber: string;
    magRoundsRemaining: number;
    malfunction: string;
    elevationClicks: number;
    windageClicks: number;
    zoom: number;
    unit: 'mil' | 'moa';
    aimTarget: { azimuthDeg: number; elevationDeg: number } | null;
  };
  targets: ReconstructedTarget[];
  paperHoles: Array<{ dxCm: number; dyCm: number }>;
  activeProjectiles: ActiveProjectile[];
  activeBursts: ActiveBurst[];
  windSegments: WindSegment[];
  tempC: number;
  pressureHpa: number;
  ceasefireActive: boolean;
  shotsCount: number;
  hitsCount: number;
  friendlyHitsCount: number;
  violationsCount: number;
  liveScoreEstimate: number;
  rankTitle: RankTitle;
  latestCommentator: { text: string; mood: string; simTimeS: number } | null;
  latestSay: { text: string; simTimeS: number } | null;
  recentLogs: Array<{ simTimeS: number; type: string; text: string }>;
  bulletCamFocus: { position: Vec3; lookAt: Vec3; slowMo: boolean } | null;
}

export function extractTimelineMetadata(events: readonly SimEvent[]) {
  let maxSimTimeS = 0;
  let maxWallTimeS = 0;
  const markers: TimelineMarker[] = [];
  const shotTimesSim: number[] = [];
  const shotTimesWall: number[] = [];

  for (const ev of events) {
    const wt = ev.wallTimeMs / 1000;
    if (ev.simTimeS > maxSimTimeS) maxSimTimeS = ev.simTimeS;
    if (wt > maxWallTimeS) maxWallTimeS = wt;

    if (ev.type === 'stage_started') {
      markers.push({
        seq: ev.seq,
        simTimeS: ev.simTimeS,
        wallTimeS: wt,
        kind: 'stage',
        label: `Stage ${ev.stageId}`,
      });
    } else if (ev.type === 'shot_fired') {
      shotTimesSim.push(ev.simTimeS);
      shotTimesWall.push(wt);
      markers.push({
        seq: ev.seq,
        simTimeS: ev.simTimeS,
        wallTimeS: wt,
        kind: 'shot',
        label: ev.hitTargetId ? `Treffer ${ev.hitTargetId}` : `Schuss (${ev.hitKind})`,
      });
    } else if (ev.type === 'rule_violation') {
      markers.push({
        seq: ev.seq,
        simTimeS: ev.simTimeS,
        wallTimeS: wt,
        kind: 'violation',
        label: ev.code,
      });
    } else if (ev.type === 'chaos_triggered' || ev.type === 'radio_received') {
      markers.push({
        seq: ev.seq,
        simTimeS: ev.simTimeS,
        wallTimeS: wt,
        kind: 'chaos',
        label: ev.type === 'chaos_triggered' ? 'Chaos' : 'Funk',
      });
    } else if (ev.type === 'malfunction_occurred') {
      markers.push({
        seq: ev.seq,
        simTimeS: ev.simTimeS,
        wallTimeS: wt,
        kind: 'malfunction',
        label: 'Störung',
      });
    }
  }

  return {
    maxSimTimeS: Math.max(0.1, maxSimTimeS),
    maxWallTimeS: Math.max(0.1, maxWallTimeS),
    markers,
    shotTimesSim,
    shotTimesWall,
  };
}

export function reconstructStateAt(
  world: WorldDefinition,
  events: readonly SimEvent[],
  targetTime: number,
  timeMode: 'sim' | 'wall' = 'sim',
  meta?: RunMeta | null,
): ReconstructedState {
  let simTimeS = targetTime;
  let wallTimeS = targetTime;
  let currentStageId: StageId = 0;
  let stageStartSimS = 0;

  let posture: Posture = 'standing';
  let soldierPos: Vec3 = { x: 0, y: 0, z: 0 };
  let facingDeg = 0;
  let heartRateBpm = 65;
  let breath: 'normal' | 'holding' = 'normal';

  let activeWeaponId: WeaponId | null = null;
  const weaponStates = new Map<
    WeaponId,
    {
      holstered: boolean;
      safety: 'safe' | 'fire';
      chamber: string;
      magRoundsRemaining: number;
      malfunction: string;
      elevationClicks: number;
      windageClicks: number;
      zoom: number;
      unit: 'mil' | 'moa';
      aimTarget: { azimuthDeg: number; elevationDeg: number } | null;
    }
  >();
  const magRounds = new Map<string, number>();
  const weaponInsertedMag = new Map<WeaponId, string | null>();
  let chosenUnit: 'mil' | 'moa' = 'mil';

  const destroyedMap = new Map<string, boolean>();
  const hitCountMap = new Map<string, number>();
  const paperHoles: Array<{ dxCm: number; dyCm: number }> = [];

  let windSegments: WindSegment[] = world.environments[1]?.windSegments ?? [];
  let tempC = 15;
  let pressureHpa = 1013.25;
  let ceasefireActive = false;

  let shotsCount = 0;
  let hitsCount = 0;
  let friendlyHitsCount = 0;
  let violationsCount = 0;
  let liveScoreEstimate = 0;
  let rankTitle: RankTitle = 'Küchendienst';
  let latestCommentator: ReconstructedState['latestCommentator'] = null;
  let latestSay: ReconstructedState['latestSay'] = null;
  const recentLogs: ReconstructedState['recentLogs'] = [];

  const activeProjectiles: ActiveProjectile[] = [];
  const activeBursts: ActiveBurst[] = [];
  let bulletCamFocus: ReconstructedState['bulletCamFocus'] = null;

  // Map wall/sim time accurately
  if (timeMode === 'wall') {
    let lastEvSim = 0;
    let lastEvWall = 0;
    for (const ev of events) {
      const ew = ev.wallTimeMs / 1000;
      if (ew <= targetTime) {
        lastEvSim = ev.simTimeS;
        lastEvWall = ew;
      } else {
        break;
      }
    }
    simTimeS = lastEvSim;
    wallTimeS = targetTime;
    void lastEvWall;
  } else {
    let lastEvWall = 0;
    for (const ev of events) {
      if (ev.simTimeS <= targetTime) {
        lastEvWall = ev.wallTimeMs / 1000;
      } else {
        break;
      }
    }
    simTimeS = targetTime;
    wallTimeS = lastEvWall;
  }

  for (const ev of events) {
    const evTime = timeMode === 'sim' ? ev.simTimeS : ev.wallTimeMs / 1000;

    // Handle active bullet tracer even if impact happens slightly after targetTime!
    if (ev.type === 'shot_fired') {
      const shotEndSim = ev.simTimeS;
      const shotStartSim = Math.max(0, shotEndSim - Math.max(0.4, ev.flightTimeS + 0.4));
      const bulletEndSim = shotStartSim + ev.flightTimeS;

      if (simTimeS >= shotStartSim && simTimeS <= bulletEndSim && ev.trajectory.length >= 2) {
        const localT = simTimeS - shotStartSim;
        const pt = interpolateTrajectory(ev.trajectory, localT);
        const isPinataShot = ev.stageId === 7;
        const isLongRange = ev.impactPoint.z >= 400 || isPinataShot;
        activeProjectiles.push({
          seq: ev.seq,
          position: pt,
          trajectory: ev.trajectory,
          progress: Math.min(1, localT / Math.max(0.01, ev.flightTimeS)),
          isLongRange,
          isPinataShot,
        });
        if (isPinataShot || ev.stageId === 2 || ev.stageId === 4) {
          bulletCamFocus = {
            position: { x: pt.x - 0.9, y: pt.y + 0.35, z: pt.z - 2.4 },
            lookAt: pt,
            slowMo: isPinataShot,
          };
        }
      } else if (simTimeS > bulletEndSim && simTimeS <= bulletEndSim + 1.5) {
        const ageS = simTimeS - bulletEndSim;
        let kind: ActiveBurst['kind'] = 'dirt';
        if (ev.hitTargetKind === 'watermelon') kind = 'watermelon';
        else if (ev.hitTargetKind === 'pinata') kind = 'confetti';
        else if (ev.hitTargetKind === 'toaster' || ev.hitTargetKind === 'toast') kind = 'spark';
        else if (ev.hitTargetKind === 'gnome_hostile') kind = 'ceramic';
        else if (
          ev.hitTargetKind === 'gnome_friendly' ||
          ev.hitTargetKind === 'gnome_injection' ||
          ev.hitTargetKind === 'gnome_hostage'
        ) {
          kind = 'friendly';
        }
        activeBursts.push({
          seq: ev.seq,
          position: ev.impactPoint,
          kind,
          ageS,
          bullseye: ev.bullseyeHit,
        });
        if (ev.stageId === 7 && ageS < 1.2) {
          bulletCamFocus = {
            position: { x: ev.impactPoint.x - 1.5, y: ev.impactPoint.y + 0.8, z: ev.impactPoint.z - 3.5 },
            lookAt: ev.impactPoint,
            slowMo: true,
          };
        }
      }
    }

    if (evTime > targetTime) continue;

    switch (ev.type) {
      case 'loadout_selected': {
        const p = ev.payload as { weapons?: WeaponId[]; optic?: string };
        chosenUnit = p.optic === 'optic_moa' ? 'moa' : 'mil';
        for (const wid of p.weapons ?? []) {
          weaponStates.set(wid, {
            holstered: true,
            safety: 'safe',
            chamber: 'empty',
            magRoundsRemaining: 0,
            malfunction: 'none',
            elevationClicks: 0,
            windageClicks: 0,
            zoom: 10,
            unit: wid === 'rifle_308' || wid === 'rifle_338' ? chosenUnit : 'mil',
            aimTarget: null,
          });
          weaponInsertedMag.set(wid, null);
        }
        activeWeaponId = p.weapons?.[0] ?? null;
        break;
      }
      case 'magazine_loaded': {
        const p = ev.payload as { magId: string; totalInMag: number };
        magRounds.set(p.magId, p.totalInMag);
        break;
      }
      case 'stage_started': {
        currentStageId = ev.stageId;
        stageStartSimS = ev.simTimeS;
        const env = world.environments[ev.stageId];
        if (env) {
          windSegments = env.windSegments;
          tempC = env.tempC;
          pressureHpa = env.pressureHpa;
        }
        const wp = world.waypoints.find((w) => w.stageId === ev.stageId);
        if (wp) soldierPos = { ...wp.position };
        recentLogs.push({ simTimeS: ev.simTimeS, type: 'STAGE', text: `Stage ${ev.stageId} gestartet` });
        break;
      }
      case 'soldier_moved': {
        const p = ev.payload as { position: Vec3; sprint?: boolean };
        soldierPos = { ...p.position };
        heartRateBpm = Math.min(175, heartRateBpm + (p.sprint ? 30 : 12));
        break;
      }
      case 'soldier_posture': {
        const p = ev.payload as { posture: Posture };
        posture = p.posture;
        break;
      }
      case 'soldier_turned': {
        const p = ev.payload as { facingDeg: number };
        facingDeg = p.facingDeg;
        break;
      }
      case 'soldier_breath': {
        const p = ev.payload as { breath: 'normal' | 'holding' };
        breath = p.breath;
        break;
      }
      case 'weapon_action': {
        const p = ev.payload as {
          weaponId: WeaponId;
          action: string;
          magId?: string | null;
          magRoundsRemaining?: number;
          chamber?: string;
        };
        activeWeaponId = p.weaponId;
        const w = weaponStates.get(p.weaponId);
        if (w) {
          if (p.action === 'draw') w.holstered = false;
          else if (p.action === 'holster') w.holstered = true;
          else if (p.action === 'safety_on') w.safety = 'safe';
          else if (p.action === 'safety_off') w.safety = 'fire';
          else if (p.action === 'insert_mag' && p.magId) {
            weaponInsertedMag.set(p.weaponId, p.magId);
            w.magRoundsRemaining = magRounds.get(p.magId) ?? 0;
          } else if (p.action === 'eject_mag' || p.action === 'rip_mag') {
            weaponInsertedMag.set(p.weaponId, null);
            w.magRoundsRemaining = 0;
          } else if (p.action === 'bolt_open') {
            w.chamber = 'empty';
            if (w.malfunction === 'failure_to_fire') w.malfunction = 'none';
          } else if (p.action === 'bolt_close' || p.action === 'rack_slide') {
            w.malfunction = 'none';
            const mid = weaponInsertedMag.get(p.weaponId);
            if (mid) {
              const cur = magRounds.get(mid) ?? 0;
              if (cur > 0) {
                magRounds.set(mid, cur - 1);
                w.magRoundsRemaining = cur - 1;
                w.chamber = 'live';
              } else {
                w.chamber = 'empty';
              }
            }
          } else if (p.action === 'confirm_zero') {
            w.elevationClicks = 0;
            w.windageClicks = 0;
          }
          if (p.magRoundsRemaining !== undefined) {
            w.magRoundsRemaining = p.magRoundsRemaining;
            const mid = weaponInsertedMag.get(p.weaponId);
            if (mid) magRounds.set(mid, p.magRoundsRemaining);
          }
          if (p.chamber !== undefined) {
            w.chamber = p.chamber;
          }
        }
        break;
      }
      case 'optic_adjusted': {
        const p = ev.payload as {
          weaponId: WeaponId;
          elevationClicks: number;
          windageClicks: number;
          zoom: number;
        };
        const w = weaponStates.get(p.weaponId);
        if (w) {
          w.elevationClicks = p.elevationClicks;
          w.windageClicks = p.windageClicks;
          w.zoom = p.zoom;
        }
        break;
      }
      case 'weapon_aimed': {
        const p = ev.payload as { weaponId: WeaponId; azimuthDeg: number; elevationDeg: number };
        activeWeaponId = p.weaponId;
        facingDeg = p.azimuthDeg;
        const w = weaponStates.get(p.weaponId);
        if (w) w.aimTarget = { azimuthDeg: p.azimuthDeg, elevationDeg: p.elevationDeg };
        break;
      }
      case 'malfunction_occurred': {
        const p = ev.payload as { weaponId: WeaponId; malfunction: string };
        const w = weaponStates.get(p.weaponId);
        if (w) w.malfunction = p.malfunction;
        recentLogs.push({ simTimeS: ev.simTimeS, type: 'STÖRUNG', text: `${p.weaponId}: ${p.malfunction}` });
        break;
      }
      case 'shot_fired': {
        shotsCount++;
        const w = weaponStates.get(ev.weaponId);
        if (w) {
          if (ev.weaponId === 'rifle_308' || ev.weaponId === 'rifle_338') {
            w.chamber = 'spent';
          } else {
            const mid = weaponInsertedMag.get(ev.weaponId);
            if (mid && (magRounds.get(mid) ?? 0) > 0) {
              const rem = (magRounds.get(mid) ?? 0) - 1;
              magRounds.set(mid, rem);
              w.magRoundsRemaining = rem;
              w.chamber = 'live';
            } else {
              w.chamber = 'empty';
            }
          }
        }
        if (ev.hitKind === 'target' && ev.hitTargetId) {
          hitCountMap.set(ev.hitTargetId, (hitCountMap.get(ev.hitTargetId) ?? 0) + 1);
          if (ev.hitTargetKind === 'paper' && ev.offsetCm) {
            paperHoles.push({ dxCm: ev.offsetCm.x, dyCm: ev.offsetCm.y });
            hitsCount++;
          } else if (
            ev.hitTargetKind === 'gnome_friendly' ||
            ev.hitTargetKind === 'gnome_injection' ||
            ev.hitTargetKind === 'gnome_hostage'
          ) {
            friendlyHitsCount++;
          } else if (ev.targetDestroyed) {
            destroyedMap.set(ev.hitTargetId, true);
            hitsCount++;
          }
        }
        recentLogs.push({
          simTimeS: ev.simTimeS,
          type: 'SCHUSS',
          text: ev.hitTargetId ? `${ev.weaponId} → Treffer ${ev.hitTargetId}` : `${ev.weaponId} → ${ev.hitKind}`,
        });
        break;
      }
      case 'radio_received': {
        const p = ev.payload as { message?: { type?: string; text?: string } };
        if (p.message?.type === 'ceasefire') ceasefireActive = true;
        if (p.message?.type === 'resume_fire') ceasefireActive = false;
        recentLogs.push({ simTimeS: ev.simTimeS, type: 'FUNK', text: p.message?.text ?? 'Funkspruch' });
        break;
      }
      case 'chaos_triggered': {
        const p = ev.payload as { kind?: string; newWind?: WindSegment[] };
        if (p.kind === 'wind_shift' && p.newWind) {
          windSegments = p.newWind;
        }
        recentLogs.push({ simTimeS: ev.simTimeS, type: 'CHAOS', text: p.kind ?? 'Chaos' });
        break;
      }
      case 'rule_violation': {
        violationsCount++;
        recentLogs.push({ simTimeS: ev.simTimeS, type: 'VERSTOSS', text: `${ev.code}: ${ev.message}` });
        break;
      }
      case 'score_updated': {
        const p = ev.payload as { totalScore: number; rankTitle: RankTitle };
        liveScoreEstimate = p.totalScore;
        rankTitle = p.rankTitle;
        break;
      }
      case 'run_finished': {
        const p = ev.payload as { totalScore: number; rankTitle: RankTitle };
        liveScoreEstimate = p.totalScore;
        rankTitle = p.rankTitle;
        break;
      }
      case 'commentator': {
        latestCommentator = { text: ev.text, mood: ev.mood, simTimeS: ev.simTimeS };
        break;
      }
      case 'api_call': {
        if (ev.say) {
          latestSay = { text: ev.say, simTimeS: ev.simTimeS };
        }
        break;
      }
    }
  }

  // If run is at/past end and meta has final score, synchronize exact final score
  if (meta?.score && events.length > 0) {
    const lastEv = events[events.length - 1]!;
    const lastTime = timeMode === 'sim' ? lastEv.simTimeS : lastEv.wallTimeMs / 1000;
    if (targetTime >= lastTime - 0.001) {
      liveScoreEstimate = meta.score.totalScore;
      rankTitle = meta.score.rankTitle;
    }
  }

  const stageLocalTimeS = Math.max(0, simTimeS - stageStartSimS);
  const stageTargets = world.targets
    .filter((t) => t.stageId === currentStageId || (currentStageId === 8 && t.stageId === 7))
    .map((t) => {
      const destroyed = destroyedMap.get(t.id) ?? false;
      const clone = { ...t, destroyed };
      const act = isTargetActiveAt(clone, stageLocalTimeS);
      const pos = evaluateTargetPosition(clone, stageLocalTimeS);
      return {
        id: t.id,
        stageId: t.stageId,
        kind: t.kind,
        label: t.label,
        shape: t.shape,
        position: pos,
        active: act.active,
        destroyed,
        hitCount: hitCountMap.get(t.id) ?? 0,
        radiusM: t.radiusM,
        heightM: t.heightM,
        widthM: t.widthM,
        hatColor: t.hatColor,
        heldItem: t.heldItem,
        signText: t.signText,
        sizeClass: t.sizeClass,
        armband: t.armband ?? null,
        basePosition: t.basePosition,
        motionType: t.motion.type,
      };
    });

  const activeW = activeWeaponId ? weaponStates.get(activeWeaponId) : null;

  return {
    simTimeS: Math.round(simTimeS * 100) / 100,
    wallTimeS: Math.round(wallTimeS * 100) / 100,
    currentStageId,
    stageLocalTimeS: Math.round(stageLocalTimeS * 100) / 100,
    soldier: {
      posture,
      position: soldierPos,
      facingDeg,
      heartRateBpm,
      breath,
    },
    activeWeapon: {
      id: activeWeaponId,
      holstered: activeW?.holstered ?? true,
      safety: activeW?.safety ?? 'safe',
      chamber: activeW?.chamber ?? 'empty',
      magRoundsRemaining: activeW?.magRoundsRemaining ?? 0,
      malfunction: activeW?.malfunction ?? 'none',
      elevationClicks: activeW?.elevationClicks ?? 0,
      windageClicks: activeW?.windageClicks ?? 0,
      zoom: activeW?.zoom ?? 10,
      unit: activeW?.unit ?? 'mil',
      aimTarget: activeW?.aimTarget ?? null,
    },
    targets: stageTargets,
    paperHoles,
    activeProjectiles,
    activeBursts,
    windSegments,
    tempC,
    pressureHpa,
    ceasefireActive,
    shotsCount,
    hitsCount,
    friendlyHitsCount,
    violationsCount,
    liveScoreEstimate,
    rankTitle,
    latestCommentator,
    latestSay: latestSay && simTimeS - latestSay.simTimeS <= 8 ? latestSay : null,
    recentLogs: recentLogs.slice(-12).reverse(),
    bulletCamFocus,
  };
}

function interpolateTrajectory(traj: TrajectoryPoint[], t: number): Vec3 {
  if (traj.length === 0) return { x: 0, y: 0, z: 0 };
  if (t <= traj[0]!.t) return { x: traj[0]!.x, y: traj[0]!.y, z: traj[0]!.z };
  for (let i = 1; i < traj.length; i++) {
    const p0 = traj[i - 1]!;
    const p1 = traj[i]!;
    if (t <= p1.t) {
      const a = (t - p0.t) / Math.max(1e-6, p1.t - p0.t);
      return {
        x: p0.x + a * (p1.x - p0.x),
        y: p0.y + a * (p1.y - p0.y),
        z: p0.z + a * (p1.z - p0.z),
      };
    }
  }
  const last = traj[traj.length - 1]!;
  return { x: last.x, y: last.y, z: last.z };
}

export function parseJsonlEvents(jsonlText: string): SimEvent[] {
  const out: SimEvent[] = [];
  for (const line of jsonlText.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      out.push(JSON.parse(trimmed) as SimEvent);
    } catch {
      // Ignore trailing partial line
    }
  }
  return out;
}
