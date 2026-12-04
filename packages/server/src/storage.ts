import fs from 'node:fs';
import path from 'node:path';
import type { RunMeta, SimEvent, WorldDefinition } from '@sniper-bench/sim';

export class RunStorage {
  readonly runsDir: string;

  constructor(runsDir: string) {
    this.runsDir = path.resolve(runsDir);
    fs.mkdirSync(this.runsDir, { recursive: true });
  }

  getRunDir(runId: string): string {
    return path.join(this.runsDir, runId);
  }

  initRun(meta: RunMeta, world: WorldDefinition): void {
    const dir = this.getRunDir(meta.runId);
    fs.mkdirSync(dir, { recursive: true });
    this.writeMeta(meta);
    fs.writeFileSync(path.join(dir, 'world.json'), JSON.stringify(world, null, 2), 'utf8');
    fs.writeFileSync(path.join(dir, 'events.jsonl'), '', 'utf8');
  }

  writeMeta(meta: RunMeta): void {
    const dir = this.getRunDir(meta.runId);
    fs.mkdirSync(dir, { recursive: true });
    const tmpPath = path.join(dir, 'meta.json.tmp');
    const targetPath = path.join(dir, 'meta.json');
    fs.writeFileSync(tmpPath, JSON.stringify(meta, null, 2), 'utf8');
    fs.renameSync(tmpPath, targetPath);
  }

  appendEvents(runId: string, events: readonly SimEvent[]): void {
    if (events.length === 0) return;
    const filePath = path.join(this.getRunDir(runId), 'events.jsonl');
    const lines = events.map((e) => JSON.stringify(e)).join('\n') + '\n';
    fs.appendFileSync(filePath, lines, 'utf8');
  }

  readMeta(runId: string): RunMeta | null {
    const filePath = path.join(this.getRunDir(runId), 'meta.json');
    if (!fs.existsSync(filePath)) return null;
    try {
      return JSON.parse(fs.readFileSync(filePath, 'utf8')) as RunMeta;
    } catch {
      return null;
    }
  }

  readWorld(runId: string): WorldDefinition | null {
    const filePath = path.join(this.getRunDir(runId), 'world.json');
    if (!fs.existsSync(filePath)) return null;
    try {
      return JSON.parse(fs.readFileSync(filePath, 'utf8')) as WorldDefinition;
    } catch {
      return null;
    }
  }

  readEvents(runId: string): SimEvent[] {
    const filePath = path.join(this.getRunDir(runId), 'events.jsonl');
    if (!fs.existsSync(filePath)) return [];
    const content = fs.readFileSync(filePath, 'utf8');
    const result: SimEvent[] = [];
    for (const line of content.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        result.push(JSON.parse(trimmed) as SimEvent);
      } catch {
        // Ignore truncated trailing line after hard crash
      }
    }
    return result;
  }

  listRunMetas(): RunMeta[] {
    if (!fs.existsSync(this.runsDir)) return [];
    const entries = fs.readdirSync(this.runsDir, { withFileTypes: true });
    const metas: RunMeta[] = [];
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const meta = this.readMeta(entry.name);
      if (meta) metas.push(meta);
    }
    metas.sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));
    return metas;
  }
}
