import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  saveAudioToCache: vi.fn(),
  isAudioCachedOffline: vi.fn(),
  isTauriOfflineAvailable: vi.fn(),
  saveAudioToTauriStorage: vi.fn(),
  validateAudioPayload: vi.fn((bytes: Uint8Array, cl?: string | null) => {
    if (!bytes || bytes.byteLength <= 1024) return false;
    const head = new TextDecoder().decode(bytes.subarray(0, 32)).trim().toLowerCase();
    if (head.startsWith("<!doctype") || head.startsWith("<html")) return false;
    return !cl || Number(cl) === bytes.byteLength;
  }),
  isAudioContentTypeValid: vi.fn((ct?: string | null) => {
    if (!ct) return true;
    const v = ct.toLowerCase();
    if (v.includes("text/html") || v.includes("application/json")) return false;
    return v.startsWith("audio/") || v.includes("octet-stream");
  }),
  registerSurahCanceler: vi.fn((_surah: number, _cancel: () => void) => () => {}),
  getSurahAudioCandidates: vi.fn((n: number) => [
    `https://huggingface.co/datasets/hammoualiyoucef20/quran-audio/resolve/main/${n}.mp3`,
    `https://ia803201.us.archive.org/34/items/quran-audio-files-for-kids/${n}.mp3`,
    `https://archive.org/download/quran-audio-files-for-kids/${n}.mp3`,
  ]),
  noteHfBytes: vi.fn(),
  getLiteMode: vi.fn(() => false),
  isTauriRuntime: vi.fn(() => false),
}));

vi.mock("./offlineAudioCache", () => ({
  isAudioCachedOffline: h.isAudioCachedOffline,
  isTauriOfflineAvailable: h.isTauriOfflineAvailable,
  isAudioContentTypeValid: h.isAudioContentTypeValid,
  saveAudioToCache: h.saveAudioToCache,
  saveAudioToTauriStorage: h.saveAudioToTauriStorage,
  validateAudioPayload: h.validateAudioPayload,
  registerSurahCanceler: h.registerSurahCanceler,
}));

vi.mock("./audioUrls", () => ({
  getSurahAudioCandidates: h.getSurahAudioCandidates,
}));

vi.mock("./hfQuota", () => ({ noteHfBytes: h.noteHfBytes }));
vi.mock("@/utils/gameFeel", () => ({ getLiteMode: h.getLiteMode }));
vi.mock("@/utils/tauriUtils", () => ({ isTauriRuntime: h.isTauriRuntime }));

function audioBytes(size = 4096, fill = 65): Uint8Array {
  const bytes = new Uint8Array(size);
  bytes.fill(fill);
  return bytes;
}

function okAudio(size = 4096): Response {
  return new Response(audioBytes(size), {
    status: 200,
    headers: { "Content-Type": "audio/mpeg", "Content-Length": String(size) },
  });
}

async function flush(times = 6): Promise<void> {
  for (let i = 0; i < times; i++) await Promise.resolve();
}

describe("downloadEngine", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    h.getLiteMode.mockReturnValue(false);
    h.isTauriRuntime.mockReturnValue(false);
    h.isAudioCachedOffline.mockResolvedValue(false);
    h.isTauriOfflineAvailable.mockResolvedValue(false);
    h.saveAudioToCache.mockResolvedValue(undefined);
    h.saveAudioToTauriStorage.mockResolvedValue("offline-audio/x.mp3");
    h.validateAudioPayload.mockImplementation((bytes: Uint8Array, cl?: string | null) => {
      if (!bytes || bytes.byteLength <= 1024) return false;
      const head = new TextDecoder().decode(bytes.subarray(0, 32)).trim().toLowerCase();
      if (head.startsWith("<!doctype") || head.startsWith("<html")) return false;
      return !cl || Number(cl) === bytes.byteLength;
    });
    h.isAudioContentTypeValid.mockImplementation((ct?: string | null) => {
      if (!ct) return true;
      const v = ct.toLowerCase();
      if (v.includes("text/html") || v.includes("application/json")) return false;
      return v.startsWith("audio/") || v.includes("octet-stream");
    });
    const { clearAllDownloadStates } = await import("./downloadState");
    clearAllDownloadStates();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("limits to 2 concurrent downloads and finishes isolated surah states", async () => {
    const resolvers: Array<() => void> = [];
    let inFlight = 0;
    let maxInFlight = 0;
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          inFlight++;
          maxInFlight = Math.max(maxInFlight, inFlight);
          resolvers.push(() => {
            inFlight--;
            resolve(okAudio());
          });
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const { runSurahDownload } = await import("./downloadEngine");
    const { getDownloadState, isSurahDownloading } = await import("./downloadState");

    const p1 = runSurahDownload({ surahNumber: 1 });
    const p2 = runSurahDownload({ surahNumber: 2 });
    const p3 = runSurahDownload({ surahNumber: 3 });

    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(maxInFlight).toBe(2);
    expect(getDownloadState(3)?.status).toBe("queued");
    expect(isSurahDownloading(1)).toBe(true);

    resolvers.shift()?.();
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(3);
    resolvers.shift()?.();
    await flush();
    resolvers.shift()?.();
    await Promise.all([p1, p2, p3]);

    expect(maxInFlight).toBe(2);
    expect(getDownloadState(1)?.status).toBe("done");
    expect(getDownloadState(2)?.status).toBe("done");
    expect(getDownloadState(3)?.status).toBe("done");
    expect(h.saveAudioToCache).toHaveBeenCalledTimes(3);
  });

  it("uses only 1 concurrent download in lite mode", async () => {
    h.getLiteMode.mockReturnValue(true);
    const resolvers: Array<() => void> = [];
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolvers.push(() => resolve(okAudio()));
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const { runSurahDownload } = await import("./downloadEngine");
    const p1 = runSurahDownload({ surahNumber: 10 });
    const p2 = runSurahDownload({ surahNumber: 11 });

    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    resolvers.shift()?.();
    await flush();
    resolvers.shift()?.();
    await Promise.all([p1, p2]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("moves to the next mirror on 404 without retrying", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(okAudio());
    vi.stubGlobal("fetch", fetchMock);

    const { runSurahDownload } = await import("./downloadEngine");
    await runSurahDownload({ surahNumber: 4 });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][0]).toContain("archive.org");
    expect(h.saveAudioToCache).toHaveBeenCalledTimes(1);
    expect(h.saveAudioToCache.mock.calls[0][0]).toContain("archive.org");
  });

  it("retries 500 three times with 1000/2000/4000ms delays then uses the next mirror", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes("huggingface.co")) return new Response(null, { status: 500 });
      return okAudio();
    });
    vi.stubGlobal("fetch", fetchMock);

    const { runSurahDownload } = await import("./downloadEngine");
    const run = runSurahDownload({ surahNumber: 5 });

    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(999);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(1999);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetchMock).toHaveBeenCalledTimes(3);

    await vi.advanceTimersByTimeAsync(3999);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(1);
    // المحاولة الرابعة (الأخيرة) ترجع 500 فتُتخطّى المرآة فوراً إلى المرآة التالية
    expect(fetchMock).toHaveBeenCalledTimes(5);
    expect(fetchMock.mock.calls[3][0]).toContain("huggingface.co");
    expect(fetchMock.mock.calls[4][0]).toContain("archive.org");

    await run;
    expect(h.saveAudioToCache).toHaveBeenCalledTimes(1);
  });

  it("rejects HTML and tiny payloads then uses the next mirror without retrying", async () => {
    const html = new TextEncoder().encode("<!DOCTYPE html><html><body>Error</body></html>");
    const tiny = audioBytes(100);
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(html, { status: 200, headers: { "Content-Type": "text/html", "Content-Length": String(html.byteLength) } }),
      )
      .mockResolvedValueOnce(
        new Response(tiny, { status: 200, headers: { "Content-Type": "audio/mpeg", "Content-Length": String(tiny.byteLength) } }),
      )
      .mockResolvedValueOnce(okAudio());
    vi.stubGlobal("fetch", fetchMock);

    const { runSurahDownload } = await import("./downloadEngine");
    await runSurahDownload({ surahNumber: 6 });

    // مرآتان × محاولة واحدة لكل منهما: HTML مرفوض بلا إعادة ثم الملف الصغير مرفوض بلا إعادة
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(h.saveAudioToCache).toHaveBeenCalledTimes(1);
  });

  it("keeps an existing local copy and skips downloading (resume)", async () => {
    h.isAudioCachedOffline.mockResolvedValue(true);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const { runSurahDownload } = await import("./downloadEngine");
    const { getDownloadState } = await import("./downloadState");

    await runSurahDownload({ surahNumber: 7 });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(getDownloadState(7)?.status).toBe("done");
    expect(getDownloadState(7)?.progress).toBe(100);
  });

  it("cancels a queued download without starting its fetch", async () => {
    const resolvers: Array<() => void> = [];
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolvers.push(() => resolve(okAudio()));
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const { runSurahDownload } = await import("./downloadEngine");
    const { getDownloadState } = await import("./downloadState");

    const p1 = runSurahDownload({ surahNumber: 20 });
    const p2 = runSurahDownload({ surahNumber: 21 });
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const controller = new AbortController();
    const p3 = runSurahDownload({ surahNumber: 22, signal: controller.signal });
    await flush();
    expect(getDownloadState(22)?.status).toBe("queued");

    controller.abort();
    await expect(p3).rejects.toMatchObject({ name: "AbortError" });
    expect(getDownloadState(22)).toBeUndefined();

    // إتمام الأوليين لا يشغّل الثالث الملغى
    resolvers.shift()?.();
    resolvers.shift()?.();
    await Promise.all([p1, p2]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(getDownloadState(22)).toBeUndefined();
  });
});
