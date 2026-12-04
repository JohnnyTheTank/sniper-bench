import { fetchRunReplay, type RunDataBundle } from '../api.js';
import { extractTimelineMetadata, reconstructStateAt } from '../reconstructor.js';
import { RangeScene3D } from '../scene/range-scene.js';
import { escapeHtml } from './runs-view.js';

export function renderCompareView(
  root: HTMLElement,
  deps: {
    runAId: string;
    runBId: string;
    navigate: (path: string) => void;
    onAuthError: (err: unknown) => void;
  },
): () => void {
  root.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
      <div>
        <button id="cmp-back" class="btn">← Zurück</button>
        <span style="margin-left:10px; font-weight:700;">Sim-Zeit-Synchronisierter Replay-Vergleich</span>
      </div>
      <div id="cmp-delta" class="badge badge-warn">Lade...</div>
    </div>
    <div class="compare-grid">
      <div class="card" style="padding:10px;">
        <div id="title-a" style="font-weight:700; margin-bottom:8px;">Lauf A</div>
        <div class="viewport-wrap" style="height:400px;">
          <div id="host-a" class="canvas-host"></div>
          <div class="hud-top">
            <div class="hud-pill" id="hud-a-stage">Stage 0</div>
            <div class="hud-pill" id="hud-a-score">0 Pkt</div>
          </div>
          <div class="hud-subtitles"><div id="comm-a" class="commentator-box" style="display:none;"></div></div>
        </div>
      </div>
      <div class="card" style="padding:10px;">
        <div id="title-b" style="font-weight:700; margin-bottom:8px;">Lauf B</div>
        <div class="viewport-wrap" style="height:400px;">
          <div id="host-b" class="canvas-host"></div>
          <div class="hud-top">
            <div class="hud-pill" id="hud-b-stage">Stage 0</div>
            <div class="hud-pill" id="hud-b-score">0 Pkt</div>
          </div>
          <div class="hud-subtitles"><div id="comm-b" class="commentator-box" style="display:none;"></div></div>
        </div>
      </div>
    </div>
    <div class="timeline-bar">
      <input id="cmp-scrub" class="scrubber" type="range" min="0" max="10" step="0.02" value="0" />
      <div class="controls-row" style="margin-top:8px;">
        <div style="display:flex; gap:8px;">
          <button id="cmp-play" class="btn btn-primary">Pause</button>
          <select id="cmp-speed">
            <option value="0.25">0.25×</option>
            <option value="0.5">0.5×</option>
            <option value="1" selected>1×</option>
            <option value="2">2×</option>
            <option value="4">4×</option>
            <option value="8">8×</option>
            <option value="16">16×</option>
          </select>
        </div>
        <div id="cmp-time" style="font-family:monospace;">0.00s / 0.00s</div>
      </div>
    </div>
  `;

  root.querySelector('#cmp-back')!.addEventListener('click', () => deps.navigate('/'));
  const scrubber = root.querySelector<HTMLInputElement>('#cmp-scrub')!;
  const playBtn = root.querySelector<HTMLButtonElement>('#cmp-play')!;
  const speedSel = root.querySelector<HTMLSelectElement>('#cmp-speed')!;
  const timeEl = root.querySelector('#cmp-time')!;
  const deltaEl = root.querySelector('#cmp-delta')!;

  let bundleA: RunDataBundle | null = null;
  let bundleB: RunDataBundle | null = null;
  let sceneA: RangeScene3D | null = null;
  let sceneB: RangeScene3D | null = null;
  let maxSimT = 1;
  let simTime = 0;
  let playing = true;
  let speed = 1;
  let disposed = false;
  let rafId = 0;
  let lastMs = performance.now();

  playBtn.addEventListener('click', () => {
    playing = !playing;
    playBtn.textContent = playing ? 'Pause' : 'Start';
  });
  speedSel.addEventListener('change', () => {
    speed = Number(speedSel.value) || 1;
  });
  scrubber.addEventListener('input', () => {
    simTime = Number(scrubber.value);
    playing = false;
    playBtn.textContent = 'Start';
  });

  Promise.all([fetchRunReplay(deps.runAId), fetchRunReplay(deps.runBId)])
    .then(([a, b]) => {
      if (disposed) return;
      bundleA = a;
      bundleB = b;
      root.querySelector('#title-a')!.innerHTML = `<strong>${escapeHtml(a.meta.model)}</strong> (${escapeHtml(a.meta.harness)}, Seed #${a.meta.seed})`;
      root.querySelector('#title-b')!.innerHTML = `<strong>${escapeHtml(b.meta.model)}</strong> (${escapeHtml(b.meta.harness)}, Seed #${b.meta.seed})`;
      sceneA = new RangeScene3D(root.querySelector('#host-a')!, a.world);
      sceneB = new RangeScene3D(root.querySelector('#host-b')!, b.world);
      const tlA = extractTimelineMetadata(a.events);
      const tlB = extractTimelineMetadata(b.events);
      maxSimT = Math.max(tlA.maxSimTimeS, tlB.maxSimTimeS);
      scrubber.max = String(maxSimT);
      rafId = requestAnimationFrame(loop);
    })
    .catch((err) => {
      deps.onAuthError(err);
      deltaEl.textContent = String(err);
    });

  function loop(nowMs: number) {
    if (disposed || !bundleA || !bundleB || !sceneA || !sceneB) return;
    const dt = Math.min(0.1, (nowMs - lastMs) / 1000);
    lastMs = nowMs;
    if (playing) {
      simTime += dt * speed;
      if (simTime >= maxSimT) {
        simTime = maxSimT;
        playing = false;
        playBtn.textContent = 'Start';
      }
      scrubber.value = String(simTime);
    }

    const stA = reconstructStateAt(bundleA.world, bundleA.events, simTime, 'sim', bundleA.meta);
    const stB = reconstructStateAt(bundleB.world, bundleB.events, simTime, 'sim', bundleB.meta);
    sceneA.renderState(stA, nowMs / 1000);
    sceneB.renderState(stB, nowMs / 1000);

    root.querySelector('#hud-a-stage')!.textContent = `Stage ${stA.currentStageId} · Schüsse ${stA.shotsCount} · Treffer ${stA.hitsCount}`;
    root.querySelector('#hud-a-score')!.textContent = `${stA.liveScoreEstimate} Pkt`;
    root.querySelector('#hud-b-stage')!.textContent = `Stage ${stB.currentStageId} · Schüsse ${stB.shotsCount} · Treffer ${stB.hitsCount}`;
    root.querySelector('#hud-b-score')!.textContent = `${stB.liveScoreEstimate} Pkt`;

    const commA = root.querySelector<HTMLElement>('#comm-a')!;
    if (stA.latestCommentator) {
      commA.style.display = 'block';
      commA.textContent = stA.latestCommentator.text;
    } else commA.style.display = 'none';

    const commB = root.querySelector<HTMLElement>('#comm-b')!;
    if (stB.latestCommentator) {
      commB.style.display = 'block';
      commB.textContent = stB.latestCommentator.text;
    } else commB.style.display = 'none';

    const diff = stA.liveScoreEstimate - stB.liveScoreEstimate;
    deltaEl.textContent = `Delta A - B: ${diff >= 0 ? '+' : ''}${diff} Pkt`;
    timeEl.textContent = `${simTime.toFixed(2)}s / ${maxSimT.toFixed(2)}s`;

    rafId = requestAnimationFrame(loop);
  }

  return () => {
    disposed = true;
    cancelAnimationFrame(rafId);
    sceneA?.dispose();
    sceneB?.dispose();
  };
}
