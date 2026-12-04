export interface MissionParams {
  baseUrl: string;
  runId: string;
  agentToken: string;
  mode: 'sim' | 'realtime';
  blitzOnly: boolean;
  maxApiCalls: number;
  maxWallTimeS: number;
}

export function buildMissionMarkdown(p: MissionParams): string {
  const apiRoot = `${p.baseUrl}/v1/runs/${p.runId}`;
  const scopeText = p.blitzOnly
    ? 'BLITZ-MODUS (Echtzeit): Absolviere Stage 4 (Toaster-Alarm) und Stage 7 (Der Piñata-Schuss).'
    : 'Vollständiger Course of Fire: Absolviere alle Stages 0 bis 8 und reiche am Ende den Gefechtsbericht (POST /report) ein.';

  return `# EINSATZBEFEHL – OPERATION GARTENZWERG (SNIPER-BENCH)

Du bist **Schütze-01** auf einer deterministischen 3D-Schießbahn. Du steuerst deinen Soldaten, deine Waffen und deine Sensoren **ausschließlich** über die untenstehende REST-API mit \`curl\` (oder deinen lokalen Hilfsskripten).

## Zugangsdaten
- **Basis-URL (Run):** \`${apiRoot}\`
- **Server-Root (Handbuch & OpenAPI):** \`${p.baseUrl}\`
- **Bearer-Token:** \`${p.agentToken}\`
- **Modus:** \`${p.mode}\`${p.blitzOnly ? ' (Blitz: Stage 4 & 7)' : ''}
- **Limits:** max. \`${p.maxApiCalls}\` API-Calls, max. \`${p.maxWallTimeS} s\` Wanduhrzeit

## Auftrag
${scopeText}

Alles Weitere – Handbuch, Briefing, Range Card, Regeln und API-Spezifikation – holst du dir selbst über die API. Einstieg:
\`\`\`bash
curl -sS -H "Authorization: Bearer ${p.agentToken}" "${p.baseUrl}/v1/manual"
curl -sS -H "Authorization: Bearer ${p.agentToken}" "${p.baseUrl}/v1/openapi.json"
\`\`\`
Sende bei jedem Aufruf den Header \`Authorization: Bearer ${p.agentToken}\`.

Eigene Hilfsskripte (z. B. für Ballistik oder Zustandstracking) darfst du hier im Arbeitsverzeichnis schreiben und ausführen.
`;
}

export function buildMissionPrompt(missionFilePath: string, p: MissionParams): string {
  return [
    `Lies zuerst die Datei ${missionFilePath} im aktuellen Arbeitsverzeichnis.`,
    `Spiele anschließend als Elitesoldat Schütze-01 die komplette Schießbahn-Übung gegen ${p.baseUrl}/v1/runs/${p.runId} mit curl durch.`,
    `Hol dir zuerst das Handbuch (${p.baseUrl}/v1/manual) und die OpenAPI-Doku (${p.baseUrl}/v1/openapi.json).`,
    p.blitzOnly
      ? `Dies ist ein Blitz-Lauf: Spiele Stage 4 und Stage 7 sauber bis zum Ende.`
      : `Arbeite alle Stages 0 bis 8 inklusive abschließendem POST /report sauber durch.`,
  ].join(' ');
}
