import { escapeHtml, type Email } from "./index";
import { PRO_PRICE_CENTS, PRO_YEARLY_LABEL } from "@/lib/pricing";
import { SUPPORT_EMAIL } from "@/lib/legal";

const dollars = (cents: number) => `$${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`;

/** "Your Pro trial ends in N days": no card is on file, so nothing is charged unless they choose to subscribe. */
export function trialEndingEmail(p: { to: string; name: string; daysLeft: number; endsAt: number; appUrl: string; yearly: boolean }): Email {
  const first = p.name.trim().split(/\s+/)[0] || "there";
  const when = p.daysLeft <= 1 ? "tomorrow" : `in ${p.daysLeft} days`;
  const date = new Date(p.endsAt).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "America/Chicago" });
  const pricing = `${p.appUrl}/pricing`;
  const price = `${dollars(PRO_PRICE_CENTS)}/month${p.yearly ? ` or ${PRO_YEARLY_LABEL}/year` : ""}`;
  const subject = `Your GroceryGetter Pro trial ends ${when}`;
  const text = [
    `Hi ${first},`,
    "",
    `Your free GroceryGetter Pro trial ends ${when} (${date}).`,
    "",
    "We never asked for a card, so you won't be charged. When the trial ends your account moves to the free plan: you keep this week's deals, your shopping list, pantry and household.",
    "",
    `To keep your weekly meal plan built from the sales, macro tracking, the aisle-by-aisle list and cart handoff, go Pro for ${price}:`,
    pricing,
    "",
    `Questions? Just reply, or write to ${SUPPORT_EMAIL}.`,
    "",
    "GroceryGetter",
  ].join("\n");
  const html = `<!doctype html><html><body style="margin:0;background:#f6f7f2;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#1d2a22">
<div style="max-width:520px;margin:0 auto;padding:32px 24px">
<p style="font-size:20px;font-weight:700;margin:0 0 16px">Your Pro trial ends ${escapeHtml(when)}</p>
<p style="margin:0 0 12px">Hi ${escapeHtml(first)},</p>
<p style="margin:0 0 12px">Your free GroceryGetter Pro trial ends on <b>${escapeHtml(date)}</b>.</p>
<p style="margin:0 0 12px">We never asked for a card, so you won't be charged. After the trial your account moves to the free plan: you keep this week's deals, your shopping list, pantry and household.</p>
<p style="margin:0 0 20px">To keep your weekly meal plan built from the sales, macro tracking, the aisle-by-aisle list and cart handoff, go Pro for ${escapeHtml(price)}.</p>
<p style="margin:0 0 24px"><a href="${escapeHtml(pricing)}" style="display:inline-block;background:#1d7759;color:#fff;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:10px">Keep Pro</a></p>
<p style="margin:0;font-size:13px;color:#5b6b60">Questions? Just reply, or write to <a href="mailto:${escapeHtml(SUPPORT_EMAIL)}" style="color:#1d7759">${escapeHtml(SUPPORT_EMAIL)}</a>.</p>
</div></body></html>`;
  return { to: p.to, subject, text, html };
}

/** The password reset link. It works once and expires; if the person did not ask, nothing needs doing. */
export function passwordResetEmail(p: { to: string; name: string; link: string; minutes: number }): Email {
  const first = p.name.trim().split(/\s+/)[0] || "there";
  const subject = "Reset your GroceryGetter password";
  const text = [
    `Hi ${first},`,
    "",
    `Someone asked to reset the password for your GroceryGetter account. To choose a new one, open this link within ${p.minutes} minutes. It works once:`,
    p.link,
    "",
    "If you didn't ask for this, ignore this email. Your password has not changed and nobody can use the link without this email.",
    "",
    `Questions? Write to ${SUPPORT_EMAIL}.`,
    "",
    "GroceryGetter",
  ].join("\n");
  const html = `<!doctype html><html><body style="margin:0;background:#f6f7f2;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#1d2a22">
<div style="max-width:520px;margin:0 auto;padding:32px 24px">
<p style="font-size:20px;font-weight:700;margin:0 0 16px">Reset your password</p>
<p style="margin:0 0 12px">Hi ${escapeHtml(first)},</p>
<p style="margin:0 0 20px">Someone asked to reset the password for your GroceryGetter account. The link below works once and expires in ${p.minutes} minutes.</p>
<p style="margin:0 0 24px"><a href="${escapeHtml(p.link)}" style="display:inline-block;background:#1d7759;color:#fff;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:10px">Choose a new password</a></p>
<p style="margin:0 0 12px;font-size:13px;color:#5b6b60">If you didn't ask for this, ignore this email. Your password has not changed.</p>
<p style="margin:0;font-size:13px;color:#5b6b60">Questions? Write to <a href="mailto:${escapeHtml(SUPPORT_EMAIL)}" style="color:#1d7759">${escapeHtml(SUPPORT_EMAIL)}</a>.</p>
</div></body></html>`;
  return { to: p.to, subject, text, html };
}
