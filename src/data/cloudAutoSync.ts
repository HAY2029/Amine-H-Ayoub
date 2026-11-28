/**
 * مزامنة تلقائية لنسخة التقدّم على الإنترنت.
 *
 * لا يطلب من المستخدم أي زر: بعد تسجيل الدخول
 *  - يرفع نسخة إلى الحساب بعد أي تغيير محلي (بمقارنة بصمة المفاتيح).
 *  - ينزّل نسخة الحساب تلقائياً إن كانت أحدث وأكثر تقدّماً (جهاز آخر).
 * الحالة تُنشر عبر حدث `mushaf:cloudsync` لتظهر في بطاقة الإعدادات.
 */
import {
  buildKidsBackup,
  restoreKidsBackup,
  summarizeBackupEntries,
  type KidsBackupSummary,
} from "./kidsBackup";
import {
  cloudAvailable,
  getCloudBackupMeta,
  getCloudUser,
  loadCloudBackup,
  saveCloudBackup,
} from "./cloudBackup";

export type CloudSyncState = "off" | "idle" | "checking" | "uploading" | "downloading" | "error";

export interface CloudSyncStatus {
  state: CloudSyncState;
  savedAt: string | null;
  message?: string;
}

export const CLOUD_SYNC_EVENT = "mushaf:cloudsync";

const MARKER_KEY = "mushaf:cloudAutoSync:v1";
const RELOAD_GUARD_KEY = "mushaf:cloudAutoSyncReload:v1";

interface Marker {
  savedAt: string;
  fingerprint: string;
}

let status: CloudSyncStatus = {
  state: cloudAvailable() ? "idle" : "off",
  savedAt: null,
};

export const getCloudSyncStatus = (): CloudSyncStatus => status;

const publish = (next: Partial<CloudSyncStatus>): void => {
  status = { ...status, ...next };
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent<CloudSyncStatus>(CLOUD_SYNC_EVENT, { detail: status }));
  }
};

/** مقياس تقدّم تقريبي: يكفي للمقارنة بين نسخة الجهاز ونسخة الحساب. */
const score = (s: KidsBackupSummary): number =>
  s.listenedAyahs + s.coins + s.profiles * 10 + s.streakDays * 3;

const fingerprint = (entries: Record<string, string>): string => {
  const keys = Object.keys(entries).sort();
  let hash = 0;
  for (const key of keys) {
    const row = `${key}=${entries[key]}`;
    for (let i = 0; i < row.length; i++) hash = (hash * 31 + row.charCodeAt(i)) | 0;
  }
  return `${keys.length}:${hash}`;
};

const markerKey = (uid: string) => `${MARKER_KEY}:${uid}`;

const readMarker = (uid: string): Marker | null => {
  try {
    const raw = localStorage.getItem(markerKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Marker>;
    return typeof parsed.savedAt === "string" && typeof parsed.fingerprint === "string"
      ? { savedAt: parsed.savedAt, fingerprint: parsed.fingerprint }
      : null;
  } catch {
    return null;
  }
};

const writeMarker = (uid: string, marker: Marker): void => {
  try {
    localStorage.setItem(markerKey(uid), JSON.stringify(marker));
  } catch {
    /* ignore */
  }
};

let running = false;

/** يزامن الآن (تلقائياً في الخلفية أو عند الضغط على «مزامنة الآن»). */
export async function syncCloudNow(): Promise<void> {
  if (running) return;
  if (!cloudAvailable()) {
    publish({ state: "off" });
    return;
  }
  running = true;
  try {
    publish({ state: "checking", message: undefined });
    const user = await getCloudUser();
    if (!user) {
      publish({ state: "off", savedAt: null });
      return;
    }

    const localFile = buildKidsBackup();
    const localSummary = summarizeBackupEntries(localFile.entries);
    const localPrint = fingerprint(localFile.entries);
    const marker = readMarker(user.id);
    const meta = await getCloudBackupMeta();

    // نسخة الحساب أحدث من آخر مزامنة، وأكثر تقدّماً من الجهاز ← تنزيل تلقائي
    const cloudAhead =
      !!meta &&
      meta.savedAt !== marker?.savedAt &&
      (!marker || meta.savedAt > marker.savedAt) &&
      score(meta.summary) > score(localSummary);

    if (cloudAhead) {
      const reloadedFor = (() => {
        try {
          return sessionStorage.getItem(RELOAD_GUARD_KEY) ?? "";
        } catch {
          return "";
        }
      })();
      if (reloadedFor !== meta.savedAt) {
        publish({ state: "downloading" });
        const result = await loadCloudBackup();
        if ("error" in result) {
          publish({ state: "error", message: result.error });
          return;
        }
        const { restored } = restoreKidsBackup(result.value.file);
        const savedAt = result.value.meta?.savedAt ?? meta.savedAt;
        writeMarker(user.id, {
          savedAt,
          fingerprint: fingerprint(buildKidsBackup().entries),
        });
        publish({ state: "idle", savedAt });
        if (restored > 0) {
          try {
            sessionStorage.setItem(RELOAD_GUARD_KEY, savedAt);
          } catch {
            /* ignore */
          }
          window.location.reload();
        }
        return;
      }
      writeMarker(user.id, { savedAt: meta.savedAt, fingerprint: localPrint });
      publish({ state: "idle", savedAt: meta.savedAt });
      return;
    }

    // لا يوجد تغيير محلي منذ آخر رفع ← لا نرسل شيئاً
    if (marker?.fingerprint === localPrint) {
      publish({ state: "idle", savedAt: meta?.savedAt ?? marker.savedAt });
      return;
    }

    publish({ state: "uploading" });
    const saved = await saveCloudBackup();
    if ("error" in saved) {
      publish({ state: "error", message: saved.error });
      return;
    }
    writeMarker(user.id, { savedAt: saved.value.savedAt, fingerprint: localPrint });
    publish({ state: "idle", savedAt: saved.value.savedAt });
  } catch (error) {
    publish({
      state: "error",
      message: error instanceof Error ? error.message : String(error),
    });
  } finally {
    running = false;
  }
}

/** يشغّل المزامنة التلقائية ويرجع دالة إيقافها. */
export function startCloudAutoSync(intervalMs = 60000): () => void {
  if (typeof window === "undefined") return () => {};
  let stopped = false;

  const tick = () => {
    if (stopped || document.visibilityState === "hidden") return;
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    void syncCloudNow();
  };

  const first = window.setTimeout(tick, 3000);
  const timer = window.setInterval(tick, intervalMs);
  window.addEventListener("focus", tick);

  return () => {
    stopped = true;
    window.clearTimeout(first);
    window.clearInterval(timer);
    window.removeEventListener("focus", tick);
  };
}
