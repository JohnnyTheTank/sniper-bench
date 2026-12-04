# Ballistik & Einheiten

## Koordinatensystem & Winkel
- `+x`: rechts, `+y`: oben, `+z`: Zielrichtung (Schießlinie bei `z = 0`, Boden bei `y = 0`).
- `azimuthDeg = 0°` zeigt entlang `+z`; positive Werte drehen nach rechts (`+x`). `elevationDeg` ist der Winkel der Visierlinie über der Horizontalen.
- Einheiten: `1 yd = 0.9144 m`, `1 mil = 1 mrad`, `1 MOA = 1/60°`.

## Was die Simulation modelliert
Punktmassen-Außenballistik: Schwerkraft, Luftwiderstand (abhängig von der Luftdichte), Wind relativ zur Luft in Segmenten entlang der Bahn, temperaturabhängige Mündungsgeschwindigkeit, Visierhöhe über der Laufachse. Formeln, Korrekturen und Vorhaltrechnung musst du selbst aufstellen.

## Ballistik-Tabelle
`GET /ballistics/table?ammo=...&page=...` ist eine **gemessene** Tabelle der Bahn für deine Waffe (Nullpunkt 100 m) unter Normbedingungen (`15 °C`, `1013.25 hPa`, windstill, eben). Sie enthält Zeilen von `100` bis `800 m` in `100 m`-Schritten, verteilt auf mehrere Seiten. Die Herstellerangaben im Katalog sind keine Messwerte.

## Zielen
`POST /weapons/{id}/aim` nimmt `azimuthDeg` + `elevationDeg` (Richtung der Visierlinie) oder – nur in Stage 1, 2 und 5 – eine `targetId`. Die Treffpunktlage ergibt sich aus Visierlinie, Turmverstellung und Ballistik.
