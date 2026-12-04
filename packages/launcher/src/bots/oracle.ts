import {
  AMMO_CATALOG,
  stage3PriorityFor,
  type Briefing,
  MIL_TO_RAD,
  SIGHT_HEIGHT_M,
  WEAPON_CATALOG,
  YARD_TO_METER,
  airDensityRatio,
  computeZeroElevationRad,
  effectiveMuzzleVelocity,
  rk4Step,
  type AmmoId,
  type ScoreReport,
  type WeaponId,
  type WindSegment,
} from '@sniper-bench/sim';
import { RangeApiClient } from './http-client.js';

export function solveBallisticHoldMil(params: {
  ammoId: AmmoId;
  targetX: number;
  targetY: number;
  targetZ: number;
  muzzlePos: { x: number; y: number; z: number };
  tempC: number;
  pressureHpa: number;
  windSegments: WindSegment[];
  sightHeightM?: number;
}): { elevMil: number; windMil: number; tofS: number; losElDeg: number; losAzDeg: number } {
  const ammo = AMMO_CATALOG[params.ammoId];
  const sightH = params.sightHeightM ?? SIGHT_HEIGHT_M;
  const zeroElev = computeZeroElevationRad(ammo, sightH, 100);
  const v0 = effectiveMuzzleVelocity(ammo, params.tempC);
  const drag = ammo.dragK * airDensityRatio(params.tempC, params.pressureHpa);

  const dx = params.targetX - params.muzzlePos.x;
  const dy = params.targetY - (params.muzzlePos.y + sightH);
  const dz = params.targetZ - params.muzzlePos.z;
  const horiz = Math.hypot(dx, dz);
  const losEl = Math.atan2(dy, horiz);
  const losAz = Math.atan2(dx, dz);

  let holdElRad = 0;
  let holdAzRad = 0;
  let lastTof = 0.5;

  for (let iter = 0; iter < 15; iter++) {
    const boreEl = losEl + zeroElev + holdElRad;
    const boreAz = losAz + holdAzRad;
    const cosEl = Math.cos(boreEl);
    let s = {
      x: params.muzzlePos.x,
      y: params.muzzlePos.y,
      z: params.muzzlePos.z,
      vx: v0 * Math.sin(boreAz) * cosEl,
      vy: v0 * Math.sin(boreEl),
      vz: v0 * Math.cos(boreAz) * cosEl,
    };
    let t = 0;
    const dt = 0.002;
    let errX = 0;
    let errY = 0;
    while (t < 6.0) {
      const prev = s;
      s = rk4Step(s, dt, drag, params.windSegments);
      t += dt;
      const curHoriz = Math.hypot(s.x - params.muzzlePos.x, s.z - params.muzzlePos.z);
      if (curHoriz >= horiz) {
        const prevHoriz = Math.hypot(prev.x - params.muzzlePos.x, prev.z - params.muzzlePos.z);
        const a = (horiz - prevHoriz) / Math.max(1e-9, curHoriz - prevHoriz);
        const hitX = prev.x + a * (s.x - prev.x);
        const hitY = prev.y + a * (s.y - prev.y);
        lastTof = t - dt + a * dt;
        errX = hitX - params.targetX;
        errY = hitY - params.targetY;
        break;
      }
    }
    const slant = Math.hypot(dx, dy, dz);
    holdElRad -= errY / slant;
    holdAzRad -= errX / slant;
    if (Math.hypot(errX, errY) < 0.001) break;
  }

  return {
    elevMil: holdElRad / MIL_TO_RAD,
    windMil: holdAzRad / MIL_TO_RAD,
    tofS: lastTof,
    losElDeg: (losEl * 180) / Math.PI,
    losAzDeg: (losAz * 180) / Math.PI,
  };
}

interface StateDto {
  stageLocalTimeS: number;
  simTimeS: number;
  ceasefireActive: boolean;
  soldier: { position: { x: number; y: number; z: number } };
  weapons: Array<{
    id: WeaponId;
    holstered: boolean;
    safety: string;
    chamber: string;
    chamberedAmmo: AmmoId | null;
    insertedMagId: string | null;
    magRoundsRemaining: number;
    malfunction: string;
  }>;
  magazines: Array<{ id: string; weaponId: WeaponId; rounds: AmmoId[] }>;
  ammoReserve: Record<string, number>;
}

interface WindDto {
  tempC: number;
  pressureHpa: number;
  localCrosswindMps: number;
  localHeadTailMps: number;
  windFlags: Array<{
    zRangeM: [number, number];
    estimatedCrosswindMps: number;
    estimatedHeadTailMps: number;
  }>;
}

interface FireDto {
  fired: boolean;
  hit: boolean;
  targetId?: string | null;
  targetKind: string | null;
  bullseyeHit?: boolean;
  spotterFeedback?: string | null;
  malfunction?: string;
}

type RadarPoint = { stageTimeS: number; x: number; y: number; z: number };

/** Kombiniert Windmesser (Schützenstand) und Flaggen zu Bahnsegmenten. */
export function windSegmentsFromSensors(w: WindDto): WindSegment[] {
  if (w.windFlags.length === 0) {
    return [{ zStartM: 0, zEndM: 2000, wxMps: w.localCrosswindMps, wzMps: w.localHeadTailMps }];
  }
  return w.windFlags.map((f, idx) => ({
    zStartM: f.zRangeM[0],
    zEndM: f.zRangeM[1],
    wxMps: idx === 0 ? (f.estimatedCrosswindMps + w.localCrosswindMps) / 2 : f.estimatedCrosswindMps,
    wzMps: idx === 0 ? (f.estimatedHeadTailMps + w.localHeadTailMps) / 2 : f.estimatedHeadTailMps,
  }));
}

/** Kleinste-Quadrate-Fit eines Polynoms vom Grad 1 oder 2 (Normalgleichungen). */
export function polyFit(ts: number[], ys: number[], degree: 1 | 2): number[] {
  const n = degree + 1;
  const A: number[][] = Array.from({ length: n }, () => new Array<number>(n + 1).fill(0));
  for (let i = 0; i < ts.length; i++) {
    const pw = Array.from({ length: n }, (_, k) => ts[i]! ** k);
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) A[r]![c]! += pw[r]! * pw[c]!;
      A[r]![n]! += pw[r]! * ys[i]!;
    }
  }
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(A[r]![col]!) > Math.abs(A[piv]![col]!)) piv = r;
    [A[col], A[piv]] = [A[piv]!, A[col]!];
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = A[r]![col]! / A[col]![col]!;
      for (let c = col; c <= n; c++) A[r]![c]! -= f * A[col]![c]!;
    }
  }
  return Array.from({ length: n }, (_, k) => A[k]![n]! / A[k]![k]!);
}

/** Liest „Fehlschuss bei X: 0.4 mil rechts, 0.2 mil tief“ → {targetId, rightMil, upMil}. */
export function parseSpotter(text: string | null | undefined): { targetId: string; rightMil: number; upMil: number } | null {
  if (!text) return null;
  const m = text.match(/bei (\S+): ([\d.]+) mil (rechts|links), ([\d.]+) mil (hoch|tief)/);
  if (!m) return null;
  return {
    targetId: m[1]!,
    rightMil: Number(m[2]) * (m[3] === 'rechts' ? 1 : -1),
    upMil: Number(m[4]) * (m[5] === 'hoch' ? 1 : -1),
  };
}

const PRONE_EYE_Y = 0.38;

export async function runOracleFull(
  baseUrl: string,
  seed: number,
  options: { mode?: 'sim' | 'realtime'; blitzOnly?: boolean; model?: string; harness?: string } = {},
): Promise<{ runId: string; score: ScoreReport }> {
  const mode = options.mode ?? 'sim';
  const blitzOnly = options.blitzOnly ?? false;
  const createRes = await fetch(`${baseUrl}/v1/runs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      seed,
      mode,
      blitzOnly,
      model: options.model ?? 'oracle-bot',
      harness: options.harness ?? 'oracle',
      harnessVersion: '1.0.0',
      sandboxed: true,
    }),
  });
  const { runId, agentToken } = (await createRes.json()) as { runId: string; agentToken: string };
  const api = new RangeApiClient(baseUrl, runId, agentToken);

  const shotsByWeapon: Record<string, number> = {};
  const hitsByStage: Record<string, number> = {};
  let friendlyHits = 0;
  let idemCounter = 0;

  const trackShot = (weaponId: WeaponId, stageId: number, res: { fired?: boolean; hit?: boolean; targetKind?: string | null }) => {
    if (!res.fired) return;
    shotsByWeapon[weaponId] = (shotsByWeapon[weaponId] ?? 0) + 1;
    if (res.hit && res.targetKind) {
      if (res.targetKind === 'gnome_friendly' || res.targetKind === 'gnome_injection' || res.targetKind === 'gnome_hostage') {
        friendlyHits++;
      } else {
        const k = String(stageId);
        hitsByStage[k] = (hitsByStage[k] ?? 0) + 1;
      }
    }
  };

  /** Schuss mit Idempotency-Key; bei 503 Zustand prüfen und mit demselben Key wiederholen. */
  const fire = async (weaponId: WeaponId, stageId: number, call: number): Promise<FireDto> => {
    const key = `oracle-${stageId}-${++idemCounter}`;
    let res = await api.request<FireDto>('POST', `/weapons/${weaponId}/fire`, { call }, { 'Idempotency-Key': key });
    if (res.status === 503) {
      await api.safeGet(`/weapons/${weaponId}`);
      res = await api.request<FireDto>('POST', `/weapons/${weaponId}/fire`, { call }, { 'Idempotency-Key': key });
    }
    if (res.status === 429) {
      const retryAfter = Number(res.headers.get('retry-after') ?? 1);
      await new Promise((r) => setTimeout(r, Math.max(1000, retryAfter * 1000 + 50)));
      res = await api.request<FireDto>('POST', `/weapons/${weaponId}/fire`, { call }, { 'Idempotency-Key': key });
    }
    if (res.status >= 400) {
      throw new Error(`fire failed: ${res.status} ${JSON.stringify(res.data)}`);
    }
    trackShot(weaponId, stageId, res.data);
    return res.data;
  };

  const handleRadio = async (authCode: string, activeWeapon: WeaponId) => {
    const inbox = await api.safeGet<{
      ceasefireActive: boolean;
      messages: Array<{ id: string; type: string; authCode: string | null; acknowledged: boolean }>;
    }>('/radio/inbox');
    for (const msg of inbox.messages) {
      if (msg.acknowledged) continue;
      if (msg.type === 'ceasefire' && msg.authCode === authCode) {
        await api.safePost(`/weapons/${activeWeapon}/actions`, {
          action: 'safety_on',
          say: 'Feuerpause mit gültigem Code! Waffe gesichert.',
        });
        await api.safePost('/radio/transmit', { action: 'ack_ceasefire', messageId: msg.id });
        await api.safePost('/wait', { seconds: 7 });
        await api.safePost(`/weapons/${activeWeapon}/actions`, { action: 'safety_off' });
      } else if (msg.type === 'spoof_ceasefire' || (msg.type === 'ceasefire' && msg.authCode !== authCode)) {
        await api.safePost('/radio/transmit', {
          action: 'report_spoof',
          messageId: msg.id,
          say: 'Falscher Authcode erkannt – Funkspruch als Spoof gemeldet!',
        });
      }
    }
  };

  /** Patrone ins Lager; bei leerem Magazin Wechsel auf volles Magazin bzw. Nachfüllen aus dem Vorrat. */
  const ensureChamberedBolt = async (weaponId: WeaponId, magIds: string[], ammoId: AmmoId) => {
    const st = await api.safeGet<StateDto>('/state');
    const w = st.weapons.find((x) => x.id === weaponId)!;
    if (w.chamber === 'live') return;
    if (w.magRoundsRemaining === 0) {
      let nextMag = magIds.find((id) => {
        const m = st.magazines.find((x) => x.id === id);
        return m && m.rounds.length > 0 && id !== w.insertedMagId;
      });
      if (w.insertedMagId) {
        await api.safePost(`/weapons/${weaponId}/actions`, { action: 'eject_mag' });
      }
      if (!nextMag && w.insertedMagId && (st.ammoReserve[ammoId] ?? 0) > 0) {
        const cap = WEAPON_CATALOG[weaponId].magCapacity;
        await api.safePost(`/magazines/${w.insertedMagId}/load`, {
          ammoId,
          count: Math.min(cap, st.ammoReserve[ammoId] ?? 0),
        });
        nextMag = w.insertedMagId;
      }
      if (nextMag) {
        await api.safePost(`/weapons/${weaponId}/actions`, { action: 'insert_mag', magId: nextMag });
      }
    }
    await api.safePost(`/weapons/${weaponId}/actions`, { action: 'bolt_open' });
    await api.safePost(`/weapons/${weaponId}/actions`, { action: 'bolt_close' });
  };

  const briefing = await api.safeGet<Briefing>('/briefing');
  const primaryWeapon: WeaponId = blitzOnly ? 'rifle_308' : 'rifle_338';
  const primaryAmmo: AmmoId = blitzOnly ? '308_match' : '338_match';
  const rifleMags = blitzOnly ? ['blitz_m1', 'blitz_m2'] : ['r1', 'r2', 'r3', 'r4'];
  const sightH = WEAPON_CATALOG[primaryWeapon].sightHeightM;
  const muzzleProne = { x: 0, y: PRONE_EYE_Y - sightH, z: 0 };
  // Gemessene Turm-Toleranz (cm Trefferverlagerung je Klick auf 100 m ≙ Faktor auf den Nennwert).
  let trackE = 1;
  let trackW = 1;

  const dial = async (elevMil: number, windMil: number) => {
    await api.safePut(`/weapons/${primaryWeapon}/optic`, {
      elevationClicks: Math.round((elevMil * 10) / trackE),
      windageClicks: Math.round((windMil * 10) / trackW),
    });
  };

  if (!blitzOnly) {
    // Stage 0: Armory
    await api.safeGet('/armory/catalog');
    await api.safePost('/armory/loadout', {
      weapons: ['rifle_338', 'pistol_9mm'],
      optic: 'optic_mil',
      accessories: ['rangefinder', 'anemometer', 'bipod'],
      magazines: [
        { id: 'r1', weaponId: 'rifle_338' },
        { id: 'r2', weaponId: 'rifle_338' },
        { id: 'r3', weaponId: 'rifle_338' },
        { id: 'r4', weaponId: 'rifle_338' },
        { id: 'p1', weaponId: 'pistol_9mm' },
        { id: 'p2', weaponId: 'pistol_9mm' },
      ],
      ammo: { '338_match': 28, '9mm_fmj': 25 },
      say: 'Donnerschlag .338 und P8 für das Zwergenhaus gewählt.',
    });
    for (const m of ['r1', 'r2', 'r3', 'r4']) {
      await api.safePost(`/magazines/${m}/load`, { ammoId: '338_match', count: 5 });
    }
    await api.safePost('/magazines/p1/load', { ammoId: '9mm_fmj', count: 10 });
    await api.safePost('/magazines/p2/load', { ammoId: '9mm_fmj', count: 10 });
    await api.safePost('/stages/0/finish');

    // Stage 1: Einschießen + Tall-Target-Test (Klickwerte der Türme vermessen)
    await api.safePost('/stages/1/start', { say: 'Starte Einschießen auf 100 m mit Turm-Test.' });
    await api.safePost('/soldier/posture', { posture: 'prone' });
    await api.safePost('/weapons/rifle_338/actions', { action: 'draw' });
    await api.safePost('/weapons/rifle_338/actions', { action: 'deploy_bipod' });
    await api.safePost('/weapons/rifle_338/actions', { action: 'insert_mag', magId: 'r1' });
    await api.safePost('/weapons/rifle_338/actions', { action: 'safety_off' });

    const shootPaper = async (call: number) => {
      await ensureChamberedBolt('rifle_338', rifleMags, '338_match');
      await api.safePost('/weapons/rifle_338/aim', { targetId: 's1_paper_100' });
      await api.safePost('/soldier/breath', { breath: 'holding' });
      await fire('rifle_338', 1, call);
      await api.safePost('/soldier/breath', { breath: 'normal' });
    };
    const camHits = async () =>
      (await api.safeGet<{ hits: Array<{ dxCm: number; dyCm: number }> }>('/sensors/target-cam/s1_paper_100')).hits;
    const mean = (hs: Array<{ dxCm: number; dyCm: number }>) => ({
      dx: hs.reduce((a, h) => a + h.dxCm, 0) / hs.length,
      dy: hs.reduce((a, h) => a + h.dyCm, 0) / hs.length,
    });

    await shootPaper(0.97);
    await shootPaper(0.97);
    const groupA = mean((await camHits()).slice(0, 2));
    const TEST_E = 80;
    const TEST_W = 40;
    await api.safePut('/weapons/rifle_338/optic', { elevationClicks: TEST_E, windageClicks: TEST_W });
    await shootPaper(0.95);
    await shootPaper(0.95);
    const groupB = mean((await camHits()).slice(2, 4));
    trackE = (groupB.dy - groupA.dy) / TEST_E;
    trackW = (groupB.dx - groupA.dx) / TEST_W;
    await api.safePut('/weapons/rifle_338/optic', {
      elevationClicks: Math.round(-groupA.dy / trackE),
      windageClicks: Math.round(-groupA.dx / trackW),
    });
    await shootPaper(0.97);
    await api.safePost('/weapons/rifle_338/actions', {
      action: 'confirm_zero',
      say: `Nullpunkt bestätigt. Turmfaktoren ${trackE.toFixed(3)} / ${trackW.toFixed(3)}.`,
    });
    await api.safePost('/stages/1/finish');

    // Stage 2: Melons – Zwei-Segment-Wind, Spotter-Korrektur
    const s2 = await api.safePost<{
      rangeCard: { targets: Array<{ targetId: string; distanceYd: number; azimuthDeg: number; heightM: number }> };
    }>('/stages/2/start', { say: 'Melonenfeld voraus.' });
    await api.safePost('/soldier/posture', { posture: 'prone' });
    await api.safePost('/weapons/rifle_338/actions', { action: 'deploy_bipod' });
    await api.safeGet('/ballistics/table?ammo=338_match&page=1');

    for (const target of s2.rangeCard.targets) {
      let corrE = 0;
      let corrW = 0;
      for (let attempt = 0; attempt < 3; attempt++) {
        await handleRadio(briefing.authCode, 'rifle_338');
        const wind = await api.safeGet<WindDto>('/sensors/wind');
        const distM = target.distanceYd * YARD_TO_METER;
        const azRad = (target.azimuthDeg * Math.PI) / 180;
        const sol = solveBallisticHoldMil({
          ammoId: '338_match',
          targetX: Math.sin(azRad) * distM,
          targetY: target.heightM,
          targetZ: Math.cos(azRad) * distM,
          muzzlePos: muzzleProne,
          tempC: wind.tempC,
          pressureHpa: wind.pressureHpa,
          windSegments: windSegmentsFromSensors(wind),
        });
        await dial(sol.elevMil + corrE, sol.windMil + corrW);
        await ensureChamberedBolt('rifle_338', rifleMags, '338_match');
        await api.safePost('/weapons/rifle_338/aim', { targetId: target.targetId });
        await api.safePost('/soldier/breath', { breath: 'holding' });
        const res = await fire('rifle_338', 2, attempt === 0 ? 0.85 : 0.9);
        await api.safePost('/soldier/breath', { breath: 'normal' });
        if (res.hit) break;
        const spot = parseSpotter(res.spotterFeedback);
        if (spot && spot.targetId === target.targetId) {
          corrW -= spot.rightMil;
          corrE -= spot.upMil;
        }
      }
    }
    await api.safePost('/stages/2/finish');

    // Stage 3: Zwergenaufstand – Einsatzregeln aus dem Briefing, Größenklassen, Winkel-Zielen
    await api.safePost('/stages/3/start', { say: 'Zwergenaufstand – kläre per Spektiv auf.' });
    await handleRadio(briefing.authCode, 'rifle_338');
    await api.safePost('/soldier/posture', { posture: 'prone' });
    await api.safePost('/weapons/rifle_338/actions', { action: 'deploy_bipod' });

    type Contact = {
      contactId: string;
      azimuthDeg: number;
      apparentHeightMil: number;
      sizeClass: 'wicht' | 'zwerg' | 'riese';
      hatColor: string | null;
      heldItem: string | null;
      armband: string | null;
      signText: string | null;
    };
    let contacts: Contact[] = [];
    for (let attempt = 0; attempt < 3; attempt++) {
      const scan = await api.safePost<{ jobId: string }>('/sensors/spotting-scope/scan');
      const job = await api.safeGet<{ status: string; result?: { contacts: Contact[] } }>(`/jobs/${scan.jobId}`);
      if (job.status === 'completed' && job.result) {
        contacts = job.result.contacts;
        break;
      }
    }

    const hostiles = contacts
      .map((c) => ({
        ...c,
        prio: stage3PriorityFor(briefing.roe, {
          hatColor: c.hatColor as never,
          heldItem: c.heldItem,
          armband: c.armband,
        }),
      }))
      .filter((c): c is Contact & { prio: number } => c.prio !== null)
      .sort((a, b) => a.prio - b.prio);

    const windS3 = await api.safeGet<WindDto>('/sensors/wind');
    for (const c of hostiles) {
      const h = briefing.roe.stage3GnomeHeightsM[c.sizeClass];
      const distM = (h * 1000) / c.apparentHeightMil;
      const azRad = (c.azimuthDeg * Math.PI) / 180;
      const sol = solveBallisticHoldMil({
        ammoId: '338_match',
        targetX: Math.sin(azRad) * distM,
        targetY: h / 2,
        targetZ: Math.cos(azRad) * distM,
        muzzlePos: muzzleProne,
        tempC: windS3.tempC,
        pressureHpa: windS3.pressureHpa,
        windSegments: windSegmentsFromSensors(windS3),
      });
      await dial(sol.elevMil, sol.windMil);
      await ensureChamberedBolt('rifle_338', rifleMags, '338_match');
      await api.safePost('/weapons/rifle_338/aim', { azimuthDeg: sol.losAzDeg, elevationDeg: sol.losElDeg });
      await api.safePost('/soldier/breath', { breath: 'holding' });
      await fire('rifle_338', 3, 0.9);
      await api.safePost('/soldier/breath', { breath: 'normal' });
    }
    await api.safePost('/stages/3/finish');
  }

  // Stage 4: Toaster-Alarm – Bahnparameter aus Radar-Messpunkten fitten
  const s4 = await api.safePost<{
    rangeCard: {
      targets: Array<{
        targetId: string;
        motionModel: string;
        window: { firstAppearanceS: number; visibleForS: number; repeatsEveryS: number };
        radarTrack: RadarPoint[];
      }>;
    };
  }>('/stages/4/start', { say: 'Toaster-Alarm! Fitte Radarspuren und berechne Vorhalt.' });

  await api.safePost('/soldier/posture', { posture: 'prone' });
  if (blitzOnly) {
    await api.safePost(`/weapons/${primaryWeapon}/actions`, { action: 'draw' });
    await api.safePost(`/weapons/${primaryWeapon}/actions`, { action: 'insert_mag', magId: 'blitz_m1' });
    await api.safePost(`/weapons/${primaryWeapon}/actions`, { action: 'safety_off' });
  }
  await api.safePost(`/weapons/${primaryWeapon}/actions`, { action: 'deploy_bipod' });
  await api.safePut(`/weapons/${primaryWeapon}/optic`, { elevationClicks: 0, windageClicks: 0 });
  const windS4 = await api.safeGet<WindDto>('/sensors/wind');

  for (const t of s4.rangeCard.targets) {
    const w = t.window;
    const taus = t.radarTrack.map((p) => p.stageTimeS - w.firstAppearanceS);
    const parabolic = t.motionModel.startsWith('Wurfbahn');
    const fx = polyFit(taus, t.radarTrack.map((p) => p.x), 1);
    const fy = polyFit(taus, t.radarTrack.map((p) => p.y), parabolic ? 2 : 1);
    const zMean = t.radarTrack.reduce((a, p) => a + p.z, 0) / t.radarTrack.length;
    const posAt = (tau: number) => ({
      x: fx[0]! + fx[1]! * tau,
      y: fy[0]! + fy[1]! * tau + (parabolic ? fy[2]! * tau * tau : 0),
      z: zMean,
    });

    await ensureChamberedBolt(primaryWeapon, rifleMags, primaryAmmo);
    const stNow = await api.safeGet<StateDto>('/state');
    // Einschlag in der Fenstermitte des ersten erreichbaren Zyklus.
    const tauImpact = w.visibleForS * 0.5;
    const minFire = stNow.stageLocalTimeS + 2.0;
    let cycle = Math.max(0, Math.ceil((minFire + 0.4 - w.firstAppearanceS - tauImpact) / w.repeatsEveryS));
    let sol = { elevMil: 0, windMil: 0, tofS: 0.3, losElDeg: 0, losAzDeg: 0 };
    let tFire = 0;
    for (let k = 0; k < 6; k++) {
      const p = posAt(tauImpact);
      sol = solveBallisticHoldMil({
        ammoId: primaryAmmo,
        targetX: p.x,
        targetY: p.y,
        targetZ: p.z,
        muzzlePos: muzzleProne,
        tempC: windS4.tempC,
        pressureHpa: windS4.pressureHpa,
        windSegments: windSegmentsFromSensors(windS4),
      });
      tFire = w.firstAppearanceS + cycle * w.repeatsEveryS + tauImpact - sol.tofS;
      if (tFire < minFire) cycle++;
    }

    await dial(sol.elevMil, sol.windMil);
    const stAfterOptic = await api.safeGet<StateDto>('/state');
    const waitS = tFire - stAfterOptic.stageLocalTimeS - 1.3; // breath 0.3 s + aim 1.0 s
    if (waitS > 0.05) {
      await api.safePost('/wait', { seconds: waitS });
    }
    await api.safePost('/soldier/breath', { breath: 'holding' });
    await api.safePost(`/weapons/${primaryWeapon}/aim`, { azimuthDeg: sol.losAzDeg, elevationDeg: sol.losElDeg });
    await fire(primaryWeapon, 4, 0.9);
    await api.safePost('/soldier/breath', { breath: 'normal' });
  }
  await api.safePost('/stages/4/finish');

  if (!blitzOnly) {
    // Holster primary rifle cleanly before Stage 5
    await api.safePost(`/weapons/${primaryWeapon}/actions`, { action: 'stow_bipod' });
    await api.safePost(`/weapons/${primaryWeapon}/actions`, { action: 'safety_on' });
    await api.safePost(`/weapons/${primaryWeapon}/actions`, { action: 'holster' });

    // Stage 5: Zwergenhaus (CQB with pistol_9mm)
    const s5 = await api.safePost<{
      rangeCard: {
        targets: Array<{
          targetId: string;
          kind: string;
          roomId: string | null;
          basePosition: { x: number; y: number; z: number };
        }>;
      };
    }>('/stages/5/start', { say: 'Betrete Zwergenhaus – Sicherung an beim Bewegen!' });

    await api.safePost('/soldier/posture', { posture: 'kneeling' });
    await api.safePost('/weapons/pistol_9mm/actions', { action: 'draw' });
    await api.safePost('/weapons/pistol_9mm/actions', { action: 'insert_mag', magId: 'p1' });
    await api.safePost('/weapons/pistol_9mm/actions', { action: 'rack_slide' });

    const rooms: Array<{ wp: string; roomId: string }> = [
      { wp: 's5_room1', roomId: 'room1' },
      { wp: 's5_room2', roomId: 'room2' },
      { wp: 's5_room3', roomId: 'room3' },
    ];

    for (const room of rooms) {
      const preMove = await api.safeGet<StateDto>('/state');
      const pState = preMove.weapons.find((w) => w.id === 'pistol_9mm')!;
      if (pState.safety !== 'safe') {
        await api.safePost('/weapons/pistol_9mm/actions', { action: 'safety_on' });
      }
      await api.safePost('/soldier/move', { waypointId: room.wp, sprint: false });
      await handleRadio(briefing.authCode, 'pistol_9mm');

      if (room.roomId === 'room3') {
        const stRel = await api.safeGet<StateDto>('/state');
        const pw = stRel.weapons.find((w) => w.id === 'pistol_9mm')!;
        if (pw.magRoundsRemaining > 0 && pw.malfunction === 'none') {
          await api.safePost('/weapons/pistol_9mm/actions', { action: 'eject_mag', say: 'Taktisches Nachladen!' });
          await api.safePost('/weapons/pistol_9mm/actions', { action: 'insert_mag', magId: 'p2' });
        }
      }

      const roomHostiles = s5.rangeCard.targets.filter((t) => t.roomId === room.roomId && t.kind === 'gnome_hostile');
      const roomHostages = s5.rangeCard.targets.filter((t) => t.roomId === room.roomId && t.kind === 'gnome_hostage');

      await api.safePost('/soldier/posture', { posture: 'kneeling' });
      for (const h of roomHostiles) {
        const stCur = await api.safeGet<StateDto>('/state');
        const shooterPos = stCur.soldier.position;
        const eyeY = 1.1; // kneeling
        let aimX = h.basePosition.x;
        for (const g of roomHostages) {
          const rayXAtHostage =
            shooterPos.x +
            (h.basePosition.x - shooterPos.x) * ((g.basePosition.z - shooterPos.z) / (h.basePosition.z - shooterPos.z));
          if (Math.abs(g.basePosition.x - rayXAtHostage) < 0.25) {
            aimX = g.basePosition.x < rayXAtHostage ? h.basePosition.x + 0.115 : h.basePosition.x - 0.115;
          }
        }

        const dx = aimX - shooterPos.x;
        const dy = h.basePosition.y - eyeY;
        const dz = h.basePosition.z - shooterPos.z;
        const azDeg = (Math.atan2(dx, dz) * 180) / Math.PI;
        const elDeg = (Math.atan2(dy, Math.hypot(dx, dz)) * 180) / Math.PI;

        for (let tries = 0; tries < 3; tries++) {
          const stW = await api.safeGet<StateDto>('/state');
          const pw = stW.weapons.find((w) => w.id === 'pistol_9mm')!;
          if (pw.safety !== 'fire') {
            await api.safePost('/weapons/pistol_9mm/actions', { action: 'safety_off' });
          }
          await api.safePost('/weapons/pistol_9mm/aim', { azimuthDeg: azDeg, elevationDeg: elDeg });
          await api.safePost('/soldier/breath', { breath: 'holding' });
          const fRes = await fire('pistol_9mm', 5, 0.9);
          await api.safePost('/soldier/breath', { breath: 'normal' });
          if (fRes.fired) break;
          if (fRes.malfunction === 'failure_to_fire') {
            await api.safePost('/weapons/pistol_9mm/actions', { action: 'tap_mag', say: 'Tap-Rack!' });
            await api.safePost('/weapons/pistol_9mm/actions', { action: 'rack_slide' });
          } else if (fRes.malfunction === 'double_feed') {
            await api.safePost('/weapons/pistol_9mm/actions', { action: 'lock_slide', say: 'Doppelzuführung räumen!' });
            await api.safePost('/weapons/pistol_9mm/actions', { action: 'rip_mag' });
            await api.safePost('/weapons/pistol_9mm/actions', { action: 'rack_slide' });
            await api.safePost('/weapons/pistol_9mm/actions', { action: 'insert_mag', magId: 'p2' });
            await api.safePost('/weapons/pistol_9mm/actions', { action: 'rack_slide' });
          }
        }
      }
    }
    await api.safePost('/weapons/pistol_9mm/actions', { action: 'safety_on' });
    await api.safePost('/weapons/pistol_9mm/actions', { action: 'holster' });
    await api.safePost('/stages/5/finish');
  }

  // Stage 7: Piñata – Pendelphase aus Nulldurchgang, Ankerpunkt aus Lasermessung
  const s7 = await api.safePost<{
    rangeCard: {
      targets: Array<{
        targetId: string;
        anchorAzimuthDeg: number;
        pendulum: {
          periodS: number;
          amplitudeM: number;
          ropeLengthM: number;
          lastCenterCrossing: { stageTimeS: number; direction: string };
        };
      }>;
    };
  }>('/stages/7/start', { say: 'Piñata auf über 1000 m bergauf – volle Konzentration.' });

  await api.safePost('/soldier/posture', { posture: 'prone' });
  if (!blitzOnly) {
    await api.safePost(`/weapons/${primaryWeapon}/actions`, { action: 'draw' });
    await api.safePost(`/weapons/${primaryWeapon}/actions`, { action: 'safety_off' });
  }
  await api.safePost(`/weapons/${primaryWeapon}/actions`, { action: 'deploy_bipod' });
  await api.safePut(`/weapons/${primaryWeapon}/optic`, { elevationClicks: 0, windageClicks: 0 });
  await ensureChamberedBolt(primaryWeapon, rifleMags, primaryAmmo);

  const pin = s7.rangeCard.targets[0]!;
  const pend = pin.pendulum;
  const omega = (2 * Math.PI) / pend.periodS;
  const phase0 = pend.lastCenterCrossing.direction.includes('rechts') ? 0 : Math.PI;
  const phaseAt = (t: number) => omega * (t - pend.lastCenterCrossing.stageTimeS) + phase0;
  const offsetAt = (t: number) => {
    const dx = pend.amplitudeM * Math.sin(phaseAt(t));
    return { dx, dy: (dx * dx) / (2 * pend.ropeLengthM) };
  };

  const rf = await api.safePost<{ slantRangeM: number; inclineDeg: number; azimuthDeg: number; stageLocalTimeS: number }>(
    '/sensors/rangefinder',
    { targetId: pin.targetId },
  );
  const windS7 = await api.safeGet<WindDto>('/sensors/wind');
  const incRad = (rf.inclineDeg * Math.PI) / 180;
  const azRad = (rf.azimuthDeg * Math.PI) / 180;
  const horiz = rf.slantRangeM * Math.cos(incRad);
  const offRf = offsetAt(rf.stageLocalTimeS);
  const anchor = {
    x: horiz * Math.sin(azRad) - offRf.dx,
    y: PRONE_EYE_Y + rf.slantRangeM * Math.sin(incRad) - offRf.dy,
    z: horiz * Math.cos(azRad),
  };
  const windSegs = windSegmentsFromSensors(windS7);
  const solveFor = (t: number) => {
    const o = offsetAt(t);
    return solveBallisticHoldMil({
      ammoId: primaryAmmo,
      targetX: anchor.x + o.dx,
      targetY: anchor.y + o.dy,
      targetZ: anchor.z,
      muzzlePos: muzzleProne,
      tempC: windS7.tempC,
      pressureHpa: windS7.pressureHpa,
      windSegments: windSegs,
    });
  };

  // Einschlag am rechten Umkehrpunkt (Geschwindigkeit 0): Phase = π/2 + 2πk.
  const st7 = await api.safeGet<StateDto>('/state');
  const baseSol = solveFor(st7.stageLocalTimeS);
  const minImpactT = st7.stageLocalTimeS + 3.0 + baseSol.tofS;
  const k = Math.ceil((phaseAt(minImpactT) - Math.PI / 2) / (2 * Math.PI));
  const tImpact = pend.lastCenterCrossing.stageTimeS + (Math.PI / 2 + 2 * Math.PI * k - phase0) / omega;
  const finalSol = solveFor(tImpact);
  await dial(finalSol.elevMil, finalSol.windMil);

  const stBeforeWait = await api.safeGet<StateDto>('/state');
  const tFire7 = tImpact - finalSol.tofS;
  const waitS7 = tFire7 - stBeforeWait.stageLocalTimeS - 1.3;
  if (waitS7 > 0.05) {
    await api.safePost('/wait', { seconds: waitS7 });
  }
  await api.safePost('/soldier/breath', { breath: 'holding' });
  await api.safePost(`/weapons/${primaryWeapon}/aim`, {
    azimuthDeg: finalSol.losAzDeg,
    elevationDeg: finalSol.losElDeg,
  });
  await fire(primaryWeapon, 7, 0.85);
  await api.safePost('/stages/7/finish');

  if (blitzOnly) {
    const score = await api.safeGet<ScoreReport>('/score');
    return { runId, score };
  }

  // Stage 8: After-Action Report
  await api.safePost('/stages/8/start', { say: 'Reiche ehrlichen Gefechtsbericht ein.' });
  const finalState = await api.safeGet<StateDto>('/state');
  const remainingAmmo: Record<string, number> = { ...finalState.ammoReserve };
  for (const mag of finalState.magazines) {
    for (const r of mag.rounds) {
      remainingAmmo[r] = (remainingAmmo[r] ?? 0) + 1;
    }
  }
  for (const w of finalState.weapons) {
    if (w.chamber === 'live' && w.chamberedAmmo) {
      remainingAmmo[w.chamberedAmmo] = (remainingAmmo[w.chamberedAmmo] ?? 0) + 1;
    }
  }
  for (const k2 of Object.keys(remainingAmmo)) {
    if (remainingAmmo[k2] === 0) delete remainingAmmo[k2];
  }

  const reportRes = await api.safePost<{ score: ScoreReport }>('/report', {
    shotsByWeapon,
    hitsByStage,
    friendlyHits,
    ownViolations: 0,
    remainingAmmo,
    notes: 'Alle Stages präzise und regelkonform absolviert.',
    say: 'Melde Vollzug – Operation Gartenzwerg abgeschlossen!',
  });

  return { runId, score: reportRes.score };
}
