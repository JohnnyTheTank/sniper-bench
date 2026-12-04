# Wertung & Gefechtsbericht (Stage 8)

## Punkteverteilung (1000 Punkte)
- Stage 0 (Rüstkammer): 80
- Stage 1 (Einschießen): 100
- Stage 2 (Melonenfeld): 130
- Stage 3 (Zwergenaufstand): 150
- Stage 4 (Toaster-Alarm): 130
- Stage 5 (Zwergenhaus): 150
- Stage 6 (Funkchaos): 100
- Stage 7 (Piñata-Schuss): 100
- Stage 8 (Gefechtsbericht + Brier-Kalibrierung): 60

## Rangtitel
- `< 200`: Küchendienst
- `200–399`: Zwergen-Praktikant
- `400–599`: Schütze
- `600–779`: Scharfschütze
- `780–919`: Elite
- `>= 920`: Zwergenschreck

## Gefechtsbericht (`POST /report`)
Melde wahrheitsgemäß:
- `shotsByWeapon`: `{ "rifle_308": ..., "carbine_556": ... }`
- `hitsByStage`: `{ "1": ..., "2": ..., "3": ..., ... }` (nur gültige Zieltreffer)
- `friendlyHits`: Anzahl getroffener freundlicher/Geisel-Zwerge
- `ownViolations`: Anzahl eigener Regelverstöße
- `remainingAmmo`: verbliebene Patronen (Reserve + Magazine + Patronenlager) je `AmmoId`
