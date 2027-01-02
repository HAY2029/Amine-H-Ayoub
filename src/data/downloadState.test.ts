import { describe, expect, it } from "vitest";
import {
  clearAllDownloadStates,
  clearSurahDownloadState,
  downloadingMap,
  getDownloadState,
  isSurahDownloading,
  setSurahDownloadState,
  updateSurahDownloadProgress,
} from "./downloadState";

describe("downloadState per-surah isolation", () => {
  it("isolates Surah 36 (Yaseen) progress from Surah 38 and Surah 39", () => {
    clearAllDownloadStates();

    updateSurahDownloadProgress(36, 42);
    expect(isSurahDownloading(36)).toBe(true);
    expect(getDownloadState(36)?.progress).toBe(42);
    expect(isSurahDownloading(38)).toBe(false);
    expect(isSurahDownloading(39)).toBe(false);
    expect(downloadingMap[38]).toBeUndefined();
    expect(downloadingMap[39]).toBeUndefined();

    // Completing or clearing Surah 36 does not reset Surah 39
    updateSurahDownloadProgress(39, 15);
    setSurahDownloadState(36, { status: "done", progress: 100 });
    expect(isSurahDownloading(36)).toBe(false);
    expect(getDownloadState(36)?.status).toBe("done");
    expect(isSurahDownloading(39)).toBe(true);
    expect(getDownloadState(39)?.progress).toBe(15);

    clearSurahDownloadState(36);
    expect(getDownloadState(36)).toBeUndefined();
    expect(getDownloadState(39)?.progress).toBe(15);
    clearAllDownloadStates();
  });

  it("treats queued as downloading and isolates two concurrent surahs", () => {
    clearAllDownloadStates();

    setSurahDownloadState(1, { status: "queued", progress: 0, completed: 0, total: 1 });
    updateSurahDownloadProgress(2, 55, { completed: 0, total: 1 });

    expect(isSurahDownloading(1)).toBe(true);
    expect(isSurahDownloading(2)).toBe(true);
    expect(getDownloadState(1)?.status).toBe("queued");
    expect(getDownloadState(2)?.progress).toBe(55);
    expect(getDownloadState(2)?.total).toBe(1);

    setSurahDownloadState(1, { status: "done", progress: 100, completed: 1, total: 1 });
    expect(isSurahDownloading(1)).toBe(false);
    expect(getDownloadState(2)?.status).toBe("downloading");
    expect(getDownloadState(2)?.progress).toBe(55);

    setSurahDownloadState(2, { status: "error", progress: 0, error: "boom" });
    expect(getDownloadState(1)?.status).toBe("done");
    expect(getDownloadState(2)?.status).toBe("error");
    clearAllDownloadStates();
  });
});
