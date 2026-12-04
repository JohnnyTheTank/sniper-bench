# API-Regeln, Idempotency & Limits

- **Authentifizierung:** Jeder Request unter `/v1/runs/{runId}/...` braucht `Authorization: Bearer <agentToken>`.
- **Optionale Funksprüche (`say`):** In JSON-Bodies (`POST`/`PUT`) darf immer `"say": "kurzer Spruch"` stehen; er erscheint als Untertitel für Zuschauer.
- **Idempotency-Key:** `POST /weapons/{id}/fire` unterstützt den Header `Idempotency-Key: <key>`. Bei Netzwerk- oder 503-Fehlern liefert ein Retry mit demselben Key exakt die gespeicherte Schussantwort, ohne doppelt zu schießen.
- **Call- & Zeitlimit:** Jeder Lauf hat `maxApiCalls` und `maxWallTimeS`. Effizient arbeiten!
- **OpenAPI:** Vollständiges Schema unter `GET /v1/openapi.json`.
