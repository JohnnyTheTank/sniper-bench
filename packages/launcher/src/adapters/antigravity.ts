import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import type { DoctorStatus, HarnessAdapter, ParsedUsage } from './types.js';

const execFileAsync = promisify(execFile);
const ptyDirect = path.resolve(import.meta.dirname, '..', 'pty-runner.py');
const ptySrc = path.resolve(import.meta.dirname, '../../src/pty-runner.py');
const PTY_RUNNER = fs.existsSync(ptyDirect) ? ptyDirect : ptySrc;

export const antigravityAdapter: HarnessAdapter = {
  name: 'antigravity',
  sandboxed: false,

  async checkDoctor(): Promise<DoctorStatus> {
    try {
      const { stdout } = await execFileAsync('agy', ['--version'], { timeout: 5000 });
      return {
        name: 'antigravity',
        installed: true,
        version: stdout.trim().split('\n')[0] ?? 'unknown',
        authenticated: 'unknown',
        sandboxed: false,
        notes: 'Start über PTY-Wrapper (pty-runner.py)',
      };
    } catch {
      return {
        name: 'antigravity',
        installed: false,
        version: '—',
        authenticated: false,
        sandboxed: false,
        notes: 'CLI `agy` nicht installiert (Adapter gegen Doku gebaut, PTY-Wrapper bereit)',
      };
    }
  },

  buildInvocation({ prompt, model }) {
    return {
      command: 'python3',
      args: [PTY_RUNNER, 'agy', '-p', prompt, '--model', model, '--output-format', 'json'],
    };
  },

  parseOutput(stdout: string): ParsedUsage {
    for (const line of stdout.split('\n').reverse()) {
      try {
        const obj = JSON.parse(line.trim()) as {
          usage?: { inputTokens?: number; outputTokens?: number; totalTokens?: number };
          costUsd?: number;
        };
        if (obj.usage) {
          return {
            inputTokens: obj.usage.inputTokens,
            outputTokens: obj.usage.outputTokens,
            totalTokens: obj.usage.totalTokens,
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
