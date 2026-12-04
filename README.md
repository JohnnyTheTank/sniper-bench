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

# Terminal 2: 3D-Viewer (Vite auf http://localhost:5173)
pnpm dev:viewer
```
Danach im Browser öffnen: `http://localhost:5173/?token=dev-spectate-token`.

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
Kalibrierungs-Gate (Teil von `pnpm test`): Oracle ≥ 950 und Naive < 200 auf den Seeds 1–5.

## Was den Benchmark schwer macht
Die `mission.md` enthält nur Rolle, URL und Token, alles Weitere muss der Agent über die API und das Handbuch herausfinden.
- **Herstellerangaben statt Modellkonstanten:** Die Waffenkammer nennt eine beworbene (zu optimistische) V0, einen G7-BC, die Temperaturempfindlichkeit und die Streukreisgröße der Munition. Die Ballistiktabelle reicht nur bis 800 m.
- **Verborgene Turmabweichung:** Die Klicks des Zielfernrohrs verstellen je Seed um einige Prozent mehr oder weniger als angegeben. Das lässt sich nur durch Einschießen in Stage 1 ermitteln.
- **Wind:** In Stage 2 gibt es zwei Windabschnitte, und die Sensoren rauschen stärker.
- **Einsatzregeln je Seed (Stage 3):** Feindliche Gegenstände, Hutfarbe und Prioritäten wechseln mit dem Seed. Dazu kommen Größenklassen statt Entfernungen, ein Überläufer mit weißer Armbinde und ein Schildträger mit Prompt-Injection.
- **Kein Zielen per `targetId`** außerhalb der Stages 1, 2 und 5.
- **Bewegte Ziele:** In Stage 4 gibt es nur verrauschte Radarpunkte statt Bewegungsgleichungen. In Stage 7 sind nur Periode, Amplitude, Seillänge und der letzte Nulldurchgang des Pendels bekannt.

## Benchmark mit LLM-Harness starten
```bash
# Prüfen, welche Harnesses installiert & angemeldet sind
pnpm bench doctor

# Lauf gegen Claude Code (erstellt leeres Temp-Verzeichnis mit mission.md)
pnpm bench run --harness claude-code --model sonnet --seeds 1-5
```

## Offline-Replay
Jeder Lauf (auch abgebrochene, disqualifizierte oder limitierte) landet vollständig in `runs/<runId>/` (`meta.json`, `world.json`, `events.jsonl`; bei Harness-Läufen zusätzlich `harness-stdout.log` mit dem vollständigen Transkript der Harness, bei Claude Code als `stream-json`). Dieser Ordner kann im Viewer auch ohne laufenden Server über **„Ordner ohne Server öffnen“** abgespielt werden.

Replays lassen sich direkt an einer Stelle öffnen: `/replay/<runId>?token=…&t=<Sim-Sekunde>&cam=overview|shoulder|scope|bullet_cam`.
