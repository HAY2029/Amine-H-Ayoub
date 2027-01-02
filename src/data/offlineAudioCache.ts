import { isTauri, checkOfflineStatus as checkTauriOffline, getOfflineAudioUrl as getTauriOfflineUrl } from "@/utils/tauriUtils";
import { getSurahAudioUrl, getSurahAudioCandidates, getAudioPath, getCustomAudioUrl, getLocalAudioUrl } from "./audioUrls";
import { getSavedTimings } from "./ayahTimings";
import { getSurahLink, isSurahAudioBlocked } from "./surahLink";
import { hfQuotaExhausted } from "./hfQuota";
import { getReaderPrefs } from "./readerPrefs";

let localDiskSurahsPromise: Promise<Set<number>> | null = null;
async function getLocalDiskSurahs(): Promise<Set<number>> {
  if (!import.meta.env.DEV || typeof fetch === "undefined") return new Set();
  if (!localDiskSurahsPromise) {
    localDiskSurahsPromise = fetch("/__local_audio__/index.json")
      .then((r) => (r.ok ? r.json() : []))
      .then((arr) => new Set<number>(Array.isArray(arr) ? arr.filter((n) => typeof n === "number") : []))
      .catch(() => new Set<number>());
  }
  return localDiskSurahsPromise;
}

const CACHE_NAME = "quran-audio-cache-v1";
const DB_NAME = "LearnQuranKids_OfflineAudio";
const STORE_NAME = "audio_blobs";

let idbPromise: Promise<IDBDatabase> | null = null;

// ذاكرة سريعة لحفظ عناوين ObjectURL الحالية لتجنب إعادة التوليد المتكرر وتسريب الذاكرة
const activeObjectUrls = new Map<number, string>();
const MAX_ACTIVE_URLS = 6;

function getAudioIDB(): Promise<IDBDatabase> {
  if (idbPromise) return idbPromise;
  idbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      return reject(new Error("IndexedDB not available"));
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = (e) => {
      const db = (e.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "key" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return idbPromise;
}

/**
 * حفظ ملف الصوت محلياً في IndexedDB و Cache Storage
 * مع ضمان نوع MIME: audio/mpeg لتوافقه مع كافة مشغلات الصوت بالمتصفح
 */
export async function saveAudioToCache(url: string, surahNumber: number, blob: Blob, speaker?: "teacher" | "kids"): Promise<void> {
  let persisted = false;

  // التأكد من أن الـ Blob من نوع audio/mpeg بصورة قطعية
  const audioBlob =
    blob.type === "audio/mpeg" || blob.type === "audio/mp3"
      ? blob
      : new Blob([blob], { type: "audio/mpeg" });

  // 1. IndexedDB أولاً (الأكثر موثوقية وثباتاً لحفظ الملفات الصوتية الكاملة)
  try {
    const db = await getAudioIDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const speakerKey = speaker ? `surah_${surahNumber}_${speaker}` : `surah_${surahNumber}`;
      const req = store.put({
        key: speakerKey,
        surahNumber,
        speaker: speaker || "teacher",
        url,
        blob: audioBlob,
        size: audioBlob.size,
        updatedAt: Date.now()
      });
      if (speaker === "teacher" || !speaker) {
        store.put({
          key: `surah_${surahNumber}`,
          surahNumber,
          speaker: "teacher",
          url,
          blob: audioBlob,
          size: audioBlob.size,
          updatedAt: Date.now()
        });
      }
      req.onsuccess = () => {
        persisted = true;
        resolve();
      };
      req.onerror = () => reject(req.error);
    });
  } catch (e) {
    console.warn("[offlineAudioCache] Failed saving to IndexedDB:", e);
  }

  // 2. Cache Storage (تخزين تحت عدة روابط بديلة لضمان العثور عليه بأي رابط)
  if (typeof caches !== "undefined") {
    try {
      const cache = await caches.open(CACHE_NAME);
      const headers = new Headers({
        "Content-Type": "audio/mpeg",
        "Content-Length": String(audioBlob.size),
        "Accept-Ranges": "bytes",
      });

      const response1 = new Response(audioBlob, { status: 200, statusText: "OK", headers });
      await cache.put(url, response1);

      // حفظ برابط السورة الافتراضي إن كان مختلفاً
      const defaultUrl = getSurahAudioUrl(surahNumber);
      if (defaultUrl && defaultUrl !== url) {
        const response2 = new Response(audioBlob, { status: 200, statusText: "OK", headers });
        await cache.put(defaultUrl, response2);
      }

      persisted = true;
    } catch (e) {
      console.warn("[offlineAudioCache] Failed saving to CacheStorage:", e);
    }
  }

  // تحديث أو تجديد رابط ObjectURL المحلي في الذاكرة
  if (activeObjectUrls.has(surahNumber)) {
    const oldUrl = activeObjectUrls.get(surahNumber);
    if (oldUrl) {
      try { URL.revokeObjectURL(oldUrl); } catch { /* ignore */ }
    }
    const newUrl = URL.createObjectURL(audioBlob);
    activeObjectUrls.set(surahNumber, newUrl);
  }

  if (!persisted) {
    throw new Error("تعذر حفظ الصوت في ذاكرة الجهاز المحلية");
  }
}

/**
 * حذف صوت سورة من ذاكرة الجهاز (IndexedDB و Cache Storage).
 * لا يمسّ التوقيتات ولا التظليل — يحذف ملفات الصوت وحدها.
 */
export async function deleteAudioFromCache(surahNumber: number, extraUrls: string[] = []): Promise<void> {
  // إلغاء أي تحميل جارٍ للسورة نفسها أولاً حتى لا يعيد كتابة الملف بعد حذفه
  cancelActiveSurahDownload(surahNumber);
  if (isTauri()) {
    try {
      await deleteTauriOfflineAudio(surahNumber);
    } catch (e) {
      console.warn("[offlineAudioCache] Tauri delete failed:", e);
    }
  }
  const keys = [`surah_${surahNumber}`, `surah_${surahNumber}_teacher`, `surah_${surahNumber}_kids`];
  try {
    const db = await getAudioIDB();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      keys.forEach((key) => store.delete(key));
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } catch {
    /* ignore */
  }

  // الذاكرة الحية: مفتاح المعلم = surah*10+1، ومفتاح الطفل = surah*10+2، والتوقيع القديم = surah
  for (const key of [surahNumber, surahNumber * 10 + 1, surahNumber * 10 + 2]) {
    const oldUrl = activeObjectUrls.get(key);
    if (oldUrl) {
      try { URL.revokeObjectURL(oldUrl); } catch { /* ignore */ }
    }
    activeObjectUrls.delete(key);
  }

  if (typeof caches !== "undefined") {
    try {
      const urls = new Set<string>(extraUrls.filter(Boolean));
      const timings = getSavedTimings()[surahNumber];
      if (timings?.teacherAudioUrl) urls.add(timings.teacherAudioUrl);
      if (timings?.kidsAudioUrl) urls.add(timings.kidsAudioUrl);
      const link = getSurahLink(surahNumber);
      if (link?.teacherUrl) urls.add(link.teacherUrl);
      if (link?.kidsUrl) urls.add(link.kidsUrl);
      if (link?.audioUrl) urls.add(link.audioUrl);
      const defaults = [getSurahAudioUrl(surahNumber), ...getSurahAudioCandidates(surahNumber)].filter(Boolean);
      defaults.forEach((u) => urls.add(u));
      const cacheNames = Array.from(new Set([CACHE_NAME, ...(await caches.keys())]));
      for (const cacheName of cacheNames) {
        const cache = await caches.open(cacheName);
        for (const url of urls) await cache.delete(url);
      }
    } catch {
      /* ignore */
    }
  }
}

/**
 * التحقق مما إذا كانت السورة محملة وجاهزة للتشغيل دون اتصال
 */
export async function isAudioCachedOffline(surahNumber: number, url?: string): Promise<boolean> {
  // 0. فحص فوري في الذاكرة الحية (0ms) لتجنب استعلام IndexedDB المتكرر
  if (activeObjectUrls.has(surahNumber) || activeObjectUrls.has(surahNumber * 10 + 1)) {
    return true;
  }

  // 1. التحقق من تطبيق توري المكتبي (المسار الجديد AppLocalData/offline-audio ثم المسار القديم)
  if (isTauri()) {
    try {
      if (await isTauriOfflineAvailable(surahNumber)) return true;
      const tauriOk = await checkTauriOffline(surahNumber);
      if (tauriOk) return true;
    } catch {
      // ignore
    }
  }

  // 2. التحقق من IndexedDB بواسطة رقم السورة (سريع وموثوق جداً)
  try {
    const db = await getAudioIDB();
    const hasBlob = await new Promise<boolean>((resolve) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(`surah_${surahNumber}`);
      req.onsuccess = () => {
        const res = req.result;
        resolve(!!res?.blob && res.blob.size > 1000);
      };
      req.onerror = () => resolve(false);
    });
    if (hasBlob) return true;
  } catch {
    // ignore
  }

  // 3. التحقق من Cache Storage
  if (typeof caches !== "undefined") {
    try {
      const cache = await caches.open(CACHE_NAME);
      if (url) {
        const match = await cache.match(url);
        if (match) return true;
      }
      const defaultUrl = getSurahAudioUrl(surahNumber);
      if (defaultUrl) {
        const matchDefault = await cache.match(defaultUrl);
        if (matchDefault) return true;
      }
    } catch {
      // ignore
    }
  }

  return false;
}

/**
 * إرجاع رابط تشغيل جاهز ومضمون (ملف محلي / رابط ذاكرة ObjectURL / رابط سحابي)
 * يُعطي الأولوية القصوى للملف المحمّل محلياً لضمان سرعة تشغيل 0ms وثبات تام
 */
export async function resolvePlayableAudioUrl(surahNumber: number, remoteUrl: string, speaker?: "teacher" | "kids"): Promise<string> {
  const isOffline = typeof navigator !== "undefined" && navigator.onLine === false;
  if (!isOffline && !getReaderPrefs().preferOfflineAudio && remoteUrl) {
    return remoteUrl;
  }

  // 0. وضع التطوير فقط: القرص المحلي H:\Amine_Audio يتقدم على الكاش والسحابة
  //    يعمل فقط عند تعيين VITE_LOCAL_AUDIO_DIR، ويُتجاهَل في بناء الإنتاج.
  if (import.meta.env.DEV) {
    const localDiskUrl = getLocalAudioUrl(surahNumber);
    if (localDiskUrl && (await getLocalDiskSurahs()).has(surahNumber)) return localDiskUrl;
  }

  // 1. ملف محلي في نظام توري (Tauri Native): المسار الجديد أولاً ثم القديم
  if (isTauri()) {
    try {
      const newTauriUrl = await getTauriOfflineAudioUrl(surahNumber);
      if (newTauriUrl) return newTauriUrl;
      const tauriUrl = await getTauriOfflineUrl(surahNumber);
      if (tauriUrl) return tauriUrl;
    } catch (e) {
      console.warn("[offlineAudioCache] Tauri local audio get failed:", e);
    }
  }

  // 2. التحقق من الذاكرة الحية (ObjectURL الكاش) إن كان قد تم إنشاؤه مسبقاً
  const memoryKey = speaker ? (surahNumber * 10 + (speaker === "kids" ? 2 : 1)) : surahNumber;
  if (activeObjectUrls.has(memoryKey)) {
    const cachedUrl = activeObjectUrls.get(memoryKey);
    if (cachedUrl) return cachedUrl;
  }
  // توقيع قديم بلا فصل المتحدث: يُقبل فقط عند عدم طلب متحدث محدد
  // (وإلا فسيعيد ملف المعلم عند طلب صوت الطفل — صوتان مختلفان تماماً)
  if (!speaker && activeObjectUrls.has(surahNumber)) {
    const cachedUrl = activeObjectUrls.get(surahNumber);
    if (cachedUrl) return cachedUrl;
  }

  // 3. التحقق من IndexedDB أولاً (الأعلى استقراراً وسرعة للـ Blobs)
  try {
    const db = await getAudioIDB();
    const idbResult = await new Promise<{ blob?: Blob } | null>((resolve) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const primaryKey = speaker ? `surah_${surahNumber}_${speaker}` : `surah_${surahNumber}`;
      const req = store.get(primaryKey);
      req.onsuccess = () => {
        if (req.result?.blob) {
          resolve(req.result);
        } else if (speaker === "teacher") {
          // توقيع قديم محفوظ بلا فصل المتحدث — يُقبل للمعلم فقط
          const req2 = store.get(`surah_${surahNumber}`);
          req2.onsuccess = () => resolve(req2.result || null);
          req2.onerror = () => resolve(null);
        } else {
          // لا يُعاد ملف المعلم لوضع الطفل أبداً
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    });

    if (idbResult?.blob && idbResult.blob.size > 1000) {
      // ضمان أن الـ Blob متوافق ونوعه audio/mpeg
      const cleanBlob =
        idbResult.blob.type === "audio/mpeg" || idbResult.blob.type === "audio/mp3"
          ? idbResult.blob
          : new Blob([idbResult.blob], { type: "audio/mpeg" });

      manageMemoryCache(memoryKey);
      const objUrl = URL.createObjectURL(cleanBlob);
      activeObjectUrls.set(memoryKey, objUrl);
      return objUrl;
    }
  } catch (e) {
    console.warn("[offlineAudioCache] IndexedDB audio lookup failed:", e);
  }

  // 4. التحقق من Cache Storage (كاش التطبيق + كاش Service Worker لجميع الروابط المرشحة حتى لا يعود للإنترنت أبداً)
  if (typeof caches !== "undefined") {
    try {
      const urlsToMatch = Array.from(
        new Set([remoteUrl, getSurahAudioUrl(surahNumber), ...getSurahAudioCandidates(surahNumber)].filter(Boolean))
      );
      const cacheNames = Array.from(new Set([CACHE_NAME, ...(await caches.keys())]));
      for (const cacheName of cacheNames) {
        const cache = await caches.open(cacheName);
        for (const u of urlsToMatch) {
          const match = await cache.match(u);
          if (match) {
            const blob = await match.blob();
            if (blob && blob.size > 1000) {
              const cleanBlob =
                blob.type === "audio/mpeg" || blob.type === "audio/mp3"
                  ? blob
                  : new Blob([blob], { type: "audio/mpeg" });

              manageMemoryCache(memoryKey);
              const objUrl = URL.createObjectURL(cleanBlob);
              activeObjectUrls.set(memoryKey, objUrl);
              return objUrl;
            }
          }
        }
      }
    } catch (e) {
      console.warn("[offlineAudioCache] CacheStorage match failed:", e);
    }
  }

  // 5. لا تفضيل لملفات القرص المحلي: صوت القرآن يُقرأ من سيرفر القرآن العام
  // (Hugging Face) عبر remoteUrl، إلا إذا كانت السورة محمّلة أوفلاين فعلاً
  // (الخطوات 1–4 أعلاه).
  return remoteUrl;
}

const isLocalOrCachedAudioUrl = (u?: string | null): boolean =>
  !!u &&
  (u.startsWith("blob:") ||
    u.startsWith("data:") ||
    u.startsWith("/local-disk-audio/") ||
    u.startsWith("/__local_audio__/") ||
    u.startsWith("asset:") ||
    u.startsWith("http://asset.") ||
    u.startsWith("tauri:"));

/** روابط محلية فقط (ملفات القرص/مجلدات التطبيق) — لا تصلح رابطاً دائماً على جهاز آخر */
const isLocalOnlyAudioUrl = (u: string): boolean =>
  u.startsWith("/local-disk-audio/") ||
  u.startsWith("/__local_audio__/") ||
  u.startsWith("/audio/teacher/") ||
  u.startsWith("/audio/kids/") ||
  u.startsWith("/audio/surahs/");

const cleanPersistentAudioUrl = (u?: string | null): string => {
  if (!u || u.startsWith("blob:") || u.includes("your-server.com")) return "";
  // رابط محلي لا يُعتمد: نُكمل إلى سيرفر القرآن العام بدله
  if (isLocalOnlyAudioUrl(u)) return "";
  // رابط Hugging Face محفوظ من جلسة سابقة: عند نفاد الحصة نُسقطه
  // ليُختار بدله رابط Archive من getAudioPath.
  if (u.includes("huggingface.co") && hfQuotaExhausted()) return "";
  return u;
};

/**
 * حلّ رابط التشغيل النهائي للمصحف ومشغّل المقطع، مع دعم:
 * - الملفات المربوطة/المرفوعة في أدوات المعلم (سواء مستقلة أو مشتركة المعلم+الطفل)
 * - الملفات المحمّلة أوفلاين (IndexedDB / Cache / Tauri) والملفات المحلية على القرص
 */
export async function resolveMushafAudioUrl(
  surahNumber: number,
  speaker: "teacher" | "kids" = "teacher",
  fallbackSrc?: string,
): Promise<string> {
  // السورة التي حُذف صوتها لا يُشغَّل لها أي صوت حتى يُرفع ملف جديد
  if (isSurahAudioBlocked(surahNumber)) return "";

  const savedTimings = getSavedTimings()[surahNumber];
  const link = getSurahLink(surahNumber);

  const teacherSyncUrl =
    cleanPersistentAudioUrl(savedTimings?.teacherAudioUrl) ||
    cleanPersistentAudioUrl(link?.teacherUrl) ||
    cleanPersistentAudioUrl(link?.audioUrl) ||
    cleanPersistentAudioUrl(getCustomAudioUrl(surahNumber, "teacher"));
  const kidsSyncUrl =
    cleanPersistentAudioUrl(savedTimings?.kidsAudioUrl) ||
    cleanPersistentAudioUrl(link?.kidsUrl) ||
    cleanPersistentAudioUrl(getCustomAudioUrl(surahNumber, "kids"));

  const defaultUrl = getAudioPath(surahNumber, speaker) || fallbackSrc || getSurahAudioUrl(surahNumber);

  if (speaker === "kids") {
    const kidsCandidate = kidsSyncUrl || defaultUrl;
    const resolvedKids = await resolvePlayableAudioUrl(surahNumber, kidsCandidate, "kids");
    if (kidsSyncUrl || isLocalOrCachedAudioUrl(resolvedKids)) {
      return resolvedKids || kidsCandidate;
    }
    const teacherCandidate =
      teacherSyncUrl || getAudioPath(surahNumber, "teacher") || fallbackSrc || getSurahAudioUrl(surahNumber);
    const resolvedTeacher = await resolvePlayableAudioUrl(surahNumber, teacherCandidate, "teacher");
    if (teacherSyncUrl || isLocalOrCachedAudioUrl(resolvedTeacher)) {
      return resolvedTeacher || teacherCandidate;
    }
    return resolvedKids || defaultUrl;
  }

  const teacherCandidate = teacherSyncUrl || defaultUrl;
  const resolved = await resolvePlayableAudioUrl(surahNumber, teacherCandidate, "teacher");
  return resolved || teacherCandidate;
}

/**
 * إدارة حجم ذاكرة الروابط المحفوظة (LRU صغير) لمنع تسريب الذاكرة
 */
function manageMemoryCache(newSurahNumber: number) {
  if (activeObjectUrls.size >= MAX_ACTIVE_URLS && !activeObjectUrls.has(newSurahNumber)) {
    const firstKey = activeObjectUrls.keys().next().value;
    if (firstKey !== undefined) {
      const oldUrl = activeObjectUrls.get(firstKey);
      if (oldUrl) {
        try { URL.revokeObjectURL(oldUrl); } catch { /* ignore */ }
      }
      activeObjectUrls.delete(firstKey);
    }
  }
}

/**
 * تحميل الصوت وتخزينه في الخلفية بهدوء
 */
export async function cacheAudioInBackground(surahNumber: number, url: string): Promise<void> {
  try {
    const isCached = await isAudioCachedOffline(surahNumber, url);
    if (isCached) return;

    const response = await fetch(url, { cache: "default", keepalive: true });
    if (response.ok) {
      const blob = await response.blob();
      await saveAudioToCache(url, surahNumber, blob);
    }
  } catch (e) {
    console.debug(`[offlineAudioCache] Background caching skipped for Surah ${surahNumber}`, e);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// التخزين الأوفلاين الحقيقي في Tauri (AppLocalData/offline-audio/...)
// المسار: AppLocalData/offline-audio/{reciterKey}/{surahPadded}/{fileName}.mp3
// الكتابة ذرّية عبر ملف .part ثم rename، والفهرس offline-manifest.json
// مع نسخة في localStorage، والكتابة عليه متسلسلة بطابور واحد.
// ─────────────────────────────────────────────────────────────────────────────

export const OFFLINE_AUDIO_ROOT = "offline-audio";
export const OFFLINE_MANIFEST_FILE = "offline-manifest.json";
export const OFFLINE_MANIFEST_STORAGE_KEY = "mushaf:offlineManifest:v1";
export const OFFLINE_RECITER_KEY = "hajj-ayoub-amine";
export const MIN_VALID_AUDIO_BYTES = 1024;

export interface OfflineManifestEntry {
  key: string;
  surah: number;
  reciterKey: string;
  /** مسار نسبي داخل AppLocalData */
  path: string;
  size: number;
  url?: string;
  updatedAt: number;
}

export interface OfflineManifest {
  version: 1;
  entries: Record<string, OfflineManifestEntry>;
}

export function offlineSurahPadded(surahNumber: number): string {
  return String(surahNumber).padStart(3, "0");
}

/** المسار النسبي لملف صوت سورة داخل AppLocalData. */
export function offlineRelativePath(
  surahNumber: number,
  reciterKey: string = OFFLINE_RECITER_KEY,
  fileName?: string,
): string {
  const padded = offlineSurahPadded(surahNumber);
  const name = fileName || padded;
  return `${OFFLINE_AUDIO_ROOT}/${reciterKey}/${padded}/${name}.mp3`;
}

export function offlineEntryKey(surahNumber: number, reciterKey: string = OFFLINE_RECITER_KEY): string {
  return `${offlineSurahPadded(surahNumber)}`;
}

/** طابور واحد لكتابة الفهرس حتى لا يدهس تحميلان بعضهما. */
let manifestQueue: Promise<unknown> = Promise.resolve();
let manifestCache: OfflineManifest | null = null;

/** منع تكرار الجلب: يُسجّل محرك التحميل دالة الإلغاء لكل سورة جارية. */
const surahCancelers = new Map<number, Set<() => void>>();

export function registerSurahCanceler(surahNumber: number, canceler: () => void): () => void {
  let set = surahCancelers.get(surahNumber);
  if (!set) {
    set = new Set();
    surahCancelers.set(surahNumber, set);
  }
  set.add(canceler);
  return () => {
    const current = surahCancelers.get(surahNumber);
    if (!current) return;
    current.delete(canceler);
    if (current.size === 0) surahCancelers.delete(surahNumber);
  };
}

export function cancelActiveSurahDownload(surahNumber: number): void {
  const set = surahCancelers.get(surahNumber);
  if (!set) return;
  for (const cancel of Array.from(set)) {
    try {
      cancel();
    } catch {
      /* ignore */
    }
  }
  surahCancelers.delete(surahNumber);
}

type TauriFs = typeof import("@tauri-apps/plugin-fs");
let fsModulePromise: Promise<TauriFs> | null = null;
async function getTauriFs(): Promise<TauriFs> {
  if (!fsModulePromise) fsModulePromise = import("@tauri-apps/plugin-fs");
  return fsModulePromise;
}

async function tauriAppLocalDataDir(): Promise<string> {
  const path = await import("@tauri-apps/api/path");
  return path.appLocalDataDir();
}

async function tauriJoin(...parts: string[]): Promise<string> {
  const path = await import("@tauri-apps/api/path");
  return path.join(...parts);
}

function emptyManifest(): OfflineManifest {
  return { version: 1, entries: {} };
}

function mirrorManifestToLocalStorage(manifest: OfflineManifest): void {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(OFFLINE_MANIFEST_STORAGE_KEY, JSON.stringify(manifest));
    }
  } catch {
    /* ignore */
  }
}

function readManifestFromLocalStorage(): OfflineManifest | null {
  try {
    if (typeof localStorage === "undefined") return null;
    const raw = localStorage.getItem(OFFLINE_MANIFEST_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as OfflineManifest;
    if (parsed && parsed.version === 1 && parsed.entries && typeof parsed.entries === "object") {
      return parsed;
    }
  } catch {
    /* ignore */
  }
  return null;
}

/** إعادة بناء الفهرس من القرص (القرص هو المرجع). */
async function rebuildManifestFromDisk(): Promise<OfflineManifest> {
  const manifest = emptyManifest();
  try {
    const fs = await getTauriFs();
    const root = await tauriAppLocalDataDir();
    const reciterDir = await tauriJoin(root, OFFLINE_AUDIO_ROOT, OFFLINE_RECITER_KEY);
    if (!(await fs.exists(reciterDir))) return manifest;
    const surahDirs = await fs.readDir(reciterDir);
    for (const dir of surahDirs) {
      if (!dir.isDirectory) continue;
      const padded = dir.name;
      const surahNumber = parseInt(padded, 10);
      if (!Number.isFinite(surahNumber)) continue;
      const surahDir = await tauriJoin(reciterDir, padded);
      let files: Array<{ name: string; isFile?: boolean; isDirectory?: boolean }> = [];
      try {
        files = await fs.readDir(surahDir);
      } catch {
        continue;
      }
      for (const file of files) {
        if (!file.name.toLowerCase().endsWith(".mp3")) continue;
        if (file.name.toLowerCase().endsWith(".part")) continue;
        const abs = await tauriJoin(surahDir, file.name);
        let size = 0;
        try {
          const info = await fs.stat(abs);
          size = info.size;
        } catch {
          continue;
        }
        if (size <= MIN_VALID_AUDIO_BYTES) continue;
        const rel = `${OFFLINE_AUDIO_ROOT}/${OFFLINE_RECITER_KEY}/${padded}/${file.name}`;
        const key = offlineEntryKey(surahNumber);
        manifest.entries[key] = {
          key,
          surah: surahNumber,
          reciterKey: OFFLINE_RECITER_KEY,
          path: rel,
          size,
          updatedAt: Date.now(),
        };
      }
    }
  } catch (e) {
    console.warn("[offlineAudioCache] rebuild manifest from disk failed:", e);
  }
  return manifest;
}

async function writeManifestToDisk(manifest: OfflineManifest): Promise<void> {
  const fs = await getTauriFs();
  const root = await tauriAppLocalDataDir();
  const manifestPath = await tauriJoin(root, OFFLINE_MANIFEST_FILE);
  const serialized = JSON.stringify(manifest);
  const partPath = `${manifestPath}.part`;
  await fs.writeTextFile(partPath, serialized);
  try {
    await fs.rename(partPath, manifestPath);
  } catch {
    try {
      await fs.remove(manifestPath);
    } catch {
      /* ignore */
    }
    await fs.rename(partPath, manifestPath);
  }
  mirrorManifestToLocalStorage(manifest);
}

async function loadManifest(): Promise<OfflineManifest> {
  if (manifestCache) return manifestCache;
  const fs = await getTauriFs();
  const root = await tauriAppLocalDataDir();
  const manifestPath = await tauriJoin(root, OFFLINE_MANIFEST_FILE);
  try {
    if (await fs.exists(manifestPath)) {
      const raw = await fs.readTextFile(manifestPath);
      const parsed = JSON.parse(raw) as OfflineManifest;
      if (parsed && parsed.version === 1 && parsed.entries && typeof parsed.entries === "object") {
        manifestCache = parsed;
        mirrorManifestToLocalStorage(parsed);
        return parsed;
      }
    }
  } catch {
    /* الفهرس تلف: نعيد بناءه من القرص */
  }
  const rebuilt = await rebuildManifestFromDisk();
  manifestCache = rebuilt;
  try {
    await writeManifestToDisk(rebuilt);
  } catch {
    /* لا نمنع التشغيل إن تعذّرت كتابة الفهرس */
  }
  return rebuilt;
}

/** قراءة الفهرس (Tauri). في الويب يعيد فارغاً. */
export async function getOfflineManifest(): Promise<OfflineManifest> {
  if (!isTauri()) {
    return readManifestFromLocalStorage() || emptyManifest();
  }
  return loadManifest();
}

/** تنفيذ تعديل على الفهرس بشكل متسلسل. */
function withManifestLock<T>(task: (manifest: OfflineManifest) => Promise<T>): Promise<T> {
  const run = manifestQueue.then(async () => {
    const manifest = await loadManifest();
    return task(manifest);
  });
  manifestQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}


/** التحقق من نوع المحتوى: يجب ألا يكون HTML أو JSON. */
export function isAudioContentTypeValid(contentType: string | null | undefined): boolean {
  if (!contentType) return true;
  const ct = String(contentType).toLowerCase();
  if (ct.includes("text/html") || ct.includes("application/xhtml") || ct.includes("text/plain") || ct.includes("application/json")) {
    return false;
  }
  return ct.startsWith("audio/") || ct.includes("mpeg") || ct.includes("octet-stream") || ct.includes("binary");
}

/** التحقق من صحة بايتات الصوت: الحجم > 1024 وليس HTML ومطابقة Content-Length إن وُجد. */
export function validateAudioPayload(bytes: Uint8Array, contentLengthHeader?: string | null): boolean {
  if (!bytes || bytes.byteLength <= MIN_VALID_AUDIO_BYTES) return false;
  const expected = contentLengthHeader ? Number(contentLengthHeader) : 0;
  if (Number.isFinite(expected) && expected > 0 && bytes.byteLength !== expected) return false;
  const sample = bytes.subarray(0, Math.min(256, bytes.byteLength));
  let head = "";
  for (let i = 0; i < sample.length; i++) {
    const code = sample[i];
    if (code === 0) break;
    head += String.fromCharCode(code);
  }
  const trimmed = head.trim().toLowerCase();
  if (trimmed.startsWith("<!doctype") || trimmed.startsWith("<html") || trimmed.startsWith("<?xml")) return false;
  return true;
}

/** هل ملف السورة موجود وصالح على قرص الجهاز (Tauri)؟ ملف .part لا يُعدّ محمّلاً. */
export async function isTauriOfflineAvailable(
  surahNumber: number,
  reciterKey: string = OFFLINE_RECITER_KEY,
): Promise<boolean> {
  if (!isTauri()) return false;
  try {
    const fs = await getTauriFs();
    const root = await tauriAppLocalDataDir();
    const abs = await tauriJoin(root, offlineRelativePath(surahNumber, reciterKey));
    if (!(await fs.exists(abs))) return false;
    const info = await fs.stat(abs);
    return info.size > MIN_VALID_AUDIO_BYTES;
  } catch {
    return false;
  }
}

/**
 * حفظ ملف صوت في Tauri بشكل ذرّي: كتابة .part ثم rename، ثم تحديث الفهرس المتسلسل.
 * يعيد المسار النسبي المحفوظ.
 */
export async function saveAudioToTauriStorage(
  url: string,
  surahNumber: number,
  bytes: Uint8Array,
  reciterKey: string = OFFLINE_RECITER_KEY,
): Promise<string> {
  const fs = await getTauriFs();
  const root = await tauriAppLocalDataDir();
  const padded = offlineSurahPadded(surahNumber);
  const rel = offlineRelativePath(surahNumber, reciterKey);
  const abs = await tauriJoin(root, rel);
  const dir = await tauriJoin(root, OFFLINE_AUDIO_ROOT, reciterKey, padded);
  const partAbs = `${abs}.part`;

  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(partAbs, bytes);
  try {
    await fs.rename(partAbs, abs);
  } catch (e) {
    try {
      await fs.remove(abs);
    } catch {
      /* ignore */
    }
    try {
      await fs.rename(partAbs, abs);
    } catch {
      try {
        await fs.remove(partAbs);
      } catch {
        /* ignore */
      }
      throw e;
    }
  }

  await withManifestLock(async (manifest) => {
    const key = offlineEntryKey(surahNumber, reciterKey);
    manifest.entries[key] = {
      key,
      surah: surahNumber,
      reciterKey,
      path: rel,
      size: bytes.byteLength,
      url,
      updatedAt: Date.now(),
    };
    try {
      await writeManifestToDisk(manifest);
    } catch (e) {
      console.warn("[offlineAudioCache] manifest write failed:", e);
    }
  });

  return rel;
}

/** رابط asset: لتشغيل الملف المحفوظ (بعد التحقق من وجوده). */
export async function getTauriOfflineAudioUrl(
  surahNumber: number,
  reciterKey: string = OFFLINE_RECITER_KEY,
): Promise<string | null> {
  if (!isTauri()) return null;
  try {
    if (!(await isTauriOfflineAvailable(surahNumber, reciterKey))) return null;
    const root = await tauriAppLocalDataDir();
    const abs = await tauriJoin(root, offlineRelativePath(surahNumber, reciterKey));
    const { convertFileSrc } = await import("@tauri-apps/api/core");
    return convertFileSrc(abs);
  } catch (e) {
    console.warn("[offlineAudioCache] getTauriOfflineAudioUrl failed:", e);
    return null;
  }
}

const tauriBlobUrls = new Map<string, string>();

/**
 * بديل تشغيل الملف المحلي عند فشل <audio>: قراءة الملف كامل وBlob audio/mpeg،
 * مع تحرير رابط Blob السابق بـ URL.revokeObjectURL (بلا حلقات لا نهائية).
 */
export async function getTauriOfflineObjectUrl(
  surahNumber: number,
  reciterKey: string = OFFLINE_RECITER_KEY,
): Promise<string | null> {
  if (!isTauri()) return null;
  const key = `${reciterKey}:${surahNumber}`;
  try {
    const fs = await getTauriFs();
    const root = await tauriAppLocalDataDir();
    const abs = await tauriJoin(root, offlineRelativePath(surahNumber, reciterKey));
    if (!(await fs.exists(abs))) return null;
    const bytes = await fs.readFile(abs);
    if (!bytes || bytes.byteLength <= MIN_VALID_AUDIO_BYTES) return null;
    const previous = tauriBlobUrls.get(key);
    if (previous) {
      try {
        URL.revokeObjectURL(previous);
      } catch {
        /* ignore */
      }
      tauriBlobUrls.delete(key);
    }
    const blob = new Blob([bytes as unknown as BlobPart], { type: "audio/mpeg" });
    const objectUrl = URL.createObjectURL(blob);
    tauriBlobUrls.set(key, objectUrl);
    return objectUrl;
  } catch (e) {
    console.warn("[offlineAudioCache] getTauriOfflineObjectUrl failed:", e);
    return null;
  }
}

/** حذف ملفات صوت السورة من قرص Tauri وتحديث الفهرس فوراً. */
export async function deleteTauriOfflineAudio(
  surahNumber: number,
  reciterKey: string = OFFLINE_RECITER_KEY,
): Promise<void> {
  if (!isTauri()) return;
  try {
    const fs = await getTauriFs();
    const root = await tauriAppLocalDataDir();
    const rel = offlineRelativePath(surahNumber, reciterKey);
    const abs = await tauriJoin(root, rel);
    const partAbs = `${abs}.part`;
    try {
      if (await fs.exists(partAbs)) await fs.remove(partAbs);
    } catch {
      /* ignore */
    }
    try {
      if (await fs.exists(abs)) await fs.remove(abs);
    } catch {
      /* ignore */
    }
    const key = `${reciterKey}:${surahNumber}`;
    const prevBlob = tauriBlobUrls.get(key);
    if (prevBlob) {
      try {
        URL.revokeObjectURL(prevBlob);
      } catch {
        /* ignore */
      }
      tauriBlobUrls.delete(key);
    }
  } catch (e) {
    console.warn("[offlineAudioCache] deleteTauriOfflineAudio failed:", e);
  }

  await withManifestLock(async (manifest) => {
    const key = offlineEntryKey(surahNumber, reciterKey);
    if (manifest.entries[key]) {
      delete manifest.entries[key];
    }
    try {
      await writeManifestToDisk(manifest);
    } catch (e) {
      console.warn("[offlineAudioCache] manifest write after delete failed:", e);
    }
  });
}

/** إجمالي حجم ملفات الأوفلاين (بحسب الفهرس). */
export function getOfflineManifestTotalBytes(manifest: OfflineManifest): number {
  return Object.values(manifest.entries).reduce((sum, entry) => sum + (entry.size || 0), 0);
}
