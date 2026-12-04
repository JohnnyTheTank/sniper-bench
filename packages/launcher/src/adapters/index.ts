import { antigravityAdapter } from './antigravity.js';
import { claudeCodeAdapter } from './claude-code.js';
import { codexAdapter } from './codex.js';
import { cursorAdapter } from './cursor.js';
import { loadCustomAdapter } from './custom.js';
import { manualAdapter } from './manual.js';
import type { HarnessAdapter } from './types.js';

export * from './types.js';

export function getAdapter(name: string, customConfigPath?: string): HarnessAdapter {
  switch (name) {
    case 'claude-code':
      return claudeCodeAdapter;
    case 'cursor':
      return cursorAdapter;
    case 'codex':
      return codexAdapter;
    case 'antigravity':
      return antigravityAdapter;
    case 'manual':
      return manualAdapter;
    case 'custom':
      return loadCustomAdapter(customConfigPath);
    default:
      throw new Error(
        `Unbekannter Harness-Adapter "${name}". Verfügbar: claude-code, cursor, codex, antigravity, manual, custom`,
      );
  }
}

export function listAllAdapters(customConfigPath?: string): HarnessAdapter[] {
  return [
    claudeCodeAdapter,
    codexAdapter,
    antigravityAdapter,
    cursorAdapter,
    manualAdapter,
    loadCustomAdapter(customConfigPath),
  ];
}
