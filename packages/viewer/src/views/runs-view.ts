import type { RunMeta } from '@sniper-bench/sim';
import { loadRunFolderFromFiles, spectateFetch, type RunDataBundle } from '../api.js';

export function renderRunsView(
  root: HTMLElement,
  deps: {
    navigate: (path: string) => void;
    onOfflineLoaded: (bundle: RunDataBundle) => void;
    onAuthError: (err: unknown) => void;
  },
): () => void {
  root.innerHTML = `
    <div class="card">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
        <div>
          <h2 style="margin:0 0 4px;">Aufgezeichnete Läufe & Live-Streams</h2>
          <div style="color:var(--muted); font-size:13px;">Jeder Lauf (fertig, abgebrochen, DQ oder Blitz) wird als selbsttragender Replay-Ordner gespeichert.</div>
        </div>
        <label class="btn btn-primary" style="display:inline-flex; align-items:center; gap:6px;">
          Ordner ohne Server öffnen (runs/&lt;id&gt;/)
          <input id="offline-folder-input" type="file" webkitdirectory directory multiple style="display:none;" />
        </label>
      </div>
      <div class="filters" style="margin-top:14px;">
        <input id="f-model" placeholder="Modell filtern..." />
        <input id="f-harness" placeholder="Harness filtern..." />
        <input id="f-seed" placeholder="Seed..." style="width:90px;" />
        <select id="f-mode">
          <option value="">Alle Modi</option>
          <option value="sim">Sim (Wertung)</option>
          <option value="realtime">Blitz (Realtime)</option>
        </select>
        <button id="f-refresh" class="btn">Aktualisieren</button>
        <button id="btn-compare-selected" class="btn" disabled>2 Läufe vergleichen</button>
      </div>
      <div id="runs-table-wrap">Lade Läufe...</div>
    </div>
  `;

  const folderInput = root.querySelector<HTMLInputElement>('#offline-folder-input')!;
  const fModel = root.querySelector<HTMLInputElement>('#f-model')!;
  const fHarness = root.querySelector<HTMLInputElement>('#f-harness')!;
  const fSeed = root.querySelector<HTMLInputElement>('#f-seed')!;
  const fMode = root.querySelector<HTMLSelectElement>('#f-mode')!;
  const refreshBtn = root.querySelector<HTMLButtonElement>('#f-refresh')!;
  const compareBtn = root.querySelector<HTMLButtonElement>('#btn-compare-selected')!;
  const tableWrap = root.querySelector<HTMLDivElement>('#runs-table-wrap')!;

  const selected = new Set<string>();
  let allRuns: RunMeta[] = [];

  folderInput.addEventListener('change', async () => {
    if (!folderInput.files || folderInput.files.length === 0) return;
    try {
      const bundle = await loadRunFolderFromFiles(folderInput.files);
      deps.onOfflineLoaded(bundle);
      deps.navigate('/offline');
    } catch (e) {
      alert(String(e));
    }
  });

  const renderTable = () => {
    const mQ = fModel.value.trim().toLowerCase();
    const hQ = fHarness.value.trim().toLowerCase();
    const sQ = fSeed.value.trim();
    const modeQ = fMode.value;

    const filtered = allRuns.filter((r) => {
      if (mQ && !r.model.toLowerCase().includes(mQ)) return false;
      if (hQ && !r.harness.toLowerCase().includes(hQ)) return false;
      if (sQ && String(r.seed) !== sQ) return false;
      if (modeQ && r.mode !== modeQ) return false;
      return true;
    });

    if (filtered.length === 0) {
      tableWrap.innerHTML = '<div style="color:var(--muted); padding:16px 0;">Keine passenden Läufe gefunden.</div>';
      return;
    }

    tableWrap.innerHTML = `
      <table>
        <thead>
          <tr>
            <th>Vergleich</th>
            <th>Run ID</th>
            <th>Modell</th>
            <th>Harness</th>
            <th>Seed</th>
            <th>Modus</th>
            <th>Status</th>
            <th>Punkte</th>
            <th>Sim-Zeit</th>
            <th>Aktionen</th>
          </tr>
        </thead>
        <tbody>
          ${filtered
            .map((r) => {
              const badgeCls =
                r.status === 'running'
                  ? 'badge-running'
                  : r.status === 'completed'
                    ? 'badge-completed'
                    : r.status === 'dq'
                      ? 'badge-bad'
                      : 'badge-warn';
              const checked = selected.has(r.runId) ? 'checked' : '';
              return `
                <tr>
                  <td><input type="checkbox" class="cmp-chk" data-id="${r.runId}" ${checked} /></td>
                  <td><code>${r.runId}</code></td>
                  <td><strong>${escapeHtml(r.model)}</strong></td>
                  <td>${escapeHtml(r.harness)} <span style="color:var(--muted)">(${escapeHtml(r.harnessVersion)})</span></td>
                  <td>#${r.seed}</td>
                  <td>${r.mode}${r.blitzOnly ? ' (Blitz)' : ''}</td>
                  <td><span class="badge ${badgeCls}">${r.status}</span></td>
                  <td><strong>${r.score ? r.score.totalScore : 0}</strong> / 1000</td>
                  <td>${r.simTimeS.toFixed(1)}s</td>
                  <td style="display:flex; gap:6px;">
                    <button class="btn open-replay" data-id="${r.runId}">Replay</button>
                    ${r.status === 'running' ? `<button class="btn btn-primary open-live" data-id="${r.runId}">Live</button>` : ''}
                  </td>
                </tr>
              `;
            })
            .join('')}
        </tbody>
      </table>
    `;

    tableWrap.querySelectorAll<HTMLInputElement>('.cmp-chk').forEach((chk) => {
      chk.addEventListener('change', () => {
        const id = chk.dataset.id!;
        if (chk.checked) {
          if (selected.size >= 2) {
            const first = selected.values().next().value;
            if (first) selected.delete(first);
          }
          selected.add(id);
        } else {
          selected.delete(id);
        }
        compareBtn.disabled = selected.size !== 2;
        renderTable();
      });
    });

    tableWrap.querySelectorAll<HTMLButtonElement>('.open-replay').forEach((btn) => {
      btn.addEventListener('click', () => deps.navigate(`/replay/${btn.dataset.id}`));
    });
    tableWrap.querySelectorAll<HTMLButtonElement>('.open-live').forEach((btn) => {
      btn.addEventListener('click', () => deps.navigate(`/live/${btn.dataset.id}`));
    });
  };

  compareBtn.addEventListener('click', () => {
    const ids = [...selected];
    if (ids.length === 2) {
      deps.navigate(`/compare?a=${encodeURIComponent(ids[0]!)}&b=${encodeURIComponent(ids[1]!)}`);
    }
  });

  const loadRuns = async () => {
    try {
      const data = await spectateFetch<{ runs: RunMeta[] }>('/v1/spectate/runs');
      allRuns = data.runs;
      renderTable();
    } catch (err) {
      deps.onAuthError(err);
      tableWrap.innerHTML = `<div style="color:var(--bad);">Fehler beim Laden: ${escapeHtml(String(err))}</div>`;
    }
  };

  [fModel, fHarness, fSeed].forEach((el) => el.addEventListener('input', renderTable));
  fMode.addEventListener('change', renderTable);
  refreshBtn.addEventListener('click', loadRuns);

  void loadRuns();
  return () => {};
}

export function escapeHtml(s: string): string {
  return s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}
