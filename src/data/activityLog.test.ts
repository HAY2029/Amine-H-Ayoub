import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { formatWeeklyReportText, getRecentActivity, logActivity, summarizeWeek } from "./activityLog";

describe("activityLog (per-child weekly log)", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-19T12:00:00"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("writes to the child-scoped key and stays separate from other children", () => {
    logActivity("ayahs", 3, "kid-1");
    logActivity("minutes", 5, "kid-2");

    const w1 = summarizeWeek(new Date("2026-11-19T12:00:00"), "kid-1");
    const w2 = summarizeWeek(new Date("2026-11-19T12:00:00"), "kid-2");

    expect(w1.totals.ayahs).toBe(3);
    expect(w1.totals.minutes).toBe(0);
    expect(w2.totals.ayahs).toBe(0);
    expect(w2.totals.minutes).toBe(5);
  });

  it("falls back to the legacy shared log for children with no own log yet", () => {
    localStorage.setItem(
      "mushaf:activityLog:v1",
      JSON.stringify({ "2026-11-19": { minutes: 12, ayahs: 4, games: 0, stars: 0 } }),
    );

    const week = summarizeWeek(new Date("2026-11-19T12:00:00"), "new-kid");
    expect(week.totals.minutes).toBe(12);
    expect(week.totals.ayahs).toBe(4);
  });

  it("includes stars and games totals in the weekly summary", () => {
    logActivity("stars", 15, "kid-1");
    logActivity("games", 10, "kid-1");
    const week = summarizeWeek(new Date("2026-11-19T12:00:00"), "kid-1");
    expect(week.totals.stars).toBe(15);
    expect(week.totals.games).toBe(10);
  });

  it("builds a shareable text report mentioning the child name", () => {
    logActivity("minutes", 30, "kid-1");
    logActivity("ayahs", 9, "kid-1");
    const text = formatWeeklyReportText("يوسف", "kid-1");
    expect(text).toContain("يوسف");
    expect(text).toContain("30");
    expect(text).toContain("9");
  });

  it("fills missing days with zeros", () => {
    logActivity("ayahs", 1, "kid-1");
    const days = getRecentActivity(7, new Date("2026-11-19T12:00:00"), "kid-1");
    expect(days).toHaveLength(7);
    expect(days[6].date).toBe("2026-11-19");
    expect(days[6].ayahs).toBe(1);
    expect(days[0].ayahs).toBe(0);
  });
});
