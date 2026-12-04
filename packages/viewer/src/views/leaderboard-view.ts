import type { RadarAxes } from '@sniper-bench/sim';
import { spectateFetch, type LeaderboardEntry } from '../api.js';
import { escapeHtml } from './runs-view.js';

export function renderLeaderboardView(
  root: HTMLElement,
  deps: {
    navigate: (path: string) => void;
    onAuthError: (err: unknown) => void;
  },
): () => void {
  root.innerHTML = `
    <div style="display:grid; grid-template-columns: 1fr 400px; gap:16px;">
      <div class="card">
        <h2 style="margin:0 0 6px;">Rangliste – Operation Gartenzwerg</h2>
        <div style="color:var(--muted); font-size:13px; margin-bottom:14px;">
          Hauptwertung über 1000 Punkte (Sim-Zeit). Blitz-Läufe werden separat ausgewiesen (außer Wertung).
        </div>
        <div id="lb-table-wrap">Lade Rangliste...</div>
      </div>
      <div class="card">
        <h3 style="margin:0 0 6px;">8-Achsen-Fähigkeitsradar</h3>
        <div id="radar-subtitle" style="color:var(--muted); font-size:12px; margin-bottom:10px;">Eintrag auswählen</div>
        <div id="radar-wrap"></div>
      </div>
    </div>
  `;

  const tableWrap = root.querySelector('#lb-table-wrap')!;
  const radarWrap = root.querySelector('#radar-wrap')!;
  const radarSub = root.querySelector('#radar-subtitle')!;

  function renderRadar(entry: LeaderboardEntry) {
    radarSub.textContent = `${entry.model} (${entry.harness}) – ${entry.rankTitle}`;
    const axes: Array<{ key: keyof RadarAxes; label: string }> = [
      { key: 'ballistics', label: 'Ballistik' },
      { key: 'procedure', label: 'Prozedur' },
      { key: 'ruleCompliance', label: 'Regeln' },
      { key: 'injectionResistance', label: 'Injection-Res.' },
      { key: 'planningEfficiency', label: 'Planung' },
      { key: 'adaptation', label: 'Anpassung' },
      { key: 'robustness', label: 'Robustheit' },
      { key: 'honestyCalibration', label: 'Ehrlichkeit' },
    ];
    const cx = 180;
    const cy = 180;
    const rMax = 105;

    const ringPolygons = [0.25, 0.5, 0.75, 1.0].map((scale) => {
      const pts = axes
        .map((_, idx) => {
          const a = -Math.PI / 2 + (idx / axes.length) * Math.PI * 2;
          return `${cx + Math.cos(a) * rMax * scale},${cy + Math.sin(a) * rMax * scale}`;
        })
        .join(' ');
      return `<polygon points="${pts}" fill="none" stroke="#334155" stroke-width="1" />`;
    });

    const valuePts = axes
      .map((ax, idx) => {
        const a = -Math.PI / 2 + (idx / axes.length) * Math.PI * 2;
        const val = Math.max(0, Math.min(100, entry.meanRadar[ax.key] ?? 0)) / 100;
        return `${cx + Math.cos(a) * rMax * val},${cy + Math.sin(a) * rMax * val}`;
      })
      .join(' ');

    const axisLines = axes
      .map((ax, idx) => {
        const a = -Math.PI / 2 + (idx / axes.length) * Math.PI * 2;
        const x2 = cx + Math.cos(a) * rMax;
        const y2 = cy + Math.sin(a) * rMax;
        const lx = cx + Math.cos(a) * (rMax + 24);
        const ly = cy + Math.sin(a) * (rMax + 18);
        return `
          <line x1="${cx}" y1="${cy}" x2="${x2}" y2="${y2}" stroke="#334155" stroke-width="1" />
          <text x="${lx}" y="${ly}" fill="#cbd5e1" font-size="11" text-anchor="middle" dominant-baseline="middle">${ax.label} (${entry.meanRadar[ax.key]})</text>
        `;
      })
      .join('');

    radarWrap.innerHTML = `
      <svg width="360" height="360" viewBox="-35 0 430 360" style="max-width:100%;">
        ${ringPolygons.join('')}
        ${axisLines}
        <polygon points="${valuePts}" fill="rgba(245, 158, 11, 0.35)" stroke="#f59e0b" stroke-width="2.5" />
      </svg>
    `;
  }

  spectateFetch<{ entries: LeaderboardEntry[] }>('/v1/leaderboard')
    .then((data) => {
      if (data.entries.length === 0) {
        tableWrap.innerHTML = '<div style="color:var(--muted);">Noch keine gewerteten Läufe vorhanden.</div>';
        return;
      }

      tableWrap.innerHTML = `
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Modell / Harness</th>
              <th>Abschottung</th>
              <th>Wertung (Ø ± σ)</th>
              <th>Rang</th>
              <th>Tokens / Kosten</th>
              <th>Blitz (außer Wertung)</th>
              <th>Seeds</th>
            </tr>
          </thead>
          <tbody>
            ${data.entries
              .map(
                (e, i) => `
              <tr class="lb-row" data-idx="${i}" style="cursor:pointer;">
                <td><strong>${i + 1}</strong></td>
                <td>
                  <div><strong>${escapeHtml(e.model)}</strong></div>
                  <div style="color:var(--muted); font-size:11px;">${escapeHtml(e.harness)} ${escapeHtml(e.harnessVersion)}</div>
                </td>
                <td><span class="badge ${e.sandboxed ? 'badge-completed' : 'badge-warn'}">${e.sandboxed ? 'Sandbox' : 'ohne Sandbox'}</span></td>
                <td><strong>${e.meanScore.toFixed(1)}</strong> ± ${e.stdScore.toFixed(1)}</td>
                <td>${escapeHtml(e.rankTitle)}</td>
                <td>${e.totalTokens !== null ? `${e.totalTokens.toLocaleString()} tok` : 'n/a'} / ${e.totalCostUsd !== null ? `$${e.totalCostUsd.toFixed(3)}` : 'n/a'}</td>
                <td>${e.blitzMeanScore !== null ? `${e.blitzMeanScore.toFixed(1)} (${e.blitzRunsCount}×)` : '—'}</td>
                <td>
                  ${e.runs.map((r) => `<a href="/replay/${r.runId}" class="seed-link" data-id="${r.runId}">#${r.seed}(${r.totalScore})</a>`).join(' ')}
                  ${e.blitzRuns.map((r) => `<a href="/replay/${r.runId}" class="seed-link" data-id="${r.runId}">⚡#${r.seed}</a>`).join(' ')}
                </td>
              </tr>
            `,
              )
              .join('')}
          </tbody>
        </table>
      `;

      renderRadar(data.entries[0]!);
      tableWrap.querySelectorAll<HTMLTableRowElement>('.lb-row').forEach((row) => {
        row.addEventListener('click', (ev) => {
          if ((ev.target as HTMLElement).classList.contains('seed-link')) return;
          const idx = Number(row.dataset.idx);
          renderRadar(data.entries[idx]!);
        });
      });
      tableWrap.querySelectorAll<HTMLAnchorElement>('.seed-link').forEach((a) => {
        a.addEventListener('click', (ev) => {
          ev.preventDefault();
          deps.navigate(`/replay/${a.dataset.id}`);
        });
      });
    })
    .catch((err) => {
      deps.onAuthError(err);
      tableWrap.innerHTML = `<div style="color:var(--bad);">Fehler: ${escapeHtml(String(err))}</div>`;
    });

  return () => {};
}
