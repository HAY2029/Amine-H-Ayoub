/**
 * حالة تحميل السور لكل سورة على حدة.
 * لا تُستخدم حالة عامة واحدة حتى لا يظهر مؤشر تحميل سورة على سورة أخرى.
 */
export type SurahDownloadStatus = "downloading" | "completed" | "error";

export interface SurahDownloadState {
  status: SurahDownloadStatus;
  progress: number;
  error?: string;
}

export type DownloadingMap = Record<number, SurahDownloadState>;

/** خريطة الحالة العامة: downloadingMap[surahNumber] */
export const downloadingMap: DownloadingMap = {};

type Listener = () => void;
const listeners = new Set<Listener>();

function emit(): void {
  listeners.forEach((listener) => {
    try {
      listener();
    } catch {
      /* تجاهل أي مستمع معطل */
    }
  });
}

export function subscribeDownloadingMap(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getDownloadState(surahNumber: number): SurahDownloadState | undefined {
  return downloadingMap[surahNumber];
}

export function isSurahDownloading(surahNumber: number): boolean {
  return downloadingMap[surahNumber]?.status === "downloading";
}

export function setSurahDownloadState(surahNumber: number, state: SurahDownloadState): void {
  downloadingMap[surahNumber] = state;
  emit();
}

export function updateSurahDownloadProgress(surahNumber: number, progress: number): void {
  const clamped = Math.min(100, Math.max(0, Math.round(progress)));
  downloadingMap[surahNumber] = { status: "downloading", progress: clamped };
  emit();
}

export function clearSurahDownloadState(surahNumber: number): void {
  if (!(surahNumber in downloadingMap)) return;
  delete downloadingMap[surahNumber];
  emit();
}

export function clearAllDownloadStates(): void {
  const keys = Object.keys(downloadingMap);
  if (keys.length === 0) return;
  keys.forEach((key) => {
    delete downloadingMap[Number(key)];
  });
  emit();
}
