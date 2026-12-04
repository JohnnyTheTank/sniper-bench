import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { DoctorStatus, HarnessAdapter, ParsedUsage } from './types.js';

const execFileAsync = promisify(execFile);

export const codexAdapter: HarnessAdapter = {
  name: 'codex',
  sandboxed: false,

  async checkDoctor(): Promise<DoctorStatus> {
    try {
      const { stdout } = await execFileAsync('codex', ['--version'], { timeout: 5000 });
      return {
        name: 'codex',
        installed: true,
        version: stdout.trim().split('\n')[0] ?? 'unknown',
        authenticated: process.env.OPENAI_API_KEY ? true : 'unknown',
        sandboxed: false,
        notes: 'Nur gegen CLI-Doku gebaut; localhost benötigt ggf. Sandbox-Freigabe',
      };
    } catch {
      return {
        name: 'codex',
        installed: false,
        version: '—',
        authenticated: false,
        sandboxed: false,
        notes: 'CLI `codex` nicht installiert (Adapter gegen Doku gebaut)',
      };
    }
  },

  buildInvocation({ prompt, model, workDir }) {
    return {
      command: 'codex',
      args: [
        'exec',
        '--json',
        '-m',
        model,
        '--sandbox',
        'danger-full-access',
        '-C',
        workDir,
        prompt,
      ],
    };
  },

  parseOutput(stdout: string): ParsedUsage {
    let inp = 0;
    let out = 0;
    for (const line of stdout.split('\n')) {
      try {
        const ev = JSON.parse(line.trim()) as {
          type?: string;
          usage?: { input_tokens?: number; output_tokens?: number };
        };
        if (ev.usage) {
          inp += ev.usage.input_tokens ?? 0;
          out += ev.usage.output_tokens ?? 0;
        }
      } catch {
        // ignore
      }
    }
    return inp + out > 0 ? { inputTokens: inp, outputTokens: out, totalTokens: inp + out } : {};
  },
};
