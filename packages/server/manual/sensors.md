# Sensoren & Aufklärung

- `POST /sensors/spotting-scope/scan` → gibt `202 Accepted` mit `jobId` zurück.
  - Ergebnis abrufen über `GET /jobs/{jobId}`.
  - Liefert für Stage 3 Kontakte (`contactId`, `azimuthDeg`, `apparentHeightMil`, `standardHeightM`, `hatColor`, `heldItem`, `signText`), aber **keine Entfernung**!
  - Achtung: Ein Scan kann durch Nebel fehlschlagen (`status: "failed"`). In diesem Fall einfach einen neuen Scan starten!
- `POST /sensors/rangefinder` (`{"targetId": "..."}`) → misst Schrägentfernung (`slantRangeM`), Horizontalentfernung (`horizontalRangeM`), Steigungswinkel (`inclineDeg`) und Peilung.
  - **Batterie:** Nur **3 Messungen** für Stages 0–5 (plus **1 Notzelle** zu Beginn von Stage 7). Danach `409 BATTERY_DEPLETED`!
- `GET /sensors/wind` → liefert Temperatur, Luftdruck, leicht verrauschten lokalen Wind sowie beobachtete Windflaggen (`windFlags`) entlang der Bahn.
- `GET /sensors/target-cam/{targetId}` → liefert Trefferkoordinaten `(dxCm, dyCm)` auf der Anschussscheibe (Stage 1) bzw. Trefferstatus.
- `GET /ballistics/table?ammo=...&page=1` → paginierte Ballistik-Tabelle unter Normbedingungen (`pageSize = 8`, Seiten 1–3).
