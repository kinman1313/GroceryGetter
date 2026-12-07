import { afterEach, describe, expect, it, vi } from "vitest";
import { billingMode } from "@/lib/services/billing";

afterEach(() => vi.unstubAllEnvs());
const set = (e: Record<string, string>) => {
  for (const k of ["STRIPE_SECRET_KEY", "STRIPE_PRICE_ID_PRO_MONTHLY", "VERCEL_ENV", "BILLING_SANDBOX"]) vi.stubEnv(k, "");
  for (const [k, v] of Object.entries(e)) vi.stubEnv(k, v);
};

describe("billingMode", () => {
  it("never gives free upgrades on Vercel production without Stripe", () => {
    set({ VERCEL_ENV: "production" });
    expect(billingMode()).toBe("off");
  });
  it("uses Stripe whenever keys are set", () => {
    set({ VERCEL_ENV: "production", STRIPE_SECRET_KEY: "sk_test_x", STRIPE_PRICE_ID_PRO_MONTHLY: "price_x" });
    expect(billingMode()).toBe("stripe");
  });
  it("keeps sandbox for local dev and previews", () => {
    set({});
    expect(billingMode()).toBe("sandbox");
    set({ VERCEL_ENV: "preview" });
    expect(billingMode()).toBe("sandbox");
  });
  it("respects an explicit BILLING_SANDBOX flag", () => {
    set({ VERCEL_ENV: "production", BILLING_SANDBOX: "1" });
    expect(billingMode()).toBe("sandbox");
    set({ BILLING_SANDBOX: "0" });
    expect(billingMode()).toBe("off");
  });
});
