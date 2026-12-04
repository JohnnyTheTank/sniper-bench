import type { RadarAxes, RankTitle, RunMeta, SimEvent, WorldDefinition } from '@sniper-bench/sim';
import { parseJsonlEvents } from './reconstructor.js';

const TOKEN_STORAGE_KEY = 'sniper_spectate_token';

export function getSpectateToken(): string {
  const params = new URLSearchParams(window.location.search);
  const fromUrl = params.get('token');
  if (fromUrl) {
    localStorage.setItem(TOKEN_STORAGE_KEY, fromUrl);
    return fromUrl;
  }
  const fromEnv = (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_SPECTATE_TOKEN;
  const stored = localStorage.getItem(TOKEN_STORAGE_KEY);
  return stored || fromEnv || '';
}

export function setSpectateToken(token: string): void {
  localStorage.setItem(TOKEN_STORAGE_KEY, token.trim());
}

export async function spectateFetch<T>(path: string): Promise<T> {
  const token = getSpectateToken();
  const res = await fetch(path, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (res.status === 401 || res.status === 403) {
    throw new AuthError(res.status, 'Zuschauer-Token fehlt oder ist ungültig.');
  }
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} für ${path}`);
  }
  return res.json() as Promise<T>;
}

export class AuthError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export interface RunDataBundle {
  meta: RunMeta;
  world: WorldDefinition;
  events: SimEvent[];
}

export async function fetchRunReplay(runId: string): Promise<RunDataBundle> {
  const [meta, world, eventsText] = await Promise.all([
    spectateFetch<RunMeta>(`/v1/spectate/runs/${runId}/meta`),
    spectateFetch<WorldDefinition>(`/v1/spectate/runs/${runId}/world`),
    (async () => {
      const token = getSpectateToken();
      const res = await fetch(`/v1/spectate/runs/${runId}/events?format=jsonl`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.status === 401 || res.status === 403) {
        throw new AuthError(res.status, 'Zuschauer-Token fehlt oder ungültig.');
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.text();
    })(),
  ]);
  return {
    meta,
    world,
    events: parseJsonlEvents(eventsText),
  };
}

export interface LeaderboardEntry {
  model: string;
  harness: string;
  harnessVersion: string;
  sandboxed: boolean;
  runsCount: number;
  meanScore: number;
  stdScore: number;
  bestScore: number;
  rankTitle: RankTitle;
  meanRadar: RadarAxes;
  totalTokens: number | null;
  totalCostUsd: number | null;
  blitzMeanScore: number | null;
  blitzRunsCount: number;
  runs: Array<{
    runId: string;
    seed: number;
    totalScore: number;
    status: string;
    simTimeS: number;
    wallTimeS: number;
  }>;
  blitzRuns: Array<{
    runId: string;
    seed: number;
    totalScore: number;
    status: string;
    simTimeS: number;
    wallTimeS: number;
  }>;
}

export function openRunWebSocket(
  runId: string,
  handlers: {
    onInit: (bundle: RunDataBundle) => void;
    onEvents: (events: SimEvent[], meta: RunMeta) => void;
    onError: (msg: string) => void;
  },
): WebSocket {
  const token = getSpectateToken();
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const url = `${proto}//${window.location.host}/v1/spectate/runs/${runId}/stream?token=${encodeURIComponent(token)}`;
  const ws = new WebSocket(url);

  ws.onmessage = (ev) => {
    try {
      const data = JSON.parse(String(ev.data)) as
        | { type: 'init'; meta: RunMeta; world: WorldDefinition; events: SimEvent[] }
        | { type: 'events'; events: SimEvent[]; meta: RunMeta };
      if (data.type === 'init') {
        handlers.onInit({ meta: data.meta, world: data.world, events: data.events });
      } else if (data.type === 'events') {
        handlers.onEvents(data.events, data.meta);
      }
    } catch {
      // ignore malformed frame
    }
  };

  ws.onclose = (ev) => {
    if (ev.code === 4403) {
      handlers.onError('Zuschauer-Token ungültig (WS 4403).');
    }
  };
  ws.onerror = () => {
    handlers.onError('WebSocket-Verbindung fehlgeschlagen.');
  };
  return ws;
}

export async function loadRunFolderFromFiles(fileList: FileList): Promise<RunDataBundle> {
  const files = Array.from(fileList);
  const findFile = (name: string) =>
    files.find((f) => f.name === name || f.webkitRelativePath.endsWith(`/${name}`));

  const metaFile = findFile('meta.json');
  const worldFile = findFile('world.json');
  const eventsFile = findFile('events.jsonl');

  if (!metaFile || !worldFile || !eventsFile) {
    throw new Error('Ordner muss meta.json, world.json und events.jsonl enthalten.');
  }

  const [metaTxt, worldTxt, eventsTxt] = await Promise.all([
    metaFile.text(),
    worldFile.text(),
    eventsFile.text(),
  ]);

  return {
    meta: JSON.parse(metaTxt) as RunMeta,
    world: JSON.parse(worldTxt) as WorldDefinition,
    events: parseJsonlEvents(eventsTxt),
  };
}
