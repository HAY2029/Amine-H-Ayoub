/** مزامنة Offline-First مع TiDB Cloud عبر طبقة /api (بدون أسرار في الواجهة). */

import {
  enqueueOfflineMutation,
  mergeProgressKeepHigher,
  parseJsonSafe,
  syncPendingMutations,
} from "./offlineSyncQueue";

const localKey = (scope: string, key: string) => `tidb:${scope}:${key}`;

function readLocal(scope: string, key: string): any {
  try {
    const raw = localStorage.getItem(localKey(scope, key));
    if (!raw) return null;
    return parseJsonSafe(raw);
  } catch {
    return null;
  }
}

function writeLocal(scope: string, key: string, payload: any): void {
  try {
    localStorage.setItem(localKey(scope, key), JSON.stringify(payload));
  } catch { /* ignore */ }
}

async function readJsonSafe(res: Response): Promise<any> {
  try {
    const text = await res.text();
    return parseJsonSafe(text);
  } catch {
    return null;
  }
}

async function fetchRemote(path: string): Promise<any> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    if (typeof navigator !== "undefined" && navigator.onLine === false) return null;
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    if (controller) timer = setTimeout(() => { try { controller.abort(); } catch { /* ignore */ } }, 6000);
    const res = await fetch(path, controller ? { cache: "no-store", signal: controller.signal } : { cache: "no-store" });
    if (!res.ok) return null;
    const json = await readJsonSafe(res);
    if (json && json.ok && json.data) return json.data;
    return null;
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function postBestEffort(path: string, body: any): void {
  try {
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => { try { controller.abort(); } catch { /* ignore */ } }, 6000) : null;
    void fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      ...(controller ? { signal: controller.signal } : {}),
    })
      .then((res) => readJsonSafe(res))
      .catch(() => { /* يُترك للطابور/المحاولة القادمة */ })
      .finally(() => { if (timer) clearTimeout(timer); });
  } catch { /* ignore */ }
}

export function saveProgressLocal(key: string, payload: any) {
  const prev = readLocal("progress", key);
  const merged = prev ? mergeProgressKeepHigher(payload, prev) : payload;
  writeLocal("progress", key, merged);
  const queued = enqueueOfflineMutation("progress", key, merged, "تقدّم الطفل");
  if (!queued) postBestEffort("/api/progress", { key, payload: merged });
}

export async function loadProgress(key: string) {
  const local = readLocal("progress", key);
  if (typeof navigator !== "undefined" && navigator.onLine === false) return local;
  const remote = await fetchRemote(`/api/progress?key=${encodeURIComponent(key)}`);
  if (remote) {
    if (!local) {
      writeLocal("progress", key, remote);
      return remote;
    }
    // ندمج ونحافظ على التقدّم الأعلى: لا يُمحى أي إنجاز محلي
    const merged = mergeProgressKeepHigher(local, remote);
    writeLocal("progress", key, merged);
    if (JSON.stringify(merged) !== JSON.stringify(remote)) {
      enqueueOfflineMutation("progress", key, merged, "رفع التقدّم الأعلى");
    }
    return merged;
  }
  return local;
}

export function saveCertificateLocal(key: string, payload: any) {
  const prev = readLocal("certificates", key);
  const merged = prev ? mergeProgressKeepHigher(payload, prev) : payload;
  writeLocal("certificates", key, merged);
  const queued = enqueueOfflineMutation("certificates", key, merged, "شهادة");
  if (!queued) postBestEffort("/api/certificates", { key, payload: merged });
}

export async function loadCertificates(key: string) {
  const local = readLocal("certificates", key);
  if (typeof navigator !== "undefined" && navigator.onLine === false) return local;
  const remote = await fetchRemote(`/api/certificates?key=${encodeURIComponent(key)}`);
  if (remote) {
    if (!local) {
      writeLocal("certificates", key, remote);
      return remote;
    }
    const merged = mergeProgressKeepHigher(local, remote);
    writeLocal("certificates", key, merged);
    if (JSON.stringify(merged) !== JSON.stringify(remote)) {
      enqueueOfflineMutation("certificates", key, merged, "رفع الشهادات الأعلى");
    }
    return merged;
  }
  return local;
}

/** حفظ شراء من المتجر محلياً ومزامنته عند توفر الإنترنت (لا يضيع أي مشترى). */
export function saveShopPurchaseLocal(key: string, payload: any) {
  const prev = readLocal("shop", key);
  const merged = prev ? mergeProgressKeepHigher(payload, prev) : payload;
  writeLocal("shop", key, merged);
  const queued = enqueueOfflineMutation("shop", key, merged, "مشتريات المتجر");
  if (!queued) postBestEffort("/api/progress", { key: `shop:${key}`, payload: merged });
  return merged;
}

export async function loadShopPurchases(key: string) {
  const local = readLocal("shop", key);
  if (typeof navigator !== "undefined" && navigator.onLine === false) return local;
  const remote = await fetchRemote(`/api/progress?key=${encodeURIComponent(`shop:${key}`)}`);
  if (remote) {
    if (!local) {
      writeLocal("shop", key, remote);
      return remote;
    }
    const merged = mergeProgressKeepHigher(local, remote);
    writeLocal("shop", key, merged);
    if (JSON.stringify(merged) !== JSON.stringify(remote)) {
      enqueueOfflineMutation("shop", key, merged, "مشتريات المتجر");
    }
    return merged;
  }
  return local;
}

export function savePartsLocal(key: string, payload: any) {
  writeLocal("parts", key, payload);
  // أجزاء التظليل قد تكون كبيرة: إرسال مباشر آمن دون تحميل الطابور
  postBestEffort("/api/sync-parts", { key, payload });
}

export async function loadParts(key: string) {
  const local = readLocal("parts", key);
  if (typeof navigator !== "undefined" && navigator.onLine === false) return local;
  const remote = await fetchRemote(`/api/sync-parts?key=${encodeURIComponent(key)}`);
  if (remote) {
    writeLocal("parts", key, remote);
    return remote;
  }
  return local;
}

/** مزامنة فورية لكل ما هو معلّق (يستدعيها «وِئام» أو زر المزامنة). */
export async function flushPendingSync() {
  return syncPendingMutations({ manual: true });
}
