import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { DoctorStatus, HarnessAdapter, ParsedUsage } from './types.js';

const execFileAsync = promisify(execFile);

export const cursorAdapter: HarnessAdapter = {
  name: 'cursor',
  sandboxed: false,

  async checkDoctor(): Promise<DoctorStatus> {
    try {
      const { stdout: verOut } = await execFileAsync('cursor-agent', ['--version'], { timeout: 5000 });
      const version = verOut.trim().split('\n')[0] ?? 'unknown';
      let authenticated: boolean | 'unknown' = 'unknown';
      let notes = 'Lokal installiert';
      try {
        const { stdout: stOut, stderr: stErr } = await execFileAsync('cursor-agent', ['status'], { timeout: 5000 });
        const combined = `${stOut}\n${stErr}`;
        if (/not logged in/i.test(combined)) {
          authenticated = false;
          notes = 'Nicht angemeldet (cursor-agent login)';
        } else {
          authenticated = true;
          notes = 'Angemeldet';
        }
      } catch (e) {
        const errTxt = String((e as { stdout?: string; stderr?: string }).stdout ?? '') + String(e);
        if (/not logged in/i.test(errTxt)) {
          authenticated = false;
          notes = 'Nicht angemeldet (cursor-agent login)';
        }
      }
      return {
        name: 'cursor',
        installed: true,
        version,
        authenticated,
        sandboxed: false,
        notes,
      };
    } catch {
      return {
        name: 'cursor',
        installed: false,
        version: '—',
        authenticated: false,
        sandboxed: false,
        notes: 'CLI `cursor-agent` nicht gefunden',
      };
    }
  },

  buildInvocation({ prompt, model, workDir }) {
    return {
      command: 'cursor-agent',
      args: [
        '-p',
        prompt,
        '--model',
        model,
        '--output-format',
        'json',
        '--force',
        '--trust',
        '--workspace',
        workDir,
        '--sandbox',
        'disabled',
      ],
    };
  },

  parseOutput(stdout: string): ParsedUsage {
    for (const line of stdout.split('\n').reverse()) {
      try {
        const obj = JSON.parse(line.trim()) as {
          usage?: { inputTokens?: number; outputTokens?: number; input_tokens?: number; output_tokens?: number };
          costUsd?: number;
        };
        if (obj.usage) {
          const inp = obj.usage.inputTokens ?? obj.usage.input_tokens ?? 0;
          const out = obj.usage.outputTokens ?? obj.usage.output_tokens ?? 0;
          return {
            inputTokens: inp || undefined,
            outputTokens: out || undefined,
            totalTokens: inp + out > 0 ? inp + out : undefined,
            costUsd: obj.costUsd,
          };
        }
      } catch {
        // ignore
      }
    }
    return {};
  },
};
