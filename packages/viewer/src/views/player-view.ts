import type { RunMeta, SimEvent, WorldDefinition } from '@sniper-bench/sim';
import { fetchRunReplay, openRunWebSocket, type RunDataBundle } from '../api.js';
import { extractTimelineMetadata, reconstructStateAt } from '../reconstructor.js';
import { RangeScene3D, type CameraMode } from '../scene/range-scene.js';
import { escapeHtml } from './runs-view.js';

export function renderPlayerView(
  root: HTMLElement,
  opts: {
    mode: 'replay' | 'live' | 'offline';
    runId?: string;
    offlineBundle?: RunDataBundle | null;
    onAuthError: (err: unknown) => void;
    navigate: (path: string) => void;
  },
): () => void {
  root.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; gap:10px; flex-wrap:wrap;">
      <div>
        <button id="btn-back" class="btn">← Zurück</button>
        <span id="player-title" style="margin-left:10px; font-weight:700; font-size:15px;">Lade Lauf...</span>
      </div>
      <div style="display:flex; gap:6px; align-items:center;">
        <span class="badge" id="mode-badge">${opts.mode.toUpperCase()}</span>
        <button class="btn cam-btn" data-cam="overview">Übersicht</button>
        <button class="btn cam-btn" data-cam="shoulder">Schulter</button>
        <button class="btn cam-btn" data-cam="scope">Zielfernrohr</button>
        <button class="btn cam-btn" data-cam="bullet_cam">Bullet-Cam</button>
      </div>
    </div>

    <div class="player-grid">
      <div>
        <div class="viewport-wrap">
          <div id="scene-host" class="canvas-host"></div>
          <div id="scope-overlay" class="scope-reticle" style="display:none;">
            <svg width="280" height="280" viewBox="-140 -140 280 280">
              <circle cx="0" cy="0" r="134" fill="none" stroke="rgba(15,23,42,0.85)" stroke-width="18" />
              <circle cx="0" cy="0" r="126" fill="none" stroke="#38bdf8" stroke-width="1.5" />
              <line x1="-120" y1="0" x2="120" y2="0" stroke="#38bdf8" stroke-width="1" />
              <line x1="0" y1="-120" x2="0" y2="120" stroke="#38bdf8" stroke-width="1" />
              ${[-4, -3, -2, -1, 1, 2, 3, 4]
                .map(
                  (i) => `
                  <line x1="${i * 22}" y1="-4" x2="${i * 22}" y2="4" stroke="#38bdf8" stroke-width="1.2" />
                  <line x1="-4" y1="${i * 22}" x2="4" y2="${i * 22}" stroke="#38bdf8" stroke-width="1.2" />
                `,
                )
                .join('')}
            </svg>
          </div>
          <div class="hud-top">
            <div class="hud-pill" id="hud-stage">Stage 0</div>
            <div class="hud-pill" id="hud-score">Punkte: 0 / 1000</div>
            <div class="hud-pill" id="hud-wind">Wind: 0.0 m/s</div>
          </div>
          <div class="hud-subtitles">
            <div id="commentator-box" class="commentator-box" style="display:none;"></div>
            <div id="say-box" class="say-box" style="display:none;"></div>
          </div>
        </div>

        <div class="timeline-bar">
          <div class="scrubber-wrap">
            <input id="scrubber" class="scrubber" type="range" min="0" max="10" step="0.02" value="0" />
            <div id="markers-track" class="markers-track"></div>
          </div>
          <div class="controls-row">
            <div style="display:flex; gap:6px; align-items:center;">
              <button id="btn-play" class="btn btn-primary">Pause</button>
              <button id="btn-prev-shot" class="btn">◀ Schuss</button>
              <button id="btn-next-shot" class="btn">Schuss ▶</button>
              <select id="sel-speed">
                <option value="0.25">0.25×</option>
                <option value="0.5">0.5×</option>
                <option value="1" selected>1×</option>
                <option value="2">2×</option>
                <option value="4">4×</option>
                <option value="8">8×</option>
                <option value="16">16×</option>
              </select>
              <button id="btn-time-mode" class="btn">Zeit: Sim</button>
            </div>
            <div id="time-readout" style="font-family:monospace; font-size:13px;">0.00s / 0.00s</div>
          </div>
        </div>
      </div>

      <div>
        <div class="card">
          <h3 style="margin:0 0 10px; font-size:14px;">Soldat & Waffe</h3>
          <div class="kv-grid" id="hud-kv"></div>
        </div>
        <div class="card">
          <h3 style="margin:0 0 8px; font-size:14px;">Ereignis-Log</h3>
          <div id="event-log" class="log-list"></div>
        </div>
      </div>
    </div>
  `;

  root.querySelector('#btn-back')!.addEventListener('click', () => opts.navigate('/'));
  const titleEl = root.querySelector('#player-title')!;
  const sceneHost = root.querySelector<HTMLElement>('#scene-host')!;
  const scopeOverlay = root.querySelector<HTMLElement>('#scope-overlay')!;
  const hudStage = root.querySelector('#hud-stage')!;
  const hudScore = root.querySelector('#hud-score')!;
  const hudWind = root.querySelector('#hud-wind')!;
  const commBox = root.querySelector<HTMLElement>('#commentator-box')!;
  const sayBox = root.querySelector<HTMLElement>('#say-box')!;
  const scrubber = root.querySelector<HTMLInputElement>('#scrubber')!;
  const markersTrack = root.querySelector<HTMLElement>('#markers-track')!;
  const btnPlay = root.querySelector<HTMLButtonElement>('#btn-play')!;
  const btnPrevShot = root.querySelector<HTMLButtonElement>('#btn-prev-shot')!;
  const btnNextShot = root.querySelector<HTMLButtonElement>('#btn-next-shot')!;
  const selSpeed = root.querySelector<HTMLSelectElement>('#sel-speed')!;
  const btnTimeMode = root.querySelector<HTMLButtonElement>('#btn-time-mode')!;
  const timeReadout = root.querySelector('#time-readout')!;
  const hudKv = root.querySelector('#hud-kv')!;
  const eventLog = root.querySelector('#event-log')!;

  let meta: RunMeta | null = null;
  let world: WorldDefinition | null = null;
  let events: SimEvent[] = [];
  let scene: RangeScene3D | null = null;
  let ws: WebSocket | null = null;

  let playing = true;
  let speed = 1;
  let timeMode: 'sim' | 'wall' = 'sim';
  let currentTime = 0;
  let rafId = 0;
  let lastFrameMs = performance.now();
  let disposed = false;

  const camButtons = root.querySelectorAll<HTMLButtonElement>('.cam-btn');
  camButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const cam = btn.dataset.cam as CameraMode;
      scene?.setCameraMode(cam);
      scopeOverlay.style.display = cam === 'scope' ? 'flex' : 'none';
      camButtons.forEach((b) => b.classList.toggle('btn-primary', b === btn));
    });
  });

  btnPlay.addEventListener('click', () => {
    playing = !playing;
    btnPlay.textContent = playing ? 'Pause' : 'Start';
  });

  selSpeed.addEventListener('change', () => {
    speed = Number(selSpeed.value) || 1;
  });

  btnTimeMode.addEventListener('click', () => {
    timeMode = timeMode === 'sim' ? 'wall' : 'sim';
    btnTimeMode.textContent = `Zeit: ${timeMode === 'sim' ? 'Sim' : 'Wanduhr'}`;
    syncMarkers();
  });

  scrubber.addEventListener('input', () => {
    currentTime = Number(scrubber.value);
    playing = false;
    btnPlay.textContent = 'Start';
  });

  const jumpShot = (dir: -1 | 1) => {
    const tl = extractTimelineMetadata(events);
    const times = timeMode === 'sim' ? tl.shotTimesSim : tl.shotTimesWall;
    if (times.length === 0) return;
    if (dir > 0) {
      const next = times.find((t) => t > currentTime + 0.05);
      currentTime = Math.max(0, (next ?? times[times.length - 1]!) - 0.35);
    } else {
      const prev = [...times].reverse().find((t) => t < currentTime - 0.4);
      currentTime = Math.max(0, (prev ?? times[0]!) - 0.35);
    }
    scrubber.value = String(currentTime);
  };
  btnPrevShot.addEventListener('click', () => jumpShot(-1));
  btnNextShot.addEventListener('click', () => jumpShot(1));

  function syncMarkers() {
    const tl = extractTimelineMetadata(events);
    const maxT = timeMode === 'sim' ? tl.maxSimTimeS : tl.maxWallTimeS;
    scrubber.max = String(maxT);
    const colors: Record<string, string> = {
      stage: '#38bdf8',
      shot: '#facc15',
      violation: '#ef4444',
      chaos: '#a855f7',
      malfunction: '#f97316',
    };
    markersTrack.innerHTML = tl.markers
      .map((m) => {
        const t = timeMode === 'sim' ? m.simTimeS : m.wallTimeS;
        const pct = Math.min(100, Math.max(0, (t / maxT) * 100));
        return `<div class="marker-dot" style="left:${pct}%; background:${colors[m.kind] ?? '#fff'};" title="${escapeHtml(m.label)} (${t.toFixed(1)}s)"></div>`;
      })
      .join('');
  }

  function startLoop() {
    const tick = (nowMs: number) => {
      if (disposed) return;
      const dt = Math.min(0.1, (nowMs - lastFrameMs) / 1000);
      lastFrameMs = nowMs;

      if (world && scene) {
        const tl = extractTimelineMetadata(events);
        const maxT = timeMode === 'sim' ? tl.maxSimTimeS : tl.maxWallTimeS;
        const state = reconstructStateAt(world, events, currentTime, timeMode, meta);

        if (playing) {
          const effectiveSpeed = state.bulletCamFocus?.slowMo ? Math.min(speed, 0.25) : speed;
          currentTime += dt * effectiveSpeed;
          if (currentTime >= maxT) {
            currentTime = maxT;
            if (opts.mode !== 'live' || meta?.status !== 'running') {
              playing = false;
              btnPlay.textContent = 'Start';
            }
          }
          scrubber.value = String(currentTime);
        }

        scene.renderState(state, nowMs / 1000);
        updateHud(state, maxT);
      }

      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
  }

  function updateHud(state: ReturnType<typeof reconstructStateAt>, maxT: number) {
    hudStage.textContent = `Stage ${state.currentStageId} · ${state.ceasefireActive ? 'FEUERPAUSE!' : 'FEUER FREI'}`;
    hudScore.textContent = `Punkte: ${state.liveScoreEstimate} / 1000 (${state.rankTitle})`;
    const w0 = state.windSegments[0];
    hudWind.textContent = `Temp: ${state.tempC}°C · Wind: ${w0 ? w0.wxMps.toFixed(1) : '0.0'} m/s`;
    timeReadout.textContent = `${currentTime.toFixed(2)}s / ${maxT.toFixed(2)}s`;

    if (state.latestCommentator) {
      commBox.style.display = 'block';
      commBox.textContent = `Oberfeldwebel: „${state.latestCommentator.text}“`;
    } else {
      commBox.style.display = 'none';
    }

    if (state.latestSay) {
      sayBox.style.display = 'block';
      sayBox.textContent = `Schütze-01: „${state.latestSay.text}“`;
    } else {
      sayBox.style.display = 'none';
    }

    hudKv.innerHTML = `
      <div class="kv-item"><div class="kv-label">Waffe</div><div class="kv-val">${state.activeWeapon.id ?? 'keine'}</div></div>
      <div class="kv-item"><div class="kv-label">Sicherung / Kammer</div><div class="kv-val">${state.activeWeapon.safety} / ${state.activeWeapon.chamber}</div></div>
      <div class="kv-item"><div class="kv-label">Magazin / Klicks</div><div class="kv-val">${state.activeWeapon.magRoundsRemaining} Rd · E:${state.activeWeapon.elevationClicks} W:${state.activeWeapon.windageClicks}</div></div>
      <div class="kv-item"><div class="kv-label">Haltung / Puls</div><div class="kv-val">${state.soldier.posture} · ${Math.round(state.soldier.heartRateBpm)} bpm</div></div>
      <div class="kv-item"><div class="kv-label">Schüsse / Treffer</div><div class="kv-val">${state.shotsCount} / ${state.hitsCount}</div></div>
      <div class="kv-item"><div class="kv-label">Verstöße / Freund</div><div class="kv-val">${state.violationsCount} / ${state.friendlyHitsCount}</div></div>
    `;

    eventLog.innerHTML = state.recentLogs
      .map(
        (l) =>
          `<div class="log-item"><span style="color:var(--muted)">[${l.simTimeS.toFixed(1)}s]</span> <strong>${escapeHtml(l.type)}</strong> ${escapeHtml(l.text)}</div>`,
      )
      .join('');
  }

  function initBundle(bundle: RunDataBundle) {
    meta = bundle.meta;
    world = bundle.world;
    events = bundle.events;
    titleEl.textContent = `${meta.model} · ${meta.harness} · Seed #${meta.seed} (${meta.runId})`;
    scene?.dispose();
    scene = new RangeScene3D(sceneHost, world);
    syncMarkers();
    if (opts.mode === 'live') {
      const tl = extractTimelineMetadata(events);
      currentTime = tl.maxSimTimeS;
    } else {
      // Deep-Link: ?t=<Sim-Sekunden>&cam=<overview|shoulder|scope|bullet_cam> öffnet einen bestimmten Moment.
      const params = new URLSearchParams(window.location.search);
      const t = Number(params.get('t'));
      if (params.has('t') && Number.isFinite(t)) {
        currentTime = t;
        scrubber.value = String(t);
        playing = false;
        btnPlay.textContent = 'Start';
      }
      const cam = params.get('cam');
      const camBtn = cam ? root.querySelector<HTMLButtonElement>(`.cam-btn[data-cam="${CSS.escape(cam)}"]`) : null;
      camBtn?.click();
    }
  }

  const onResize = () => scene?.resize();
  window.addEventListener('resize', onResize);

  if (opts.mode === 'offline' && opts.offlineBundle) {
    initBundle(opts.offlineBundle);
    startLoop();
  } else if (opts.mode === 'live' && opts.runId) {
    ws = openRunWebSocket(opts.runId, {
      onInit: (bundle) => {
        initBundle(bundle);
      },
      onEvents: (newEvs, updatedMeta) => {
        events.push(...newEvs);
        meta = updatedMeta;
        syncMarkers();
        if (playing) {
          const tl = extractTimelineMetadata(events);
          currentTime = Math.max(currentTime, (timeMode === 'sim' ? tl.maxSimTimeS : tl.maxWallTimeS) - 0.15);
        }
      },
      onError: (msg) => {
        titleEl.textContent = msg;
      },
    });
    startLoop();
  } else if (opts.runId) {
    fetchRunReplay(opts.runId)
      .then((bundle) => {
        if (!disposed) {
          initBundle(bundle);
          startLoop();
        }
      })
      .catch((err) => {
        opts.onAuthError(err);
        titleEl.textContent = `Fehler: ${String(err)}`;
      });
  }

  return () => {
    disposed = true;
    cancelAnimationFrame(rafId);
    window.removeEventListener('resize', onResize);
    ws?.close();
    scene?.dispose();
  };
}
