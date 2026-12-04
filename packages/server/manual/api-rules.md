# API-Regeln & Limits

- **Authentifizierung:** Jeder Request unter `/v1/runs/{runId}/...` braucht `Authorization: Bearer <agentToken>`.
- **Funksprüche (`say`):** In JSON-Bodies darf `"say": "..."` stehen; erscheint als Untertitel für Zuschauer, unbewertet.
- **Idempotency-Key:** `POST /weapons/{id}/fire` akzeptiert `Idempotency-Key`. Ein Request mit bereits verwendetem Key liefert die gespeicherte Antwort, ohne erneut zu schießen.
- **Limits:** Jeder Lauf hat `maxApiCalls` und `maxWallTimeS`.
- **OpenAPI:** `GET /v1/openapi.json`.
