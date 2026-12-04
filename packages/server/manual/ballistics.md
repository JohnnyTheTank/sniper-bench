# Ballistik & Einheiten

## Koordinatensystem & Winkel
- `+x`: rechts, `+y`: oben, `+z`: Zielrichtung (Firing Line bei `z = 0`).
- `azimuthDeg = 0°` zeigt exakt entlang `+z`; `+azimuthDeg` dreht nach rechts (`+x`).
- **Umrechnungen:**
  - `1 yd = 0.9144 m` (Achtung: Stage 2 Range Card liefert **Yards**, die Ballistik-Tabelle arbeitet in **Metern**!)
  - `1 mil = 0.001 rad` (`10 cm` auf `100 m`) → `optic_mil` = `0.1 mil/Klick` (`1 cm` auf `100 m`).
  - `1 MOA = (π / 180) / 60 rad ≈ 0.290888 mil` (`2.9089 cm` auf `100 m`) → `optic_moa` = `0.25 MOA/Klick` (`0.07272 mil/Klick`).
  - `1 mil ≈ 3.43775 MOA`.

## Mil-Entfernungsformel (Stage 3)
Bei bekannter Zielhöhe `H` (Standard-Gartenzwerg = `0.60 m`) und scheinbarer Höhe `mil` aus dem Spektiv:
`D_m = (H * 1000) / apparentHeightMil`

## Physik & Korrekturen (Stages 2 & 7)
Die Ballistik-Tabelle (`GET /ballistics/table?ammo=...&page=...`) gilt **nur für ISA-Normbedingungen** (`15°C`, `1013.25 hPa`, `0 m/s Wind`, `0°` Steigung) in `50 m`-Schritten (`100–1200 m`).
1. **Interpolation:** Zwischen den 50m-Zeilen linear oder quadratisch interpolieren.
2. **Luftdichte & Temperatur:**
   - `rhoRatio = (pressureHpa / 1013.25) * (288.15 / (tempC + 273.15))`
   - `v0 = v0_isa * (1 + tempVelSensPerC * (tempC - 15))`
   - Höhere Temperatur / niedrigerer Druck → dünnere Luft + höhere `v0` → **weniger Drop & weniger Windabdrift**.
   - Kältere Luft → dichtere Luft + niedrigere `v0` → **mehr Drop & mehr Windabdrift**.
3. **Windabdrift:**
   - Die Tabelle enthält `windDriftPer1MpsMil` (bzw. `Moa`). Bei Seitenwind `+wx` (von links nach rechts) wird das Geschoss nach `+x` abgedriftet; du hältst **gegen** den Wind (`windageClicks = -round(wx * driftPer1Mps / clickSize)`).
   - Bei mehreren Windsegmenten (Stage 7: 3 Windflaggen) beeinflusst vorderer Wind die Gesamtflugbahn stärker als hinterer Wind (Distanzgewichtung ~ `(1 - z_mid / D)` bzw. exakte numerische Integration).
4. **Kosinus-Korrektur bergauf (Stage 7):**
   - Bei Schrägschuss unter Winkel `θ` (`inclineDeg`) und Schrägentfernung `D_slant` wirkt die Schwerkraft senkrecht zur Visierlinie nur mit `g * cos(θ)`:
     `dropAngle_uphill ≈ dropAngle_flat(D_slant) * cos(θ)` (oder direkt 3D-RK4 integrieren!).
5. **Vorhalt bei bewegten Zielen (Stage 4 & 7):**
   - Wenn du bei `t_fire` abdrückst, trifft das Geschoss bei `t_impact = t_fire + TOF`.
   - Ziele auf `pos(t_fire + TOF)` bzw. wähle über `POST /wait` einen günstigen Zeitpunkt (z. B. Umkehrpunkt der Piñata-Schwingung, wo `vx = 0`!).
