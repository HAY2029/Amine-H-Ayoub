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

  // 1. التحقق من تطبيق توري المكتبي
  if (isTauri()) {
    try {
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

  // 1. ملف محلي في نظام توري (Tauri Native)
  if (isTauri()) {
    try {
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
