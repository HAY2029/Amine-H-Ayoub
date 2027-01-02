/**
 * محرك تحميل الصوت للعمل دون إنترنت.
 * - طابور بعدد تحميلات متزامنة (2 عادي / 1 في الوضع الخفيف).
 * - مهلة خمول 18 ثانية تتجدد مع الرأس وكل دفعة بيانات.
 * - إعادة محاولة 3 مرات بتأخير 1000/2000/4000ms لأخطاء الشبكة و408/429/5xx،
 *   وبدون إعادة عند 404 أو محتوى غير صالح (المرآة التالية مباشرة).
 * - كتابة ذرّية في Tauri (AppLocalData/offline-audio) وIndexedDB/Cache في الويب.
 * - حالة مستقلة لكل سورة في downloadingMap عبر downloadState.
 */
import { getSurahAudioCandidates } from "./audioUrls";
import {
  isAudioCachedOffline,
  isAudioContentTypeValid,
  isTauriOfflineAvailable,
  registerSurahCanceler,
  saveAudioToCache,
  saveAudioToTauriStorage,
  validateAudioPayload,
} from "./offlineAudioCache";
import { noteHfBytes } from "./hfQuota";
import {
  clearSurahDownloadState,
  setSurahDownloadState,
  updateSurahDownloadProgress,
} from "./downloadState";
import { getLiteMode } from "@/utils/gameFeel";
import { isTauriRuntime } from "@/utils/tauriUtils";

export const MAX_CONCURRENT_DOWNLOADS = 2;
export const MAX_CONCURRENT_DOWNLOADS_LITE = 1;
export const DOWNLOAD_IDLE_TIMEOUT_MS = 18_000;
export const DOWNLOAD_RETRY_DELAYS_MS: readonly number[] = [1000, 2000, 4000];

export interface SurahDownloadProgress {
  progress: number;
  status: "downloading" | "completed" | "error";
  receivedBytes?: number;
  totalBytes?: number;
  speed?: number; // bytes per second
  serverName?: string;
  error?: string;
}

export interface RunSurahDownloadOptions {
  surahNumber: number;
  preferredUrl?: string;
  onProgress?: (progress: SurahDownloadProgress) => void;
  signal?: AbortSignal;
}

function abortError(): DOMException {
  return new DOMException("Aborted", "AbortError");
}

function isAbortError(error: unknown): boolean {
  return !!error && typeof error === "object" && (error as { name?: string }).name === "AbortError";
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError());
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortError());
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

// ── طابور التزامن ────────────────────────────────────────────────────────────

let activeDownloads = 0;

interface Waiter {
  resolve: (release: () => void) => void;
  reject: (error: unknown) => void;
  signal?: AbortSignal;
  onAbort?: () => void;
}

const waiters: Waiter[] = [];

function maxConcurrent(): number {
  return getLiteMode() ? MAX_CONCURRENT_DOWNLOADS_LITE : MAX_CONCURRENT_DOWNLOADS;
}

function makeRelease(): () => void {
  let released = false;
  return () => {
    if (released) return;
    released = true;
    activeDownloads = Math.max(0, activeDownloads - 1);
    pumpWaiters();
  };
}

function pumpWaiters(): void {
  while (waiters.length > 0 && activeDownloads < maxConcurrent()) {
    const next = waiters.shift() as Waiter;
    if (next.signal && next.onAbort) {
      next.signal.removeEventListener("abort", next.onAbort);
    }
    if (next.signal?.aborted) {
      next.reject(abortError());
      continue;
    }
    activeDownloads++;
    next.resolve(makeRelease());
  }
}

function acquireSlot(signal?: AbortSignal): Promise<() => void> {
  if (signal?.aborted) return Promise.reject(abortError());
  if (activeDownloads < maxConcurrent() && waiters.length === 0) {
    activeDownloads++;
    return Promise.resolve(makeRelease());
  }
  return new Promise<() => void>((resolve, reject) => {
    const waiter: Waiter = { resolve, reject, signal };
    if (signal) {
      waiter.onAbort = () => {
        const index = waiters.indexOf(waiter);
        if (index >= 0) waiters.splice(index, 1);
        reject(abortError());
      };
      signal.addEventListener("abort", waiter.onAbort, { once: true });
    }
    waiters.push(waiter);
  });
}

// ── الجلب والتحقق ────────────────────────────────────────────────────────────

type FetchLike = (input: string, init?: { method?: string; signal?: AbortSignal }) => Promise<Response>;

let tauriFetchPromise: Promise<FetchLike> | null = null;

async function getFetchImpl(): Promise<FetchLike> {
  if (isTauriRuntime()) {
    if (!tauriFetchPromise) {
      tauriFetchPromise = import("@tauri-apps/plugin-http").then(
        (mod) => mod.fetch as unknown as FetchLike,
      );
      // فشل الاستيراد لا يجب أن يُخزَّن للأبد وإلا فشلت كل التحميلات التالية
      tauriFetchPromise.catch(() => { tauriFetchPromise = null; });
    }
    return tauriFetchPromise;
  }
  return (input, init) => fetch(input, init);
}

class DownloadAttemptError extends Error {
  retryable: boolean;
  constructor(message: string, retryable: boolean) {
    super(message);
    this.name = "DownloadAttemptError";
    this.retryable = retryable;
  }
}

function isRetryableStatus(status: number): boolean {
  return status === 408 || status === 425 || status === 429 || status >= 500;
}

function concatBytes(chunks: Uint8Array[], total: number): Uint8Array {
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

async function fetchBytesWithIdleTimeout(
  url: string,
  signal: AbortSignal,
  onChunk: (received: number, total: number) => void,
): Promise<{ bytes: Uint8Array; contentLength: string | null }> {
  const fetchFn = await getFetchImpl();
  const controller = new AbortController();
  const forwardAbort = () => controller.abort();
  if (signal.aborted) throw abortError();
  signal.addEventListener("abort", forwardAbort, { once: true });

  let timedOut = false;
  let idleTimer: ReturnType<typeof setTimeout> | null = null;
  const armIdle = () => {
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, DOWNLOAD_IDLE_TIMEOUT_MS);
  };
  const disarmIdle = () => {
    if (idleTimer) {
      clearTimeout(idleTimer);
      idleTimer = null;
    }
  };

  try {
    armIdle();
    const response = await fetchFn(url, { method: "GET", signal: controller.signal });
    armIdle();
    if (!response.ok) {
      throw new DownloadAttemptError(`HTTP ${response.status}`, isRetryableStatus(response.status));
    }
    const contentType = response.headers.get("Content-Type");
    if (!isAudioContentTypeValid(contentType)) {
      throw new DownloadAttemptError(`Invalid content type: ${contentType}`, false);
    }
    const contentLength = response.headers.get("Content-Length");
    const total = Number(contentLength) || 0;

    const chunks: Uint8Array[] = [];
    let received = 0;
    if (response.body) {
      const reader = response.body.getReader();
      try {
        while (true) {
          if (signal.aborted) {
            await reader.cancel().catch(() => undefined);
            throw abortError();
          }
          armIdle();
          const { done, value } = await reader.read();
          armIdle();
          if (done) break;
          if (value && value.byteLength > 0) {
            chunks.push(value);
            received += value.byteLength;
            onChunk(received, total);
          }
        }
      } finally {
        try {
          reader.releaseLock();
        } catch {
          /* ignore */
        }
      }
    } else {
      const buffer = new Uint8Array(await response.arrayBuffer());
      chunks.push(buffer);
      received = buffer.byteLength;
      onChunk(received, total);
    }
    disarmIdle();
    return { bytes: concatBytes(chunks, received), contentLength };
  } catch (error) {
    if (timedOut) throw new DownloadAttemptError("Download timed out", true);
    if (signal.aborted) throw abortError();
    if (error instanceof DownloadAttemptError) throw error;
    if (isAbortError(error)) throw abortError();
    throw new DownloadAttemptError(error instanceof Error ? error.message : "Network error", true);
  } finally {
    disarmIdle();
    signal.removeEventListener("abort", forwardAbort);
  }
}

// ── المهمة ────────────────────────────────────────────────────────────────────

const MIRROR_HINTS = [
  "huggingface.co/datasets/hammoualiyoucef20/quran-audio",
  "archive.org",
  "ia803201.us.archive.org",
];

function isMirrorUrl(url: string): boolean {
  return MIRROR_HINTS.some((hint) => url.includes(hint));
}

function serverLabel(url: string): string {
  if (url.includes("huggingface.co")) return "تنزيل فائق السرعة";
  if (isMirrorUrl(url)) return "تنزيل احتياطي";
  return "الصوت المخصص";
}

function buildCandidateUrls(surahNumber: number, preferredUrl?: string): string[] {
  const candidates = getSurahAudioCandidates(surahNumber) || [];
  const custom = !!preferredUrl && !isMirrorUrl(preferredUrl);
  const ordered = custom && preferredUrl ? [preferredUrl, ...candidates] : candidates;
  return Array.from(new Set(ordered.filter(Boolean)));
}

async function hasValidLocalCopy(surahNumber: number, url: string): Promise<boolean> {
  if (isTauriRuntime()) {
    return isTauriOfflineAvailable(surahNumber);
  }
  return isAudioCachedOffline(surahNumber, url);
}

async function downloadSurahTask(options: RunSurahDownloadOptions, signal: AbortSignal): Promise<void> {
  const { surahNumber, preferredUrl, onProgress } = options;
  const urls = buildCandidateUrls(surahNumber, preferredUrl);

  if (await hasValidLocalCopy(surahNumber, urls[0] || "")) {
    if (signal.aborted) throw abortError();
    setSurahDownloadState(surahNumber, { status: "done", progress: 100, completed: 1, total: 1 });
    onProgress?.({ progress: 100, status: "completed" });
    return;
  }

  if (urls.length === 0) {
    const message = "لا يوجد رابط صوت لهذه السورة";
    setSurahDownloadState(surahNumber, { status: "error", progress: 0, completed: 0, total: 1, error: message });
    onProgress?.({ progress: 0, status: "error", error: message });
    throw new Error(message);
  }

  setSurahDownloadState(surahNumber, { status: "queued", progress: 0, completed: 0, total: 1 });

  let lastError: Error | null = null;
  const attemptsCount = 1 + DOWNLOAD_RETRY_DELAYS_MS.length;

  for (const url of urls) {
    if (signal.aborted) throw abortError();
    const serverName = serverLabel(url);
    let mirrorDone = false;

    for (let attempt = 0; attempt < attemptsCount && !mirrorDone; attempt++) {
      if (signal.aborted) throw abortError();
      if (attempt > 0) {
        try {
          await sleep(DOWNLOAD_RETRY_DELAYS_MS[attempt - 1], signal);
        } catch (error) {
          if (isAbortError(error) || signal.aborted) throw abortError();
          throw error;
        }
      }

      const release = await acquireSlot(signal);
      try {
        if (signal.aborted) throw abortError();
        updateSurahDownloadProgress(surahNumber, 0, { completed: 0, total: 1 });

        const startTime = performance.now();
        let lastReportTime = 0;
        const onChunk = (received: number, total: number) => {
          if (signal.aborted) return;
          const now = performance.now();
          const isFinalChunk = total > 0 && received >= total;
          if (now - lastReportTime < 50 && !isFinalChunk) return;
          lastReportTime = now;
          const elapsedSec = (now - startTime) / 1000;
          const speed = elapsedSec > 0 ? received / elapsedSec : 0;
          const progressVal =
            total > 0
              ? Math.min(99, Math.round((received / total) * 100))
              : Math.min(95, Math.round((received / (3.5 * 1024 * 1024)) * 100));
          updateSurahDownloadProgress(surahNumber, progressVal, { completed: 0, total: 1 });
          onProgress?.({
            progress: progressVal,
            status: "downloading",
            receivedBytes: received,
            totalBytes: total > 0 ? total : undefined,
            speed,
            serverName,
          });
        };

        const { bytes, contentLength } = await fetchBytesWithIdleTimeout(url, signal, onChunk);
        if (signal.aborted) throw abortError();
        if (!validateAudioPayload(bytes, contentLength)) {
          throw new DownloadAttemptError("Invalid audio payload", false);
        }

        try {
          if (isTauriRuntime()) {
            await saveAudioToTauriStorage(url, surahNumber, bytes);
          } else {
            const blob = new Blob([bytes as unknown as BlobPart], { type: "audio/mpeg" });
            await saveAudioToCache(url, surahNumber, blob);
          }
        } catch (saveError) {
          throw new DownloadAttemptError(
            saveError instanceof Error ? saveError.message : "Storage write failed",
            false,
          );
        }
        if (url.includes("huggingface.co")) noteHfBytes(bytes.byteLength);
        if (signal.aborted) throw abortError();

        setSurahDownloadState(surahNumber, { status: "done", progress: 100, completed: 1, total: 1 });
        onProgress?.({
          progress: 100,
          status: "completed",
          receivedBytes: bytes.byteLength,
          totalBytes: bytes.byteLength,
          serverName,
        });
        mirrorDone = true;
      } catch (error) {
        if (isAbortError(error) || signal.aborted) throw abortError();
        lastError = error instanceof Error ? error : new Error(String(error));
        const nonRetryable = error instanceof DownloadAttemptError && !error.retryable;
        if (nonRetryable) break; // المرآة التالية مباشرة بلا إعادة
        if (attempt === attemptsCount - 1) break;
      } finally {
        release();
      }
    }

    if (mirrorDone) return;
  }

  const errMessage = lastError?.message || "تعذر التحميل من جميع السيرفرات المتوفرة";
  setSurahDownloadState(surahNumber, { status: "error", progress: 0, completed: 0, total: 1, error: errMessage });
  onProgress?.({ progress: 0, status: "error", error: errMessage });
  throw lastError ?? new Error(errMessage);
}

// ── منع التكرار والإلغاء ─────────────────────────────────────────────────────

interface ActiveTask {
  promise: Promise<void>;
  controller: AbortController;
}

const activeTasks = new Map<number, ActiveTask>();

/** إلغاء تحميل سورة جارية (إن وُجد). */
export function cancelSurahDownload(surahNumber: number): void {
  const task = activeTasks.get(surahNumber);
  if (task) {
    task.controller.abort();
    activeTasks.delete(surahNumber);
  }
}

/** هل توجد مهمة تحميل نشطة لهذه السورة؟ */
export function hasActiveSurahDownload(surahNumber: number): boolean {
  return activeTasks.has(surahNumber);
}

/** تشغيل تحميل سورة واحدة؛ الاستدعاء المتكرر للسورة نفسها يعيد نفس الوعد. */
export function runSurahDownload(options: RunSurahDownloadOptions): Promise<void> {
  const { surahNumber, signal: externalSignal } = options;
  const existing = activeTasks.get(surahNumber);
  if (existing) return existing.promise;

  const controller = new AbortController();
  const forwardAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener("abort", forwardAbort, { once: true });
  }
  const unregisterCanceler = registerSurahCanceler(surahNumber, () => controller.abort());

  const task: ActiveTask = {
    controller,
    promise: Promise.resolve(),
  };

  task.promise = (async () => {
    try {
      await downloadSurahTask(options, controller.signal);
    } catch (error) {
      if (isAbortError(error) || controller.signal.aborted) {
        clearSurahDownloadState(surahNumber);
        throw abortError();
      }
      throw error;
    } finally {
      if (activeTasks.get(surahNumber) === task) activeTasks.delete(surahNumber);
      unregisterCanceler();
      externalSignal?.removeEventListener("abort", forwardAbort);
    }
  })();

  activeTasks.set(surahNumber, task);
  return task.promise;
}
