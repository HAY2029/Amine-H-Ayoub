import { afterEach, describe, expect, it, vi } from "vitest";
import { normalizeWhatsAppUrl, openExternalLink } from "./tauriUtils";

describe("normalizeWhatsAppUrl", () => {
  it("normalizes raw phone numbers with spaces, plus and 00 prefix", () => {
    expect(normalizeWhatsAppUrl("+213 555 12 34 56")).toBe("https://wa.me/213555123456");
    expect(normalizeWhatsAppUrl("00213555123456")).toBe("https://wa.me/213555123456");
    expect(normalizeWhatsAppUrl("213555123456")).toBe("https://wa.me/213555123456");
  });

  it("does not add a country code to a local number that starts with 0", () => {
    expect(normalizeWhatsAppUrl("0555123456")).toBe("https://wa.me/0555123456");
  });

  it("keeps text from whatsapp:// links and wa.me links", () => {
    expect(normalizeWhatsAppUrl("whatsapp://send?phone=+213555123456&text=مرحبا")).toBe(
      "https://wa.me/213555123456?text=%D9%85%D8%B1%D8%AD%D8%A8%D8%A7",
    );
    expect(normalizeWhatsAppUrl("https://wa.me/213555123456?text=hi")).toBe(
      "https://wa.me/213555123456?text=hi",
    );
    expect(normalizeWhatsAppUrl("https://api.whatsapp.com/send?phone=213555123456")).toBe(
      "https://wa.me/213555123456",
    );
    expect(normalizeWhatsAppUrl("https://wa.me/?text=hello")).toBe("https://wa.me/?text=hello");
  });

  it("returns other external links unchanged and empty input as empty", () => {
    expect(normalizeWhatsAppUrl("https://example.com/page?a=1")).toBe("https://example.com/page?a=1");
    expect(normalizeWhatsAppUrl("   ")).toBe("");
  });
});

describe("openExternalLink (web runtime)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("hands the link to window.open and returns true even when it returns null", async () => {
    const openSpy = vi.spyOn(window, "open").mockReturnValue(null);
    await expect(openExternalLink("https://example.com")).resolves.toBe(true);
    expect(openSpy).toHaveBeenCalledWith("https://example.com", "_blank", "noopener,noreferrer");
  });

  it("returns false for an empty link", async () => {
    await expect(openExternalLink("   ")).resolves.toBe(false);
  });

  it("copies the link and returns false when window.open throws", async () => {
    vi.spyOn(window, "open").mockImplementation(() => {
      throw new Error("blocked");
    });
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    await expect(openExternalLink("https://example.com/x")).resolves.toBe(false);
    expect(writeText).toHaveBeenCalledWith("https://example.com/x");
  });
});
