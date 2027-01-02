/**
 * تنزيل المحتوى الصوتي إلى الجهاز للعمل دون إنترنت.
 * التحميل الفعلي يتم عبر محرك التحميل downloadEngine (طابور + إعادات + مرايا + تخزين Tauri/الويب).
 */
import { getAllSurahs } from "./quranData";
import { getSurahAudioCandidates } from "./audioUrls";
import { runSurahDownload, type SurahDownloadProgress } from "./downloadEngine";

export type { SurahDownloadProgress } from "./downloadEngine";

const DONE_KEY = "mushaf:offlineDownloaded";

export interface AssetDownloadItem {
  type: "audio" | "page";
  url: string;
  surahNumber?: number;
}

/** Explicit, durable single-Surah download through the shared download engine. */
export async function downloadSurahOffline(
  surahNumber: number,
  preferredUrl?: string,
  onProgress?: (progress: SurahDownloadProgress) => void,
  signal?: AbortSignal,
): Promise<void> {
  return runSurahDownload({ surahNumber, preferredUrl, onProgress, signal });
}

export const collectAssets = (): AssetDownloadItem[] => {
  const items: AssetDownloadItem[] = [];
  const surahs = getAllSurahs();
  for (const s of surahs) {
    items.push({
      type: "audio",
      url: getSurahAudioCandidates(s.number)[0],
      surahNumber: s.number,
    });
  }
  // ملاحظة: نُحمّل الملفات الصوتية فقط — صور صفحات المصحف مُستبعدة حالياً
  return items;
};

export const isDownloaded = (): boolean => {
  try { return !!localStorage.getItem(DONE_KEY); } catch { return false; }
};

/** ينزّل التلاوات الصوتية ويحفظها في الكاش وIndexedDB وقرص Tauri للعمل التام دون إنترنت */
export const downloadEverything = async (
  onProgress?: (done: number, total: number) => void,
  signal?: AbortSignal,
): Promise<{ ok: number; fail: number; total: number; aborted?: boolean }> => {
  const items = collectAssets();
  let done = 0, ok = 0, fail = 0;

  for (const item of items) {
    if (signal?.aborted) break;
    try {
      await downloadSurahOffline(item.surahNumber!, item.url, undefined, signal);
      ok++;
    } catch (error) {
      if (signal?.aborted) break;
      fail++;
    }
    done++;
    onProgress?.(done, items.length);
  }

  if (ok > 0) {
    try { localStorage.setItem(DONE_KEY, new Date().toISOString()); } catch { /* ignore */ }
  }
  return { ok, fail, total: items.length, aborted: signal?.aborted };
};
