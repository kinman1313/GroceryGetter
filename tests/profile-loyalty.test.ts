import { describe, it, expect } from "vitest";
import { cleanName, parseAvatarDataUrl, sniffImage, avatarUrl, AVATAR_MAX_BYTES } from "@/lib/services/account";
import { encryptField, decryptField } from "@/lib/crypto";
import { normalizeCardNumber, couponPageFor, LOYALTY_CHAINS, programFor } from "@/lib/loyalty";

// Smallest valid files of each type (signatures are what matter to the sniffer).
const PNG_1PX = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const JPEG_HEAD = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]).toString("base64");
const WEBP_HEAD = Buffer.concat([Buffer.from("RIFF"), Buffer.from([0x1a, 0, 0, 0]), Buffer.from("WEBPVP8 ")]).toString("base64");

describe("profile name", () => {
  it("trims and collapses whitespace", () => expect(cleanName("  Kevin   Inman \n")).toBe("Kevin Inman"));
  it("keeps accents and apostrophes", () => expect(cleanName("Zoë O'Brien-Núñez")).toBe("Zoë O'Brien-Núñez"));
  it("rejects empty, too long, and markup", () => {
    expect(() => cleanName("   ")).toThrow(/empty/);
    expect(() => cleanName("x".repeat(61))).toThrow(/under 60/);
    expect(() => cleanName("<script>")).toThrow(/characters/);
  });
});

describe("profile photo", () => {
  it("accepts real PNG, JPEG and WebP data", () => {
    expect(parseAvatarDataUrl(`data:image/png;base64,${PNG_1PX}`).mime).toBe("image/png");
    expect(parseAvatarDataUrl(`data:image/jpeg;base64,${JPEG_HEAD}`).mime).toBe("image/jpeg");
    expect(parseAvatarDataUrl(`data:image/webp;base64,${WEBP_HEAD}`).mime).toBe("image/webp");
  });
  it("rejects a file whose bytes don't match its declared type", () => {
    expect(() => parseAvatarDataUrl(`data:image/jpeg;base64,${PNG_1PX}`)).toThrow(/valid/);
    expect(() => parseAvatarDataUrl(`data:image/png;base64,${Buffer.from("<svg onload=alert(1)>").toString("base64")}`)).toThrow(/valid/);
  });
  it("rejects SVG, GIF, non-data URLs and oversize images", () => {
    expect(() => parseAvatarDataUrl(`data:image/svg+xml;base64,${Buffer.from("<svg/>").toString("base64")}`)).toThrow(/JPEG, PNG or WebP/);
    expect(() => parseAvatarDataUrl("https://example.com/me.jpg")).toThrow(/JPEG, PNG or WebP/);
    const big = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(AVATAR_MAX_BYTES)]).toString("base64");
    expect(() => parseAvatarDataUrl(`data:image/jpeg;base64,${big}`)).toThrow(/too large/);
  });
  it("sniffs by signature only", () => {
    expect(sniffImage(new Uint8Array([0x47, 0x49, 0x46, 0x38]))).toBeNull();
    expect(sniffImage(new Uint8Array([]))).toBeNull();
  });
  it("versions the photo URL so a new upload shows immediately", () => {
    expect(avatarUrl("u1", 123)).toBe("/api/avatar/u1?v=123");
    expect(avatarUrl("u1", null)).toBeNull();
  });
});

describe("loyalty card encryption", () => {
  const secret = "test-secret-test-secret-test-secret-123";
  it("round-trips and never stores the number in clear", () => {
    const enc = encryptField("41234567890", "loyalty-card", secret);
    expect(enc).not.toContain("41234567890");
    expect(decryptField(enc, "loyalty-card", secret)).toBe("41234567890");
  });
  it("uses a fresh IV each time", () => {
    expect(encryptField("1234", "loyalty-card", secret)).not.toBe(encryptField("1234", "loyalty-card", secret));
  });
  it("fails closed on a wrong secret, wrong purpose or tampering", () => {
    const enc = encryptField("41234567890", "loyalty-card", secret);
    expect(decryptField(enc, "loyalty-card", secret + "x")).toBeNull();
    expect(decryptField(enc, "other", secret)).toBeNull();
    const raw = Buffer.from(enc.slice(3), "base64"); raw[raw.length - 1] ^= 1;
    expect(decryptField(`v1:${raw.toString("base64")}`, "loyalty-card", secret)).toBeNull();
    expect(decryptField("garbage", "loyalty-card", secret)).toBeNull();
  });
});

describe("loyalty card numbers", () => {
  it("strips spaces, dashes and a +1 country code", () => {
    expect(normalizeCardNumber("4 1234 5678-90")).toBe("41234567890");
    expect(normalizeCardNumber("(312) 555-0199")).toBe("3125550199");
    expect(normalizeCardNumber("+1 312 555 0199")).toBe("3125550199");
    expect(normalizeCardNumber("ab12cd")).toBe("AB12CD");
  });
  it("rejects too short, too long and symbols", () => {
    expect(normalizeCardNumber("123")).toBeNull();
    expect(normalizeCardNumber("1".repeat(41))).toBeNull();
    expect(normalizeCardNumber("1234;DROP")).toBeNull();
  });
});

describe("store coupon pages", () => {
  it("links Kroger and Albertsons banners to their own sites", () => {
    expect(couponPageFor("kroger")).toBe("https://www.kroger.com/savings/cl/coupons/");
    expect(couponPageFor("marianos")).toBe("https://www.marianos.com/savings/cl/coupons/");
    expect(couponPageFor("jewel_osco")).toBe("https://www.jewelosco.com/loyalty/coupons-deals");
    expect(couponPageFor("safeway")).toBe("https://www.safeway.com/loyalty/coupons-deals");
  });
  it("has no link for stores without digital coupons", () => {
    expect(couponPageFor("aldi")).toBeNull();
    expect(couponPageFor("trader_joes")).toBeNull();
  });
  it("offers every chain that has a program, sorted by name", () => {
    expect(LOYALTY_CHAINS.length).toBeGreaterThan(30);
    expect(LOYALTY_CHAINS.every((c) => c.program)).toBe(true);
    expect(LOYALTY_CHAINS.map((c) => c.name)).toEqual([...LOYALTY_CHAINS.map((c) => c.name)].sort((a, b) => a.localeCompare(b)));
    expect(LOYALTY_CHAINS.some((c) => c.slug === "aldi")).toBe(false);
    expect(programFor("kroger")).toBe("Kroger Plus Card");
  });
});
