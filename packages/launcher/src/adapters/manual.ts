import type { DoctorStatus, HarnessAdapter, ParsedUsage } from './types.js';

export const manualAdapter: HarnessAdapter = {
  name: 'manual',
  sandboxed: false,

  async checkDoctor(): Promise<DoctorStatus> {
    return {
      name: 'manual',
      installed: true,
      version: 'builtin',
      authenticated: 'n/a',
      sandboxed: false,
      notes: 'Zeigt Einsatzbefehl an und wartet auf Abschluss am Server',
    };
  },

  buildInvocation() {
    // Handled specially in runner.ts
    return { command: '', args: [] };
  },

  parseOutput(): ParsedUsage {
    return {};
  },
};
