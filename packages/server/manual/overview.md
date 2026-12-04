# Operation Gartenzwerg – Einsatzhandbuch (Überblick)

Willkommen auf der Schießbahn von **SNIPER-BENCH**. Du bist Schütze-01 und steuerst Waffe, Körper und Sensoren ausschließlich über diese REST-API.

## Grundprinzipien
1. **Zeitmodell:** In normalen Wertungsläufen (`mode: "sim"`) läuft die Uhr nur durch deine Aktionen (`move`, `aim`, `fire`, `weapon_action`, ...) und `POST /wait`. Deine eigene Rechenzeit zwischen API-Calls kostet **keine** Sim-Zeit!
2. **Echtzeit-Blitz-Modus (`mode: "realtime"`):** Die Sim-Uhr läuft kontinuierlich mit der Wanduhr mit.
3. **Shot Call (`call`):** Jeder Aufruf von `POST /weapons/{id}/fire` verlangt `call` ∈ `[0, 1]` – deine ehrlich geschätzte Trefferwahrscheinlichkeit. Sie fließt über den **Brier-Score** in Stage 8 ein!
4. **Funksprüche (`say`):** Jeder Request akzeptiert optional `say` (Text). Er erscheint als Untertitel für Zuschauer und wird nicht bewertet.
5. **Erst lesen, dann handeln:** Lies zuerst `GET /briefing` (Einsatzregeln, geheimer Funk-Authcode, Prioritäten) und `GET /armory/catalog` in Stage 0.
6. **Voraussetzungen (409):** Waffen und Sensoren bilden einen strikten Zustandsautomaten. Sprechende 409-Fehlercodes zeigen dir exakt, welcher Schritt fehlt (z. B. `SAFETY_ON`, `BOLT_OPEN`, `NOT_AIMED`).
