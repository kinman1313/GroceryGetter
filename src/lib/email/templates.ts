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

export type DigestDealItem = {
  name: string;
  chainName: string;
  priceText: string;
  discountPct: number;
  unitPriceText: string | null;
};

/** Wednesday morning "New Ads Are Live" weekly digest featuring the shopper's steepest local deals. */
export function weeklyDealsDigestEmail(p: {
  to: string;
  name: string;
  locationLabel: string;
  chainsCount: number;
  heavyDealsCount: number;
  deals: DigestDealItem[];
  appUrl: string;
  unsubscribeUrl: string;
  oneClickUnsubscribeUrl: string;
}): Email {
  const first = p.name.trim().split(/\s+/)[0] || "there";
  const baseUrl = p.appUrl.replace(/\/$/, "");
  const planUrl = `${baseUrl}/app/plan`;
  const dealsUrl = `${baseUrl}/app/deals`;
  const settingsUrl = `${baseUrl}/app/settings#notifications`;
  const lead = p.deals[0];
  const leadPct = lead ? Math.round(lead.discountPct * 100) : 0;
  const subject = lead
    ? `New ads near ${p.locationLabel}: ${lead.name} (${leadPct}% off) + ${Math.max(0, p.heavyDealsCount - 1)} more deals`
    : `New weekly grocery ads are live near ${p.locationLabel}`;

  const textLines = [
    `Hi ${first},`,
    "",
    `Fresh weekly circulars are in for ${p.locationLabel} (${p.chainsCount} ${p.chainsCount === 1 ? "store" : "stores"} scanned · ${p.heavyDealsCount} items 20%+ below everyday prices).`,
    "",
    "Top discounts near you this week:",
    ...p.deals.map((d) => {
      const pct = Math.round(d.discountPct * 100);
      const unit = d.unitPriceText ? ` (${d.unitPriceText})` : "";
      return `• ${d.name} — ${d.priceText}${unit} · ${pct}% off at ${d.chainName}`;
    }),
    "",
    "Build this week's 7-day meal plan from these deals:",
    planUrl,
    "",
    "Or browse every local deal:",
    dealsUrl,
    "",
    `Prices come from retailers' published weekly ads and can change in store. Questions? Reply or write to ${SUPPORT_EMAIL}.`,
    "",
    `Manage email settings: ${settingsUrl}`,
    `Unsubscribe from weekly deal digests: ${p.unsubscribeUrl}`,
  ];

  const rowsHtml = p.deals
    .map((d) => {
      const pct = Math.round(d.discountPct * 100);
      return `<tr>
  <td style="padding:12px 0;border-bottom:1px dashed #d2c19d;vertical-align:top">
    <div style="font-size:15px;font-weight:700;color:#17241a;line-height:1.3">${escapeHtml(d.name)}</div>
    <div style="font-size:12px;color:#48584d;margin-top:3px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace">${escapeHtml(d.chainName)}${d.unitPriceText ? ` · ${escapeHtml(d.unitPriceText)}` : ""}</div>
  </td>
  <td style="padding:12px 0 12px 12px;border-bottom:1px dashed #d2c19d;text-align:right;white-space:nowrap;vertical-align:top">
    <div style="font-size:15px;font-weight:800;color:#17241a;font-family:ui-monospace,SFMono-Regular,Menlo,monospace">${escapeHtml(d.priceText)}</div>
    <div style="display:inline-block;margin-top:4px;padding:2px 7px;border-radius:6px;background:#cde0c8;color:#0d2b1a;font-size:11px;font-weight:700;font-family:ui-monospace,SFMono-Regular,Menlo,monospace">-${pct}%</div>
  </td>
</tr>`;
    })
    .join("");

  const html = `<!doctype html><html><body style="margin:0;padding:0;background:#f3ead4;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#17241a">
<div style="max-width:560px;margin:0 auto;padding:28px 16px">
  <div style="background:#fdfaf2;border:1px solid #b09768;border-radius:16px;overflow:hidden">
    <div style="height:6px;background:linear-gradient(90deg,#5e3820,#8d5934,#5e3820);border-top:2px solid #d4a13e"></div>
    <div style="background:#173825;color:#f8efd7;padding:20px 24px">
      <div style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;font-weight:700;letter-spacing:0.16em;text-transform:uppercase;color:#e7a82e">Wednesday Circular Ledger</div>
      <div style="font-size:22px;font-weight:800;margin-top:6px;line-height:1.25">New ads are live near ${escapeHtml(p.locationLabel)}</div>
      <div style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;color:#e8dcc0;margin-top:6px">${p.chainsCount} ${p.chainsCount === 1 ? "store" : "stores"} scanned · ${p.heavyDealsCount} items 20%+ below everyday</div>
    </div>
    <div style="padding:22px 24px">
      <p style="margin:0 0 14px;font-size:15px;line-height:1.5">Hi ${escapeHtml(first)}, here are the steepest discounts we found in this week&apos;s ads near you:</p>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;border-top:2px dashed #b09768">
        ${rowsHtml}
      </table>
      <div style="margin-top:24px;text-align:center">
        <a href="${escapeHtml(planUrl)}" style="display:inline-block;background:#e7a82e;color:#17241a;text-decoration:none;font-weight:800;font-size:15px;padding:13px 24px;border-radius:12px;border:1px solid #8d5934">Build this week&apos;s plan &rarr;</a>
      </div>
      <p style="margin:14px 0 0;text-align:center;font-size:13px">
        <a href="${escapeHtml(dealsUrl)}" style="color:#1d5735;font-weight:700;text-decoration:underline">Browse all ${p.heavyDealsCount} local deals</a>
      </p>
      <p style="margin:22px 0 0;padding-top:16px;border-top:1px dashed #d2c19d;font-size:12px;line-height:1.55;color:#48584d">
        Prices come from retailers&apos; published weekly ads and can change in store. Questions? Reply to this email or write to <a href="mailto:${escapeHtml(SUPPORT_EMAIL)}" style="color:#1d5735">${escapeHtml(SUPPORT_EMAIL)}</a>.
      </p>
    </div>
  </div>
  <p style="margin:16px 0 0;text-align:center;font-size:11px;line-height:1.6;color:#48584d;font-family:ui-monospace,SFMono-Regular,Menlo,monospace">
    GroceryGetter · <a href="${escapeHtml(settingsUrl)}" style="color:#1d5735">Email settings</a> · <a href="${escapeHtml(p.unsubscribeUrl)}" style="color:#1d5735">Unsubscribe</a>
  </p>
</div>
</body></html>`;

  return {
    to: p.to,
    subject,
    text: textLines.join("\n"),
    html,
    headers: {
      "List-Unsubscribe": `<${p.oneClickUnsubscribeUrl}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  };
}