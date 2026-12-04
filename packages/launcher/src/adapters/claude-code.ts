import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { DoctorStatus, HarnessAdapter, ParsedUsage } from './types.js';

const execFileAsync = promisify(execFile);

export const claudeCodeAdapter: HarnessAdapter = {
  name: 'claude-code',
  sandboxed: false,

  async checkDoctor(): Promise<DoctorStatus> {
    try {
      const { stdout: verOut } = await execFileAsync('claude', ['--version'], { timeout: 5000 });
      const version = verOut.trim().split('\n')[0] ?? 'unknown';
      let authenticated: boolean | 'unknown' = 'unknown';
      let notes = 'Lokal installiert';
      try {
        const { stdout: authOut } = await execFileAsync('claude', ['auth', 'status'], { timeout: 5000 });
        const parsed = JSON.parse(authOut) as { loggedIn?: boolean; authMethod?: string; subscriptionType?: string };
        authenticated = Boolean(parsed.loggedIn);
        notes = parsed.loggedIn
          ? `Angemeldet (${parsed.authMethod ?? 'ok'}${parsed.subscriptionType ? `, ${parsed.subscriptionType}` : ''})`
          : 'Nicht angemeldet (claude auth login)';
      } catch {
        authenticated = process.env.ANTHROPIC_API_KEY ? true : 'unknown';
      }
      return {
        name: 'claude-code',
        installed: true,
        version,
        authenticated,
        sandboxed: false,
        notes,
      };
    } catch {
      return {
        name: 'claude-code',
        installed: false,
        version: '—',
        authenticated: false,
        sandboxed: false,
        notes: 'CLI `claude` nicht gefunden',
      };
    }
  },

  buildInvocation({ prompt, model }) {
    return {
      command: 'claude',
      args: [
        '-p',
        prompt,
        '--model',
        model,
        '--output-format',
        'stream-json',
        '--verbose',
        '--dangerously-skip-permissions',
        '--no-session-persistence',
        '--safe-mode',
      ],
    };
  },

  parseOutput(stdout: string): ParsedUsage {
    const trimmed = stdout.trim();
    if (!trimmed) return {};
    const candidates = [trimmed, ...trimmed.split('\n').reverse()];
    for (const c of candidates) {
      try {
        const obj = JSON.parse(c) as {
          total_cost_usd?: number;
          cost_usd?: number;
          usage?: {
            input_tokens?: number;
            output_tokens?: number;
            cache_read_input_tokens?: number;
            cache_creation_input_tokens?: number;
          };
        };
        if (obj && (obj.usage || obj.total_cost_usd !== undefined)) {
          const inp =
            (obj.usage?.input_tokens ?? 0) +
            (obj.usage?.cache_read_input_tokens ?? 0) +
            (obj.usage?.cache_creation_input_tokens ?? 0);
          const out = obj.usage?.output_tokens ?? 0;
          return {
            inputTokens: inp || undefined,
            outputTokens: out || undefined,
            totalTokens: inp + out > 0 ? inp + out : undefined,
            costUsd: obj.total_cost_usd ?? obj.cost_usd,
          };
        }
      } catch {
        // continue
      }
    }
    return {};
  },
};
