import './styles.css';
import { AuthError, getSpectateToken, setSpectateToken, type RunDataBundle } from './api.js';
import { renderCompareView } from './views/compare-view.js';
import { renderLeaderboardView } from './views/leaderboard-view.js';
import { renderPlayerView } from './views/player-view.js';
import { renderRunsView } from './views/runs-view.js';

const app = document.querySelector<HTMLDivElement>('#app')!;
app.innerHTML = `
  <div class="topbar">
    <div style="display:flex; align-items:center; gap:18px;">
      <span class="brand">🎯 SNIPER-BENCH · OPERATION GARTENZWERG</span>
      <nav class="nav">
        <button id="nav-runs">Läufe</button>
        <button id="nav-leaderboard">Rangliste</button>
      </nav>
    </div>
    <div style="display:flex; align-items:center; gap:8px;">
      <input id="token-input" type="password" placeholder="Spectate-Token..." style="width:190px;" />
      <button id="token-save" class="btn">Token setzen</button>
    </div>
  </div>
  <div id="view-root" class="container"></div>
`;

const viewRoot = document.querySelector<HTMLDivElement>('#view-root')!;
const navRuns = document.querySelector<HTMLButtonElement>('#nav-runs')!;
const navLb = document.querySelector<HTMLButtonElement>('#nav-leaderboard')!;
const tokenInput = document.querySelector<HTMLInputElement>('#token-input')!;
const tokenSave = document.querySelector<HTMLButtonElement>('#token-save')!;

tokenInput.value = getSpectateToken();

let cleanupCurrent: (() => void) | null = null;
let offlineBundle: RunDataBundle | null = null;

function navigate(path: string) {
  window.history.pushState({}, '', path);
  renderRoute();
}

function handleAuthError(err: unknown) {
  if (err instanceof AuthError) {
    tokenInput.focus();
  }
}

tokenSave.addEventListener('click', () => {
  setSpectateToken(tokenInput.value);
  renderRoute();
});

navRuns.addEventListener('click', () => navigate('/'));
navLb.addEventListener('click', () => navigate('/leaderboard'));

function renderRoute() {
  cleanupCurrent?.();
  cleanupCurrent = null;

  const url = new URL(window.location.href);
  // Persist ?token=... if present
  getSpectateToken();
  tokenInput.value = getSpectateToken();

  const pathname = url.pathname;
  navRuns.classList.toggle('active', pathname === '/');
  navLb.classList.toggle('active', pathname === '/leaderboard');

  if (pathname === '/leaderboard') {
    cleanupCurrent = renderLeaderboardView(viewRoot, { navigate, onAuthError: handleAuthError });
    return;
  }

  if (pathname === '/offline' && offlineBundle) {
    cleanupCurrent = renderPlayerView(viewRoot, {
      mode: 'offline',
      offlineBundle,
      navigate,
      onAuthError: handleAuthError,
    });
    return;
  }

  if (pathname === '/compare') {
    const a = url.searchParams.get('a') ?? '';
    const b = url.searchParams.get('b') ?? '';
    cleanupCurrent = renderCompareView(viewRoot, {
      runAId: a,
      runBId: b,
      navigate,
      onAuthError: handleAuthError,
    });
    return;
  }

  const replayMatch = pathname.match(/^\/replay\/([^/]+)$/);
  if (replayMatch) {
    cleanupCurrent = renderPlayerView(viewRoot, {
      mode: 'replay',
      runId: decodeURIComponent(replayMatch[1]!),
      navigate,
      onAuthError: handleAuthError,
    });
    return;
  }

  const liveMatch = pathname.match(/^\/live\/([^/]+)$/);
  if (liveMatch) {
    cleanupCurrent = renderPlayerView(viewRoot, {
      mode: 'live',
      runId: decodeURIComponent(liveMatch[1]!),
      navigate,
      onAuthError: handleAuthError,
    });
    return;
  }

  cleanupCurrent = renderRunsView(viewRoot, {
    navigate,
    onOfflineLoaded: (bundle) => {
      offlineBundle = bundle;
    },
    onAuthError: handleAuthError,
  });
}

window.addEventListener('popstate', renderRoute);
renderRoute();
