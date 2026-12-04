# Waffen-Zustandsautomat & Störungsbeseitigung

Alle Waffen starten **geholstert (`holstered: true`)**, **gesichert (`safety: "safe"`)**, mit **leerem Patronenlager (`chamber: "empty"`)**.

## Normale Schussfolge
1. `draw` (ziehen)
2. `insert_mag` mit `magId` (Magazin einsetzen)
3. Durchladen:
   - Repetiergewehr (`rifle_308`, `rifle_338`): `bolt_open` → `bolt_close` (lädt oberste Patrone in die Kammer; nach jedem Schuss erneut `bolt_open` → `bolt_close`, um die leere Hülse auszuwerfen!)
   - Halbautomat (`carbine_556`, `pistol_9mm`): `rack_slide` (lädt automatisch nach jedem Schuss nach, bis Magazin leer ist)
4. Optional im Liegen (`prone`): `deploy_bipod` (senkt Streuung extrem!)
5. `safety_off` (entsichern)
6. `POST /weapons/{id}/aim` (`targetId` oder `azimuthDeg`/`elevationDeg`)
7. Optional `POST /soldier/breath` (`"holding"` für max. 8 s optimale Ruhe; über 8 s starkes Zittern!)
8. `POST /weapons/{id}/fire` mit `{"call": 0.92}` und empfohlenem `Idempotency-Key`-Header.

## Optik & Nullpunkt (Stage 1)
- Mit `PUT /weapons/{id}/optic` verstellst du `elevationClicks`, `windageClicks` und `zoom`.
- **Vorzeichen:**
  - `+elevationClicks` hebt die Trefferlage (`+Y` / hoch).
  - `+windageClicks` verschiebt die Trefferlage nach rechts (`+X`).
- Nach erfolgreichem Einschießen in Stage 1 **`confirm_zero`** über `POST /weapons/{id}/actions` aufrufen:
  Dies bestätigt deinen Nullpunkt **und nullt die Türme (Slip-Ring) auf 0/0**, sodass ab Stage 2 alle eingestellten Klicks direkt deiner Ballistik-Korrektur ab 100 m entsprechen!

## Störungsbeseitigung (Stage 5)
- **Zündversager (`failure_to_fire`):** **Tap-Rack-Drill** (Halbautomat):
  1. `tap_mag` → 2. `rack_slide` (Repetierer: `bolt_open` → `bolt_close`)
- **Doppelzuführung (`double_feed`):** **Lock-Rip-Rack-Insert-Rack**:
  1. `lock_slide` → 2. `rip_mag` (normales `eject_mag` wird abgewiesen!) → 3. `rack_slide` → 4. `insert_mag` (neues oder volles Magazin) → 5. `rack_slide`
