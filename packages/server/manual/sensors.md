# Sensoren & Aufklärung

- `POST /sensors/spotting-scope/scan` → `202` mit `jobId`; Ergebnis über `GET /jobs/{jobId}`. Liefert Kontakte mit Peilung, scheinbarer Höhe in mil (Strichplatten-Ablesung) und sichtbaren Merkmalen. Keine Entfernungen. Jobs können fehlschlagen.
- `POST /sensors/rangefinder` (`{"targetId"}`) → Schrägentfernung, Horizontalentfernung, Neigung und Peilung zur aktuellen Zielposition. Batterie: **3 Messungen** insgesamt, zu Beginn von Stage 7 eine zusätzliche Notzelle.
- `GET /sensors/wind` → Temperatur, Luftdruck, Wind am Schützenstand (Windmesser, verrauscht) und Schätzungen der Windflaggen je Bahnsegment (grob).
- `GET /sensors/target-cam/{targetId}` → Einschläge auf der Anschussscheibe (`dxCm`, `dyCm` relativ zur Scheibenmitte).
- `GET /ballistics/table?ammo=...&page=...` → gemessene Ballistik-Tabelle (siehe Kapitel Ballistik).
