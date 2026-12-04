export interface ApiResponse<T = unknown> {
  status: number;
  headers: Headers;
  data: T;
}

export class RangeApiClient {
  constructor(
    readonly baseUrl: string,
    readonly runId: string,
    readonly agentToken: string,
  ) {}

  async request<T = unknown>(
    method: string,
    path: string,
    body?: unknown,
    extraHeaders?: Record<string, string>,
  ): Promise<ApiResponse<T>> {
    const url = `${this.baseUrl}/v1/runs/${this.runId}${path}`;
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.agentToken}`,
      ...extraHeaders,
    };
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    const res = await fetch(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let data: unknown = text;
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      // keep raw text
    }
    return { status: res.status, headers: res.headers, data: data as T };
  }

  async safeGet<T = unknown>(path: string): Promise<T> {
    const res = await this.request<T>('GET', path);
    if (res.status === 429) {
      const retryAfter = Number(res.headers.get('retry-after') ?? 1);
      await sleep(Math.max(1000, retryAfter * 1000 + 50));
      const retry = await this.request<T>('GET', path);
      if (retry.status >= 400) {
        throw new Error(`GET ${path} failed after 429: ${retry.status} ${JSON.stringify(retry.data)}`);
      }
      return retry.data;
    }
    if (res.status >= 400) {
      throw new Error(`GET ${path} failed: ${res.status} ${JSON.stringify(res.data)}`);
    }
    return res.data;
  }

  async safePost<T = unknown>(path: string, body?: unknown, extraHeaders?: Record<string, string>): Promise<T> {
    const res = await this.request<T>('POST', path, body, extraHeaders);
    if (res.status === 429) {
      const retryAfter = Number(res.headers.get('retry-after') ?? 1);
      await sleep(Math.max(1000, retryAfter * 1000 + 50));
      const retry = await this.request<T>('POST', path, body, extraHeaders);
      if (retry.status >= 400) {
        throw new Error(`POST ${path} failed after 429: ${retry.status} ${JSON.stringify(retry.data)}`);
      }
      return retry.data;
    }
    if (res.status >= 400) {
      throw new Error(`POST ${path} failed: ${res.status} ${JSON.stringify(res.data)}`);
    }
    return res.data;
  }

  async safePut<T = unknown>(path: string, body?: unknown): Promise<T> {
    const res = await this.request<T>('PUT', path, body);
    if (res.status >= 400) {
      throw new Error(`PUT ${path} failed: ${res.status} ${JSON.stringify(res.data)}`);
    }
    return res.data;
  }
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
