import path from 'node:path';
import { parseSeedsArg, runBenchmark, runBots, runDoctor } from './runner.js';

function parseFlags(argv: string[]): { positional: string[]; flags: Record<string, string | boolean> } {
  const positional: string[] = [];
  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i++) {
    const tok = argv[i]!;
    if (tok === '--') continue;
    if (tok.startsWith('--')) {
      const eq = tok.indexOf('=');
      if (eq !== -1) {
        flags[tok.slice(2, eq)] = tok.slice(eq + 1);
      } else {
        const key = tok.slice(2);
        const next = argv[i + 1];
        if (next && !next.startsWith('--')) {
          flags[key] = next;
          i++;
        } else {
          flags[key] = true;
        }
      }
    } else {
      positional.push(tok);
    }
  }
  return { positional, flags };
}

async function main() {
  const { positional, flags } = parseFlags(process.argv.slice(2));
  const sub = positional[0] ?? 'help';

  if (sub === 'doctor') {
    await runDoctor(typeof flags.config === 'string' ? flags.config : undefined);
    return;
  }

  if (sub === 'bot') {
    const type = (flags.type === 'naive' ? 'naive' : 'oracle') as 'oracle' | 'naive';
    const seeds = parseSeedsArg(typeof flags.seeds === 'string' ? flags.seeds : typeof flags.seed === 'string' ? flags.seed : '1-5');
    const mode = (flags.mode === 'realtime' ? 'realtime' : 'sim') as 'sim' | 'realtime';
    const blitzOnly = Boolean(flags.blitz);
    await runBots({
      type,
      seeds,
      mode,
      blitzOnly,
      serverUrl: typeof flags['server-url'] === 'string' ? flags['server-url'] : undefined,
    });
    return;
  }

  if (sub === 'run') {
    const harness = typeof flags.harness === 'string' ? flags.harness : 'claude-code';
    const model = typeof flags.model === 'string' ? flags.model : 'sonnet';
    const seeds = parseSeedsArg(typeof flags.seeds === 'string' ? flags.seeds : typeof flags.seed === 'string' ? flags.seed : '1-5');
    const mode = (flags.mode === 'realtime' ? 'realtime' : 'sim') as 'sim' | 'realtime';
    const blitzOnly = Boolean(flags.blitz);
    const maxApiCalls = typeof flags['max-calls'] === 'string' ? Number(flags['max-calls']) : 400;
    const maxWallTimeS = typeof flags['max-time'] === 'string' ? Number(flags['max-time']) : 900;

    await runBenchmark({
      harness,
      model,
      seeds,
      mode,
      blitzOnly,
      serverUrl: typeof flags['server-url'] === 'string' ? flags['server-url'] : undefined,
      maxApiCalls,
      maxWallTimeS,
      customConfigPath: typeof flags.config === 'string' ? flags.config : undefined,
      keepWorkdir: Boolean(flags['keep-workdir']),
    });
    return;
  }

  console.log(`SNIPER-BENCH CLI
Verwendung:
  pnpm bench doctor
  pnpm bench run --harness <claude-code|cursor|codex|antigravity|manual|custom> --model <id> [--seeds 1-5] [--mode sim|realtime] [--blitz] [--server-url <url>] [--max-calls 400] [--max-time 900]
  pnpm bench bot --type <oracle|naive> [--seeds 1-5] [--mode sim|realtime] [--blitz] [--server-url <url>]`);
}

const isEntry = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename);
if (isEntry) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
