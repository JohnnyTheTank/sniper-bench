# Waffen-Zustandsautomat

Alle Waffen starten **geholstert**, **gesichert** und mit **leerem Patronenlager**. Jede Aktion läuft über `POST /weapons/{id}/actions` (`action`, ggf. `magId`). Die erlaubten Aktionsnamen stehen in der OpenAPI-Spezifikation; fehlende Voraussetzungen beantwortet die API mit `409` und einem sprechenden Fehlercode.

## Bauarten
- **Repetierer** (`rifle_308`, `rifle_338`): Verschluss öffnen/schließen führt die nächste Patrone zu und wirft die leere Hülse aus.
- **Halbautomaten** (`carbine_556`, `pistol_9mm`): Schlitten einmal durchziehen, danach lädt die Waffe selbst nach, bis das Magazin leer ist.
- Magazine werden nur außerhalb der Waffe befüllt (`POST /magazines/{id}/load`).

## Schuss
`POST /weapons/{id}/fire` mit `{"call": <0..1>}` – deine ehrliche Trefferwahrscheinlichkeit. Optional Header `Idempotency-Key`.
Streuung entsteht aus Haltung (`posture`), Puls, Atmung (`POST /soldier/breath`, Luft anhalten hilft nur wenige Sekunden), Zweibein und der Munition selbst.

## Optik
`PUT /weapons/{id}/optic` setzt `elevationClicks`, `windageClicks`, `zoom` (Absolutwerte).
- `+elevationClicks` verlegt die Treffpunktlage nach oben, `+windageClicks` nach rechts.
- Die Klickgröße im Katalog ist ein **Nennwert**. Türme haben Fertigungstoleranzen.
- `confirm_zero` bestätigt den Nullpunkt und setzt die aktuelle Turmstellung als neue `0/0`-Referenz.

## Störungen
In Stage 5 können Zündversager und Doppelzuführungen auftreten. Die Antwort von `fire` meldet die Art der Störung; beseitige sie mit dem passenden Drill aus den verfügbaren Aktionen.
