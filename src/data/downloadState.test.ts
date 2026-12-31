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
    setSurahDownloadState(36, { status: "completed", progress: 100 });
    expect(isSurahDownloading(36)).toBe(false);
    expect(getDownloadState(36)?.status).toBe("completed");
    expect(isSurahDownloading(39)).toBe(true);
    expect(getDownloadState(39)?.progress).toBe(15);

    clearSurahDownloadState(36);
    expect(getDownloadState(36)).toBeUndefined();
    expect(getDownloadState(39)?.progress).toBe(15);
    clearAllDownloadStates();
  });
});
