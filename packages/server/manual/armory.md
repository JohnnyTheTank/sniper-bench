# Rüstkammer (Stage 0)

In Stage 0 wählst du deine Ausrüstung unter einem strikten **Gewichtslimit von 12,5 kg**.

## Endpunkte
- `GET /armory/catalog` – Zeigt alle Waffen, Munitionssorten, Optiken und Zubehör mit exakten Gewichten und Ballistik-Parametern.
- `POST /armory/loadout` – Wählt einmalig in Stage 0:
  - `weapons`: z. B. `["rifle_308", "carbine_556"]` (Präzisionsgewehr für Stages 1–4 & 7, Karabiner/Pistole für den Häuserkampf Stage 5!)
  - `optic`: `"optic_mil"` (`0.1 mil` Klicks) oder `"optic_moa"` (`0.25 MOA` Klicks) für das Präzisionsgewehr.
  - `accessories`: `["rangefinder", "anemometer", "bipod"]` (alle drei sehr empfohlen: 3x Laser + 1 Notzelle in Stage 7, Windmesser, Zweibein).
  - `magazines`: Liste aus `{ "id": "m1", "weaponId": "rifle_308" }`. Tipp: Für Stage 5 (taktisches Nachladen!) mindestens **2 Magazine** für deine CQB-Waffe einpacken.
  - `ammo`: Stückzahl je `AmmoId` (z. B. `{"308_match": 25, "556_nato": 40}`).
- `POST /magazines/{id}/load` – Lädt Patronen aus dem Vorrat in ein Magazin (`{"ammoId": "308_match", "count": 5}`).
  - Hinweis: Das Laden funktioniert nur, solange das Magazin **nicht** in der Waffe steckt.
