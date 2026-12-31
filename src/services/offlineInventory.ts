/**
 * جرد المحتوى المحفوظ فعلياً على الجهاز (Cache API / IndexedDB / Filesystem)
 * وقائمة التنزيل المؤجّلة لعند عودة الإنترنت.
 */

export interface WishlistItem {
  id: string;
  label: string;
  surahNumber?: number;
  createdAt: number;
}

export interface OfflineInventory {
  checkedAt: number;
  cacheSupported: boolean;
  cacheNames: string[];
  cachedResponses: number;
  cachedSurahs: number[];
  cachedSamples: string[];
  idbDatabases: string[];
  wishlist: WishlistItem[];
}

const WISHLIST_KEY = "mushaf:offlineWishlist:v1";
const WISHLIST_EVENT = "mushaf:offlinewishlist";

function parseJsonSafeLocal(raw: string | null): any | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

export function getWishlist(): WishlistItem[] {
  try {
    const parsed = parseJsonSafeLocal(localStorage.getItem(WISHLIST_KEY));
    if (Array.isArray(parsed)) {
      return parsed
        .filter((it: any) => it && typeof it.id === "string")
        .map((it: any) => ({
          id: it.id,
          label: typeof it.label === "string" ? it.label : "عنصر مؤجّل",
          surahNumber: typeof it.surahNumber === "number" ? it.surahNumber : undefined,
          createdAt: Number(it.createdAt) || Date.now(),
        }));
    }
  } catch { /* ignore */ }
  return [];
}

function saveWishlist(items: WishlistItem[]): void {
  try { localStorage.setItem(WISHLIST_KEY, JSON.stringify(items)); } catch { /* ignore */ }
  if (typeof window !== "undefined") {
    try { window.dispatchEvent(new CustomEvent(WISHLIST_EVENT, { detail: items })); } catch { /* ignore */ }
  }
}

export function addToWishlist(item: Omit<WishlistItem, "createdAt"> & { createdAt?: number }): WishlistItem[] {
  const items = getWishlist();
  if (!items.some((it) => it.id === item.id)) {
    items.push({ ...item, createdAt: item.createdAt ?? Date.now() });
    saveWishlist(items);
  }
  return items;
}

export function removeFromWishlist(id: string): WishlistItem[] {
  const items = getWishlist().filter((it) => it.id !== id);
  saveWishlist(items);
  return items;
}

export function subscribeWishlist(cb: (items: WishlistItem[]) => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => cb(getWishlist());
  window.addEventListener(WISHLIST_EVENT, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(WISHLIST_EVENT, handler);
    window.removeEventListener("storage", handler);
  };
}

function extractSurahNumber(url: string): number | null {
  try {
    const clean = url.split("?")[0];
    if (!/\.(mp3|ogg|m4a|aac|wav|opus)$/i.test(clean)) return null;
    const slash = clean.lastIndexOf("/");
    const file = slash >= 0 ? clean.slice(slash + 1) : clean;
    const m = file.match(/(\d{1,3})/);
    if (!m) return null;
    const n = parseInt(m[1], 10);
    return n >= 1 && n <= 114 ? n : null;
  } catch {
    return null;
  }
}

/** يفحص فعلياً ما هو محفوظ في الكاش وIndexedDB دون أي طلب شبكة. */
export async function scanOfflineInventory(): Promise<OfflineInventory> {
  const result: OfflineInventory = {
    checkedAt: Date.now(),
    cacheSupported: false,
    cacheNames: [],
    cachedResponses: 0,
    cachedSurahs: [],
    cachedSamples: [],
    idbDatabases: [],
    wishlist: getWishlist(),
  };

  try {
    if (typeof caches !== "undefined" && caches && typeof caches.keys === "function") {
      result.cacheSupported = true;
      const names = await caches.keys();
      result.cacheNames = names.slice(0, 20);
      const surahs = new Set<number>();
      for (const name of names.slice(0, 12)) {
        try {
          const cache = await caches.open(name);
          const requests = await cache.keys();
          result.cachedResponses += requests.length;
          for (const req of requests.slice(0, 400)) {
            if (result.cachedSamples.length < 5) result.cachedSamples.push(req.url);
            const n = extractSurahNumber(req.url);
            if (n != null) surahs.add(n);
          }
        } catch { /* ignore cache */ }
      }
      result.cachedSurahs = Array.from(surahs).sort((a, b) => a - b).slice(0, 114);
    }
  } catch { /* ignore */ }

  try {
    const idb = indexedDB as unknown as { databases?: () => Promise<Array<{ name?: string }>> };
    if (idb && typeof idb.databases === "function") {
      const dbs = await idb.databases();
      result.idbDatabases = dbs.map((d) => d.name || "").filter(Boolean).slice(0, 20);
    }
  } catch { /* ignore */ }

  return result;
}

/** رقم آخر سورة فُتحت/استُمعت (يستخدمه سِراج لاقتراح التنزيل). */
export function getLastOpenedSurahNumber(): number | null {
  try {
    const raw = localStorage.getItem("audio:lastSurah");
    if (!raw) return null;
    const n = parseInt(raw, 10);
    return n >= 1 && n <= 114 ? n : null;
  } catch {
    return null;
  }
}
