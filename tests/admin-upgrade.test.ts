import { describe, expect, it } from "vitest";
import { adminUpgradePatch } from "@/lib/auth";

const base = { email: "Owner@Example.com", role: "user" as const, plan: "free" as const, planSource: "none" as const, planCancelAt: null };

describe("adminUpgradePatch", () => {
  it("upgrades a listed account that signed up as free", () => {
    expect(adminUpgradePatch(base, ["owner@example.com"])).toEqual({ role: "admin", plan: "pro", planSource: "admin", planCancelAt: null, planRenewsAt: null });
  });
  it("leaves unlisted accounts alone", () => {
    expect(adminUpgradePatch(base, ["someone@else.com"])).toBeNull();
  });
  it("is a no-op once the account is already admin + Pro", () => {
    expect(adminUpgradePatch({ ...base, role: "admin", plan: "pro", planSource: "admin" }, ["owner@example.com"])).toBeNull();
  });
  it("replaces a cancelled Stripe plan with the admin plan", () => {
    expect(adminUpgradePatch({ ...base, role: "admin", plan: "pro", planSource: "stripe", planCancelAt: 1 }, ["owner@example.com"])).not.toBeNull();
  });
});
