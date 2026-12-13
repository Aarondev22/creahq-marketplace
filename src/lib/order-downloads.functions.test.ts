import { afterEach, describe, expect, it, vi } from "vitest";
import { createSignedDownloadUrl, isSubscriptionDownloadActive } from "@/lib/order-downloads.functions";

describe("createSignedDownloadUrl", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("creates a fresh five-minute link when the previous link has expired", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-06T10:00:00.000Z"));
    const sign = vi.fn(async (_path: string, ttl: number, _options: { download: string }) => ({
      data: { signedUrl: `https://downloads.example/file?expires=${Date.now() + ttl * 1000}` },
      error: null,
    }));

    const firstUrl = await createSignedDownloadUrl(sign, "seller/listing/file.zip", "file.zip");
    const firstExpiry = Number(new URL(firstUrl).searchParams.get("expires"));
    vi.setSystemTime(new Date(Date.now() + 301_000));

    const secondUrl = await createSignedDownloadUrl(sign, "seller/listing/file.zip", "file.zip");
    const secondExpiry = Number(new URL(secondUrl).searchParams.get("expires"));

    expect(sign).toHaveBeenCalledTimes(2);
    expect(sign).toHaveBeenNthCalledWith(2, "seller/listing/file.zip", 300, { download: "file.zip" });
    expect(secondUrl).not.toBe(firstUrl);
    expect(secondExpiry).toBeGreaterThan(Date.now());
    expect(firstExpiry).toBeLessThan(Date.now());
  });
});

describe("Abo-Download-Zugriff", () => {
  const now = Date.parse("2026-01-01T00:00:00.000Z");
  it("allows paid access only during an active subscription period", () => {
    expect(isSubscriptionDownloadActive("active", "2026-01-02T00:00:00.000Z", now)).toBe(true);
    expect(isSubscriptionDownloadActive("canceled", "2026-01-02T00:00:00.000Z", now)).toBe(false);
    expect(isSubscriptionDownloadActive("active", "2025-12-31T23:59:59.000Z", now)).toBe(false);
    expect(isSubscriptionDownloadActive("active", null, now)).toBe(false);
  });
});
