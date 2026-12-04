import fs from 'node:fs';
import path from 'node:path';
import type { DoctorStatus, HarnessAdapter, ParsedUsage } from './types.js';

export interface CustomHarnessConfigEntry {
  command: string;
  args: string[];
  sandboxed?: boolean;
  version?: string;
}

export function loadCustomAdapter(configPath?: string, profileName = 'custom'): HarnessAdapter {
  const resolved = path.resolve(configPath ?? path.join(process.cwd(), 'harnesses.config.json'));

  const readConfig = (): CustomHarnessConfigEntry | null => {
    if (!fs.existsSync(resolved)) return null;
    const raw = JSON.parse(fs.readFileSync(resolved, 'utf8')) as Record<string, CustomHarnessConfigEntry>;
    return raw[profileName] ?? raw.default ?? Object.values(raw)[0] ?? null;
  };

  return {
    name: 'custom',
    sandboxed: Boolean(readConfig()?.sandboxed),

    async checkDoctor(): Promise<DoctorStatus> {
      const entry = readConfig();
      if (!entry) {
        return {
          name: 'custom',
          installed: false,
          version: '—',
          authenticated: 'n/a',
          sandboxed: false,
          notes: `Keine ${path.basename(resolved)} gefunden (siehe harnesses.config.example.json)`,
        };
      }
      return {
        name: 'custom',
        installed: true,
        version: entry.version ?? 'custom',
        authenticated: 'n/a',
        sandboxed: Boolean(entry.sandboxed),
        notes: `Vorlage aus ${path.basename(resolved)}: ${entry.command}`,
      };
    },

    buildInvocation({ prompt, model, workDir, missionFile }) {
      const entry = readConfig();
      if (!entry) {
        throw new Error(`Custom harness config not found at ${resolved}`);
      }
      const sub = (s: string) =>
        s
          .replaceAll('{{prompt}}', prompt)
          .replaceAll('{{model}}', model)
          .replaceAll('{{workDir}}', workDir)
          .replaceAll('{{missionFile}}', missionFile);

      return {
        command: sub(entry.command),
        args: entry.args.map(sub),
      };
    },

    parseOutput(): ParsedUsage {
      return {};
    },
  };
}
