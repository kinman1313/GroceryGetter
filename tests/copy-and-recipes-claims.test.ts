import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { RECIPES } from "@/data/recipes";
import { SPONSORSHIP_POLICY } from "@/lib/legal";
import { PRO_TRIAL_DAYS } from "@/lib/auth/access";

const src = (p: string) => readFileSync(p, "utf8");

describe("recipe steps never hard-code a count that only fits the written serving size", () => {
  it("has no 'divide into 4 jars' or 'form 8 patties' style steps", () => {
    const COUNT = /\b(?:form|drop|roll into|divide into|make|shape into)\s+(?:about\s+)?\d+\s+(?:jars|patties|meatballs|biscuits|bites|wells|burgers|balls|cakes|burritos|sandwiches)\b(?!\s+per serving)/i;
    const hits = RECIPES.flatMap((r) => r.instructions.filter((s) => COUNT.test(s)).map((s) => `${r.id}: ${s}`));
    expect(hits).toEqual([]);
  });
  it("tells solo oats eaters one jar per serving", () => {
    const oats = RECIPES.find((r) => r.id === "overnight_oats")!;
    expect(oats.instructions.join(" ")).toMatch(/one jar per serving/);
  });
});

describe("what the pages promise", () => {
  it("the privacy summary does not say 'no ads' while sponsored products exist", () => {
    const privacy = src("src/app/privacy/page.tsx");
    expect(privacy).not.toMatch(/third-party ads/);
    expect(privacy).toContain("SPONSORSHIP_POLICY.privacyShort");
    expect(SPONSORSHIP_POLICY.privacyShort).toMatch(/Sponsored/);
    expect(SPONSORSHIP_POLICY.privacyShort).toMatch(/lowest-priced/);
  });
  it("signup explains the free trial and that no card is needed", () => {
    const signup = src("src/app/signup/page.tsx");
    expect(PRO_TRIAL_DAYS).toBe(28);
    expect(signup).toContain("PRO_TRIAL_DAYS");
    expect(signup).toMatch(/no card needed/i);
  });
  it("no page promises Pro pays for itself on the first trip", () => {
    for (const f of ["src/app/pricing/page.tsx", "src/components/UpgradeButton.tsx", "src/app/page.tsx"]) {
      expect(src(f), f).not.toMatch(/pays for itself|save far more than \$5|on the first trip/i);
    }
    expect(src("src/app/pricing/page.tsx")).toMatch(/can&apos;t guarantee what you will save/);
  });
  it("privacy says shared receipt scans may stay when others remain in the household", () => {
    const privacy = src("src/app/privacy/page.tsx");
    expect(privacy).toMatch(/If other people remain in your household when you delete your account, the household&apos;s receipt scans and share pages stay with them/);
    expect(privacy).not.toMatch(/until you delete the scan or your account/);
  });
  it("the sign-in form shows a way to recover a forgotten password", () => {
    const form = src("src/components/AuthForm.tsx");
    expect(form).toContain('data-testid="login-recovery"');
    expect(form).toMatch(/mailto:\$\{SUPPORT_EMAIL\}/);
  });
  it("the landing page only says 'no signup' where that is true, and labels the sign-up button as one", () => {
    const home = src("src/app/page.tsx");
    // The no-signup button really starts a guest session, with no account form in between.
    expect(home).toMatch(/HERO_CTA/);
    expect(src("src/lib/site.ts")).toMatch(/Show deals near me/);
    expect(src("src/components/GuestPrompts.tsx")).toMatch(/api<[^>]*>\("\/api\/auth\/guest", \{ method: "POST" \}\)/);
    expect(src("src/app/api/auth/guest/route.ts")).toMatch(/createGuest/);
    expect(src("src/components/MarketingNav.tsx")).toMatch(/HERO_CTA/);
    expect(home).toMatch(/href="\/pricing"[^>]*>[\s\S]*Compare plans/);
    expect(home).toMatch(/Free to use\. Pro is \$/);
    expect(home).not.toMatch(/Sign up free to see deals/);
    expect(home).not.toMatch(/Tuesday Night Pipeline|VIRAL RECEIPT|Your GroceryGetter saves you/);
    expect(home).toMatch(/7-day meal plan/);
    expect(home).toMatch(/Pro/);
    expect(src("src/components/ReceiptDemo.tsx")).toMatch(/Sample receipt/);
    expect(src("src/components/ReceiptDemo.tsx")).not.toMatch(/RECEIPT FLEX/);
  });
  it("pricing does not claim Pro is the most popular plan, and pantry stays on Free", () => {
    const pricing = src("src/app/pricing/page.tsx");
    expect(pricing).not.toMatch(/Most popular/);
    expect(pricing).toMatch(/Pantry memory/);
    expect(src("src/lib/services/billing.ts")).not.toMatch(/"Pantry memory and smart regeneration"/);
  });
  it("about and contact pages exist and do not invent a founder", () => {
    expect(src("src/app/about/page.tsx")).toMatch(/TODO\(owner\)/);
    expect(src("src/app/contact/page.tsx")).toMatch(/SUPPORT_EMAIL/);
    expect(src("src/app/about/page.tsx")).not.toMatch(/founded by|our founder/i);
  });
  it("the sign-up page tells a guest their pantry, plan and list come with them", () => {
    expect(src("src/app/signup/page.tsx")).toMatch(/pantry, meal plan and shopping list come with you/);
  });
});
