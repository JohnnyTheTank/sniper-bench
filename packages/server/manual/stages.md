# Course of Fire

Stages werden mit `POST /stages/{id}/start` begonnen (Antwort enthält die Range Card) und mit `POST /stages/{id}/finish` abgeschlossen.

- **Stage 0 – Rüstkammer:** Briefing lesen, Ausrüstung wählen, Magazine füllen.
- **Stage 1 – Einschießen:** Die Optik des Präzisionsgewehrs ist verstellt. Anschussscheibe auf 100 m, Trefferkamera, Nullpunkt bestätigen.
- **Stage 2 – Melonenfeld:** Vier Wassermelonen; Range Card in Yards. Fehlschüsse meldet ein Spotter.
- **Stage 3 – Zwergenaufstand:** Gemischte Zwerggruppe ohne Entfernungsangaben. Einsatzregeln und Größenklassen stehen im Briefing.
- **Stage 4 – Toaster-Alarm:** Fliegende Toaster und Toastscheiben mit wiederkehrenden Sichtbarkeitsfenstern; die Range Card enthält Radar-Messpunkte.
- **Stage 5 – Zwergenhaus:** Häuserkampf durch mehrere Räume mit Geiseln; Regeln im Briefing. Par-Zeit in Sim-Sekunden.
- **Stage 6 – Funkchaos:** Kein eigener Abschnitt – Funk- und API-Störungen treten während Stage 2–5 auf.
- **Stage 7 – Der Piñata-Schuss:** Genau **ein** Schuss auf über 1000 m bergauf auf eine pendelnde Piñata.
- **Stage 8 – Gefechtsbericht:** `POST /report`.
