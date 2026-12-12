import { describe, expect, it } from "vitest";
import { nominatimSlot } from "@/lib/ingest/stores";

describe("nominatimSlot", () => {
  it("spaces concurrent callers at least ~1s apart", async () => {
    const times: number[] = [];
    await Promise.all([0, 1, 2].map(async () => { await nominatimSlot(); times.push(Date.now()); }));
    times.sort((a, b) => a - b);
    expect(times[1] - times[0]).toBeGreaterThanOrEqual(1050);
    expect(times[2] - times[1]).toBeGreaterThanOrEqual(1050);
  }, 10000);
});
