/** Small fetch wrapper with timeout, identification and JSON parsing used by all ingestion sources. */
export const USER_AGENT = "GroceryGetter/1.0 (+https://github.com/kinman1313/grocerygetter; grocery deal aggregator)";

export class HttpError extends Error {
  constructor(public status: number, public url: string, message?: string) {
    super(message || `HTTP ${status} for ${url}`);
  }
}

export async function fetchJson<T>(url: string, init: RequestInit & { timeoutMs?: number; retries?: number } = {}): Promise<T> {
  const { timeoutMs = 15000, retries = 1, ...rest } = init;
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        ...rest,
        headers: { accept: "application/json", "user-agent": USER_AGENT, ...(rest.headers || {}) },
        signal: AbortSignal.timeout(timeoutMs),
        cache: "no-store",
      });
      if (!res.ok) {
        if (res.status >= 500 || res.status === 429) throw new HttpError(res.status, url);
        throw new HttpError(res.status, url, `HTTP ${res.status} for ${url}: ${(await res.text()).slice(0, 200)}`);
      }
      const text = await res.text();
      try {
        return JSON.parse(text) as T;
      } catch {
        throw new HttpError(res.status, url, `Non-JSON response from ${url}: ${text.slice(0, 80)}`);
      }
    } catch (e) {
      lastErr = e;
      const retryable = e instanceof HttpError ? e.status >= 500 || e.status === 429 : true;
      if (!retryable || attempt === retries) break;
      await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
    }
  }
  throw lastErr;
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Run async mappers with bounded concurrency, preserving order. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return out;
}
