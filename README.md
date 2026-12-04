# SNIPER-BENCH – „Operation Gartenzwerg“

Lokaler, deterministischer LLM-Benchmark als 3D-visualisierte Schießbahn über eine anspruchsvolle REST-API (`packages/sim`, `packages/server`, `packages/viewer`, `packages/launcher`).

## Voraussetzungen
- Node.js 24+, pnpm 8+
- Optional für echte Agentenläufe: `claude`, `cursor-agent`, `codex` oder `agy`

## Installation & Build
```bash
pnpm install
pnpm build
pnpm test
```

## Server & 3D-Viewer starten
```bash
# Terminal 1: API-Server (gibt Spectate-Token und fertige Viewer-URL aus)
SNIPER_SPECTATE_TOKEN=dev-spectate-token pnpm dev:server

# Terminal 2: 3D-Viewer (Vite auf http://127.0.0.1:5173)
pnpm dev:viewer
```
Danach im Browser öffnen: `http://127.0.0.1:5173/?token=dev-spectate-token`.

Sind die Standard-Ports belegt:
```bash
PORT=4331 SNIPER_SPECTATE_TOKEN=dev-spectate-token pnpm dev:server
VIEWER_PORT=5183 VITE_API_PROXY_TARGET=http://127.0.0.1:4331 pnpm dev:viewer
pnpm bench run … --server-url http://127.0.0.1:4331
```
Läufe landen immer in `<repo>/runs/` (überschreibbar mit `SNIPER_RUNS_DIR`), egal aus welchem Verzeichnis Server oder Launcher gestartet werden.

## Bots zur Eichung ausführen
```bash
pnpm bench bot --type oracle --seeds 1-5
pnpm bench bot --type naive --seeds 1-5
# Blitz-Modus (Echtzeit Stage 4 & 7, außer Wertung):
pnpm bench bot --type oracle --seeds 1 --mode realtime --blitz
```

## Benchmark mit LLM-Harness starten
```bash
# Prüfen, welche Harnesses installiert & angemeldet sind
pnpm bench doctor

# Lauf gegen Claude Code (erstellt leeres Temp-Verzeichnis mit mission.md)
pnpm bench run --harness claude-code --model sonnet --seeds 1-5
```

## Offline-Replay
Jeder Lauf (auch abgebrochene, disqualifizierte oder limitierte) landet vollständig in `runs/<runId>/` (`meta.json`, `world.json`, `events.jsonl`; bei Harness-Läufen zusätzlich `harness-stdout.log` mit dem vollständigen Transkript der Harness, bei Claude Code als `stream-json`). Dieser Ordner kann im Viewer auch ohne laufenden Server über **„Ordner ohne Server öffnen“** abgespielt werden.
