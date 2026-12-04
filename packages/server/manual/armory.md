# Rüstkammer (Stage 0)

Ausrüstung wird einmalig in Stage 0 gewählt, Gewichtslimit **12,5 kg** (Waffen, Optik, Zubehör, Magazine, Munition).

## Endpunkte
- `GET /armory/catalog` – Waffen, Munition (Herstellerangaben), Optiken und Zubehör mit Gewichten.
- `POST /armory/loadout` – `weapons`, `optic` (für das Präzisionsgewehr), `accessories`, `magazines` (`[{ "id", "weaponId" }]`), `ammo` (Stückzahl je `AmmoId`).
- `POST /magazines/{id}/load` – `{ "ammoId", "count" }` aus dem Vorrat in ein Magazin.

Nicht mitgenommene Ausrüstung steht später nicht zur Verfügung.
