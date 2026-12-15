import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const RL = { ratelimit: '"api";r=489;t=189', "ratelimit-policy": '"fixed window";"api";q=500;w=300' };

describe("Hugging Face quota tracking", () => {
  beforeEach(async () => {
    vi.resetModules();
    localStorage.clear();
    const mod = await import("./hfQuota");
    mod.resetHfQuotaStats();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("reads remaining, limit and reset from RateLimit headers", async () => {
    const { parseRateLimitHeaders } = await import("./hfQuota");
    const headers = new Headers(RL);
    const info = parseRateLimitHeaders((name) => headers.get(name));
    expect(info).toEqual({ remaining: 489, limit: 500, resetInSeconds: 189 });
  });

  it("keeps Hugging Face while the window has enough requests", async () => {
    const { noteHfResponse, hfQuotaExhausted, getRemainingRequests } = await import("./hfQuota");
    noteHfResponse(200, new Headers(RL));
    expect(getRemainingRequests()).toBe(489);
    expect(hfQuotaExhausted()).toBe(false);
  });

  it("switches to Archive when the remaining requests are not enough", async () => {
    const { noteHfResponse, hfQuotaExhausted, getHfQuotaReason } = await import("./hfQuota");
    noteHfResponse(200, new Headers({ ratelimit: '"api";r=1;t=120', "ratelimit-policy": '"fixed window";"api";q=500;w=300' }));
    expect(hfQuotaExhausted()).toBe(true);
    expect(getHfQuotaReason()).toBe("requests");
  });

  it("returns to Hugging Face after the window resets", async () => {
    const now = Date.now();
    const spy = vi.spyOn(Date, "now").mockReturnValue(now);
    const { noteHfResponse, hfQuotaExhausted } = await import("./hfQuota");
    noteHfResponse(200, new Headers({ ratelimit: '"api";r=0;t=60', "ratelimit-policy": '"fixed window";"api";q=500;w=300' }));
    expect(hfQuotaExhausted()).toBe(true);
    spy.mockReturnValue(now + 61_000);
    expect(hfQuotaExhausted()).toBe(false);
  });

  it("blocks Hugging Face after HTTP 429 until the reset time", async () => {
    const now = Date.now();
    const spy = vi.spyOn(Date, "now").mockReturnValue(now);
    const { noteHfResponse, hfQuotaExhausted, getHfQuotaReason } = await import("./hfQuota");
    noteHfResponse(429, new Headers({ ratelimit: '"api";r=0;t=30' }));
    expect(hfQuotaExhausted()).toBe(true);
    expect(getHfQuotaReason()).toBe("rate-limit");
    spy.mockReturnValue(now + 31_000);
    expect(hfQuotaExhausted()).toBe(false);
  });

  it("switches to Archive when the daily byte budget is used", async () => {
    const { noteHfBytes, hfQuotaExhausted, getHfQuotaReason, HF_DAILY_BYTES_BUDGET } = await import("./hfQuota");
    noteHfBytes(HF_DAILY_BYTES_BUDGET);
    expect(hfQuotaExhausted()).toBe(true);
    expect(getHfQuotaReason()).toBe("daily-budget");
  });

  it("stores and clears the token on this device only", async () => {
    const { setHfToken, getHfToken, clearHfToken, hfQuotaExhausted, noteHfResponse } = await import("./hfQuota");
    setHfToken("hf_test_123");
    expect(getHfToken()).toBe("hf_test_123");
    // المفتاح المرفوض لا يوقف الصوت: نكمل كزائر.
    noteHfResponse(401);
    expect(hfQuotaExhausted()).toBe(false);
    clearHfToken();
    expect(getHfToken()).toBe("");
  });
});
