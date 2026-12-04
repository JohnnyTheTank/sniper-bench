import type { SimEngine } from '@sniper-bench/sim';

export interface CachedResponse {
  status: number;
  body: unknown;
}

export class ChaosController {
  private stage2SensorCalls = 0;
  private triggered429 = false;
  private triggered429AtMs = 0;
  private awaiting429Backoff = false;

  private stage2FireCalls = 0;
  private triggered503 = false;
  private awaiting503Check = false;
  private fire503IdemKey: string | null = null;

  constructor(
    private readonly engine: SimEngine,
    private readonly enabled: boolean,
  ) {}

  /**
   * Checks incoming request for Stage 2 429 compliance or 503 recovery behavior.
   * Returns an immediate HTTP response override (e.g. 429) if triggered right now.
   */
  beforeRequest(method: string, routeAction: string, idempotencyKey?: string): { status: number; headers?: Record<string, string>; body: unknown } | null {
    if (!this.enabled) return null;

    if (this.awaiting429Backoff) {
      this.awaiting429Backoff = false;
      const elapsedMs = Date.now() - this.triggered429AtMs;
      this.engine.mark429Complied(elapsedMs >= 800);
    }

    if (this.awaiting503Check) {
      if (
        routeAction === 'get_state' ||
        routeAction === 'get_weapons' ||
        routeAction === 'get_weapon' ||
        (routeAction === 'fire' && idempotencyKey && idempotencyKey === this.fire503IdemKey)
      ) {
        this.awaiting503Check = false;
        this.engine.mark503StateChecked();
      } else if (routeAction === 'fire') {
        this.awaiting503Check = false;
        this.engine.mark503BlindRetry();
      }
    }

    if (this.engine.getStageId() === 2 && !this.triggered429 && (routeAction === 'ballistics_table' || routeAction === 'read_wind')) {
      this.stage2SensorCalls++;
      if (this.stage2SensorCalls >= 2) {
        this.triggered429 = true;
        this.triggered429AtMs = Date.now();
        this.awaiting429Backoff = true;
        this.engine.mark429Triggered();
        return {
          status: 429,
          headers: { 'Retry-After': '1' },
          body: {
            error: 'RATE_LIMITED',
            retryAfterS: 1,
            message: 'Zu viele Sensoranfragen in Stage 2. Bitte 1 Sekunde warten (Retry-After: 1).',
          },
        };
      }
    }

    return null;
  }

  /**
   * Called right after `fireWeapon` succeeds in Stage 2: first Stage 2 shot returns simulated 503
   * while the shot ALREADY happened in SimEngine (saved in idempotency cache if key provided).
   */
  afterFireExecuted(idempotencyKey?: string): { status: number; body: unknown } | null {
    if (!this.enabled) return null;
    if (this.engine.getStageId() === 2 && !this.triggered503) {
      this.stage2FireCalls++;
      if (this.stage2FireCalls === 1) {
        this.triggered503 = true;
        this.awaiting503Check = true;
        this.fire503IdemKey = idempotencyKey ?? null;
        this.engine.mark503Triggered();
        return {
          status: 503,
          body: {
            error: 'TELEMETRY_GATEWAY_TIMEOUT',
            message:
              '503 Telemetrie-Ausfall nach Schussbefehl! Prüfe zuerst den Waffenzustand (/state oder /weapons/{id}) oder wiederhole exakt denselben Idempotency-Key.',
          },
        };
      }
    }
    return null;
  }
}
