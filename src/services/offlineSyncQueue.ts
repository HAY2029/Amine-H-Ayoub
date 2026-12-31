/**
 * طابور المزامنة الدائم: يحفظ كل تعديل محلي (تقدّم، شهادات، متجر) في localStorage
 * ويعيد إرساله إلى TiDB Cloud عبر /api عند عودة الإنترنت، مع إعادة محاولة متدرجة ودمج آمن.
 */

import { emitCompanionEvent } from "./companionBus";

export type SyncKind = "progress" | "certificates" | "shop";

export interface SyncQueueItem {
  id: string;
  kind: SyncKind;
  key: string;
  payload: any;
  label: string;
  createdAt: number;
  attempts: number;
  nextRetryAt: number;
  lastError?: string;
}

export interface SyncStatus {
  online: boolean;
  pending: number;
  syncing: boolean;
  lastSyncAt: number;
  lastError: string;
  conflicts: number;
}

const QUEUE_KEY = "mushaf:offlineSyncQueue:v1";
const STATUS_EVENT = "mushaf:sync_status";
const MAX_QUEUE_ITEMS = 60;
const MAX_ITEM_CHARS = 512 * 1024;
const ENDPOINTS: Record<SyncKind, string> = {
  progress: "/api/progress",
  certificates: "/api/certificates",
  shop: "/api/progress",
};

let memoryQueue: SyncQueueItem[] | null = null;
let syncing = false;
let lastSyncAt = 0;
let lastError = "";
let conflicts = 0;
let syncTimer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<(status: SyncStatus) => void>();

export function isOnline(): boolean {
  try {
    return typeof navigator === "undefined" ? true : navigator.onLine !== false;
  } catch {
    return true;
  }
}

/** قراءة رد السيرفر كنص أولاً ثم JSON.parse بأمان (يمنع Unexpected end of JSON input). */
export function parseJsonSafe(text: string): any | null {
  if (typeof text !== "string") return null;
  const trimmed = text.trim();
  if (!trimmed) return null;
  try {
    const parsed = JSON.parse(trimmed);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

function isPlainObject(v: unknown): v is Record<string, any> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

/** دمج التقدّم: يحتفظ دائماً بالأعلى/الأغنى ولا يحذف أي إنجاز أو مشترى. */
export function mergeProgressKeepHigher(local: any, remote: any): any {
  if (local == null) return remote;
  if (remote == null) return local;
  if (typeof local === "number" && typeof remote === "number") return Math.max(local, remote);
  if (typeof local === "boolean" || typeof remote === "boolean") return local === true || remote === true;
  if (typeof local === "string" && typeof remote === "string") {
    if (!local) return remote;
    if (!remote) return local;
    return local.length >= remote.length ? local : remote;
  }
  if (Array.isArray(local) && Array.isArray(remote)) {
    const out = [...remote];
    const seen = new Set<string>();
    for (const item of out) {
      try { seen.add(JSON.stringify(item)); } catch { /* ignore */ }
    }
    for (const item of local) {
      let k = "";
      try { k = JSON.stringify(item); } catch { k = String(item); }
      if (!seen.has(k)) { seen.add(k); out.push(item); }
    }
    return out;
  }
  if (isPlainObject(local) && isPlainObject(remote)) {
    const out: Record<string, any> = { ...remote };
    for (const k of Object.keys(local)) {
      out[k] = k in remote ? mergeProgressKeepHigher(local[k], remote[k]) : local[k];
    }
    return out;
  }
  return local;
}

function loadQueue(): SyncQueueItem[] {
  if (memoryQueue) return memoryQueue;
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    const parsed = raw ? parseJsonSafe(raw) : null;
    if (Array.isArray(parsed)) {
      memoryQueue = parsed
        .filter((it: any) => it && typeof it.id === "string" && typeof it.kind === "string" && typeof it.key === "string")
        .map((it: any) => ({
          id: it.id,
          kind: it.kind,
          key: it.key,
          payload: it.payload ?? null,
          label: it.label || "تحديث",
          createdAt: Number(it.createdAt) || Date.now(),
          attempts: Number(it.attempts) || 0,
          nextRetryAt: Number(it.nextRetryAt) || 0,
          lastError: typeof it.lastError === "string" ? it.lastError : undefined,
        }));
      return memoryQueue;
    }
  } catch { /* ignore */ }
  memoryQueue = [];
  return memoryQueue;
}

function persist(items: SyncQueueItem[]): void {
  memoryQueue = items;
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(items));
  } catch {
    emitCompanionEvent({ type: "failure", id: "hakim", detail: { raw: "QuotaExceededError storage full", source: "sync-queue" } });
  }
}

export function getQueueSnapshot(): SyncQueueItem[] {
  return loadQueue().map((it) => ({ ...it }));
}

export function getPendingCount(): number {
  return loadQueue().length;
}

export function getSyncStatus(): SyncStatus {
  return { online: isOnline(), pending: loadQueue().length, syncing, lastSyncAt, lastError, conflicts };
}

function emitStatus(): void {
  const status = getSyncStatus();
  listeners.forEach((cb) => {
    try { cb(status); } catch { /* ignore */ }
  });
  if (typeof window !== "undefined") {
    try { window.dispatchEvent(new CustomEvent(STATUS_EVENT, { detail: status })); } catch { /* ignore */ }
  }
}

export function subscribeSyncStatus(cb: (status: SyncStatus) => void): () => void {
  listeners.add(cb);
  try { cb(getSyncStatus()); } catch { /* ignore */ }
  return () => { listeners.delete(cb); };
}

export function enqueueOfflineMutation(kind: SyncKind, key: string, payload: any, label = "تحديث"): boolean {
  if (!key) return false;
  try {
    const serialized = JSON.stringify(payload ?? null);
    if (typeof serialized === "string" && serialized.length > MAX_ITEM_CHARS) return false;
    const items = loadQueue();
    const id = `${kind}:${key}`;
    const existing = items.find((it) => it.id === id);
    if (existing) {
      existing.payload = mergeProgressKeepHigher(existing.payload, payload);
      existing.attempts = 0;
      existing.nextRetryAt = 0;
      existing.lastError = undefined;
      existing.label = label || existing.label;
    } else {
      items.push({ id, kind, key, payload, label, createdAt: Date.now(), attempts: 0, nextRetryAt: 0 });
    }
    while (items.length > MAX_QUEUE_ITEMS) {
      let oldestFailed = -1;
      for (let i = 0; i < items.length; i++) {
        if (items[i].attempts > 0 && (oldestFailed < 0 || items[i].createdAt < items[oldestFailed].createdAt)) oldestFailed = i;
      }
      if (oldestFailed < 0) break;
      items.splice(oldestFailed, 1);
    }
    persist(items);
    emitStatus();
    if (isOnline()) scheduleSyncSoon();
    return true;
  } catch {
    return false;
  }
}

export function scheduleSyncSoon(delay = 900): void {
  if (typeof setTimeout !== "function") return;
  if (syncTimer) return;
  syncTimer = setTimeout(() => {
    syncTimer = null;
    void syncPendingMutations().catch(() => { /* ignore */ });
  }, delay);
}

async function safeReadText(res: Response): Promise<string> {
  try {
    const text = await res.text();
    return typeof text === "string" ? text : "";
  } catch {
    return "";
  }
}

function scheduleRetry(item: SyncQueueItem, message: string): void {
  item.attempts = Math.min(20, item.attempts + 1);
  // إعادة محاولة متدرجة (exponential backoff) بحد أقصى 30 دقيقة
  const backoff = Math.min(30 * 60 * 1000, 1500 * Math.pow(2, Math.min(item.attempts, 9)));
  const jitter = Math.floor(Math.random() * 400);
  item.nextRetryAt = Date.now() + backoff + jitter;
  item.lastError = message;
}

export async function syncPendingMutations(options: { manual?: boolean } = {}): Promise<SyncStatus> {
  if (syncing) return getSyncStatus();
  if (!isOnline()) {
    emitStatus();
    return getSyncStatus();
  }
  const items = loadQueue();
  if (items.length === 0) {
    lastSyncAt = Date.now();
    lastError = "";
    emitStatus();
    return getSyncStatus();
  }
  syncing = true;
  emitStatus();
  const now = Date.now();
  const doneIds = new Set<string>();
  let pendingFailures = 0;
  let errorsThisRound = 0;
  let conflictsThisRound = 0;
  let lastMessage = "";

  for (const item of items) {
    if (!options.manual && item.nextRetryAt > now) {
      pendingFailures++;
      continue;
    }
    try {
      const endpoint = ENDPOINTS[item.kind] || ENDPOINTS.progress;
      const bodyKey = item.kind === "shop" ? `shop:${item.key}` : item.key;
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: bodyKey, payload: item.payload }),
      });
      const text = await safeReadText(res);
      const json = parseJsonSafe(text);
      if (res.ok && json && json.ok !== false) {
        doneIds.add(item.id);
        continue;
      }
      if (res.status === 409 || (json && json.conflict === true)) {
        conflictsThisRound++;
        conflicts++;
        const remoteData = json && typeof json === "object" ? json.data : null;
        if (remoteData != null) item.payload = mergeProgressKeepHigher(item.payload, remoteData);
        item.attempts = 0;
        item.nextRetryAt = Date.now() + 1200;
        item.lastError = "تعارض — حُفظ التقدّم الأعلى";
        pendingFailures++;
        lastMessage = "تعارض في البيانات: حُفظ تقدّم الطفل الأعلى دون حذف شيء";
        continue;
      }
      const serverMsg = json && typeof json.error === "string" ? json.error : `تعذّر الحفظ (${res.status})`;
      scheduleRetry(item, serverMsg);
      pendingFailures++;
      errorsThisRound++;
      lastMessage = serverMsg;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "تعذّر الاتصال بالخادم";
      scheduleRetry(item, msg);
      pendingFailures++;
      errorsThisRound++;
      lastMessage = msg;
    }
  }

  const remaining = items.filter((it) => !doneIds.has(it.id));
  persist(remaining);
  syncing = false;
  lastSyncAt = Date.now();
  lastError = lastMessage;
  emitStatus();

  if (conflictsThisRound > 0) {
    emitCompanionEvent({ type: "sync-conflict", id: "wiam", message: lastMessage });
  }
  if (pendingFailures === 0 && remaining.length === 0) {
    emitCompanionEvent({ type: "sync-success", id: "wiam" });
  } else if (errorsThisRound > 0) {
    emitCompanionEvent({ type: "sync-error", id: "wiam", message: lastMessage });
  }
  return getSyncStatus();
}

/** عند عودة الإنترنت: تصفير الانتظار والمحاولات ثم المزامنة فوراً في الخلفية. */
export function resumeSyncAfterReconnect(): void {
  const items = loadQueue();
  if (items.length === 0) return;
  let changed = false;
  for (const item of items) {
    if (item.nextRetryAt !== 0 || item.attempts !== 0) {
      item.nextRetryAt = 0;
      item.attempts = 0;
      changed = true;
    }
  }
  if (changed) persist(items);
  scheduleSyncSoon(600);
}

export function clearQueueForTests(): void {
  persist([]);
  lastError = "";
  conflicts = 0;
  emitStatus();
}
