import { env } from "@/lib/env";

export type Email = { to: string; subject: string; html: string; text: string; headers?: Record<string, string> };
export type SendResult = { sent: true; id: string } | { sent: false; reason: "disabled" };

export class EmailError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

/**
 * Sends one email through Resend's REST API. `idempotencyKey` makes a retry within 24h a no-op on
 * Resend's side, so a job that crashes after sending can't send twice. Without RESEND_API_KEY the
 * email is skipped (dev, previews), never faked as sent.
 */
export async function sendEmail(email: Email, idempotencyKey?: string): Promise<SendResult> {
  if (!env.email.enabled) return { sent: false, reason: "disabled" };
  const payload: Record<string, unknown> = {
    from: env.email.from,
    to: [email.to],
    reply_to: [env.email.replyTo],
    subject: email.subject,
    html: email.html,
    text: email.text,
  };
  if (email.headers && Object.keys(email.headers).length > 0) payload.headers = email.headers;

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.email.resendApiKey}`,
      "Content-Type": "application/json",
      ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey.slice(0, 256) } : {}),
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15000),
  });
  const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
  if (!res.ok || !body.id) throw new EmailError(res.status, `Resend ${res.status}: ${body.message ?? "send failed"}`);
  return { sent: true, id: body.id };
}

const ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ESC[c]);