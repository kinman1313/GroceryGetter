export class ApiError extends Error {
  constructor(public status: number, message: string, public data?: Record<string, unknown>) { super(message); }
}

/** Fetch helper for client components: JSON in/out, throws ApiError with the server's message. */
export async function api<T = unknown>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json: payload, ...rest } = init;
  const res = await fetch(path, {
    ...rest,
    headers: { ...(payload !== undefined ? { "content-type": "application/json" } : {}), ...(rest.headers || {}) },
    body: payload !== undefined ? JSON.stringify(payload) : rest.body,
    credentials: "same-origin",
  });
  const text = await res.text();
  let data: unknown = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { error: text }; }
  if (!res.ok) {
    const d = (data ?? {}) as Record<string, unknown>;
    throw new ApiError(res.status, String(d.error ?? res.statusText), d);
  }
  return data as T;
}

export const fmtMoney = (cents: number | null | undefined) => (cents == null ? "—" : `$${(cents / 100).toFixed(2)}`);
/** Servings for display: "2", "2.5", "3.25". */
export const fmtServings = (n: number) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100));
/** Portion multiplier for display: "1¼×". */
export const fmtPortion = (portion: number) => {
  const whole = Math.floor(portion + 1e-9);
  return `${whole}${["", "¼", "½", "¾"][Math.round((portion - whole) * 4)] ?? ""}×`;
};
export const fmtPercent = (p: number | null | undefined, digits = 0) => (p == null ? "—" : `${Math.round(p * 100 * 10 ** digits) / 10 ** digits}%`);
export const timeAgo = (t: number | null | undefined) => {
  if (!t) return "never";
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 90) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
};
