/**
 * نسخ احتياطي لبيانات التظليل وربط الصوت:
 *  • نسخة محلية آمنة داخل الجهاز (localStorage) يمكن استعادتها في أي وقت.
 *  • نسخة على GitHub عبر Contents API (توكن المستخدم يُحفظ في جهازه فقط).
 *
 * لا يُرسَل التوكن إلى أي خادم غير api.github.com، ولا يُكتب في الكود أو المستودع.
 */

/** مفاتيح بيانات التظليل وربط الصوت التي تُصدَّر/تُستورد كنسخة واحدة. */
export const SHADING_PREFIXES = [
  "mushaf:ayahCoordinates",
  "mushaf:ayahTimings",
  "mushaf:surahLink",
  "mushaf:surahSegments",
  "mushaf:surahInfo",
  "mushaf:shadingSettings",
  "mushaf:shading:",
  "mushaf:shadingCustomColor",
];

export interface ShadingBackup {
  app: string;
  version: number;
  exportedAt: string;
  data: Record<string, string | null>;
}

export interface GithubBackupConfig {
  owner: string;
  repo: string;
  branch: string;
  path: string;
  token: string;
}

export type GithubResult<T = null> = { ok: true; value: T } | { ok: false; error: string };

const CONFIG_KEY = "mushaf:githubBackup:v1";
const SNAPSHOT_KEY = "mushaf:shadingSnapshot:last";

export const DEFAULT_GITHUB_CONFIG: GithubBackupConfig = {
  owner: "HAY2029",
  repo: "Amine-H-Ayoub",
  branch: "main",
  path: "backups/shading-backup.json",
  token: "",
};

/* ───────────────────────── ١) جمع البيانات وبناء النسخة ───────────────────────── */

export function collectShadingData(): Record<string, string | null> {
  const data: Record<string, string | null> = {};
  if (typeof window === "undefined") return data;
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key) continue;
    if (SHADING_PREFIXES.some((p) => key.startsWith(p))) {
      data[key] = localStorage.getItem(key);
    }
  }
  return data;
}

export function buildShadingBackup(): ShadingBackup {
  return {
    app: "mushaf-shading",
    version: 1,
    exportedAt: new Date().toISOString(),
    data: collectShadingData(),
  };
}

/** أحدث مفتاح محفوظ للبادئة المطلوبة (`:v5` مثلاً) — لا نفترض رقم إصدار ثابتاً. */
function latestKey(prefix: string): string | null {
  const keys: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    // نتجاهل مفاتيح غير مُصدَّرة (مثل mushaf:ayahCoordinates:version)
    if (key && key.startsWith(prefix) && /:v\d+$/.test(key)) keys.push(key);
  }
  if (keys.length === 0) return null;
  return keys.sort((a, b) => a.localeCompare(b, "en", { numeric: true })).pop() ?? null;
}

/** مفاتيح التظليل والتوقيتات الفعلية على هذا الجهاز (بأحدث إصدار). */
export function latestShadingKeys(): { coordsKey: string; timingsKey: string } {
  return {
    coordsKey: latestKey("mushaf:ayahCoordinates:") ?? "mushaf:ayahCoordinates:v1",
    timingsKey: latestKey("mushaf:ayahTimings:") ?? "mushaf:ayahTimings:v1",
  };
}

export function shadingStats(): { pages: number; boxes: number; surahs: number } {
  try {
    const { coordsKey, timingsKey } = latestShadingKeys();
    const boxes = JSON.parse(localStorage.getItem(coordsKey) || "{}");
    const timings = JSON.parse(localStorage.getItem(timingsKey) || "{}");
    const boxesCount = Object.values(boxes).reduce<number>(
      (sum, list) => sum + (Array.isArray(list) ? list.length : 0),
      0,
    );
    return { pages: Object.keys(boxes).length, boxes: boxesCount, surahs: Object.keys(timings).length };
  } catch {
    return { pages: 0, boxes: 0, surahs: 0 };
  }
}

/** يطبّق نسخة على الذاكرة المحلية ويُرجع عدد العناصر المستعادة. */
export function applyShadingBackup(raw: unknown): number {
  const data: Record<string, string | null> =
    raw && typeof raw === "object" && "data" in raw
      ? ((raw as ShadingBackup).data ?? {})
      : (raw as Record<string, string | null>) ?? {};
  let count = 0;
  for (const [key, value] of Object.entries(data)) {
    if (!SHADING_PREFIXES.some((p) => key.startsWith(p))) continue;
    if (typeof value !== "string") continue;
    localStorage.setItem(key, value);
    count++;
  }
  window.dispatchEvent(new Event("mushaf:sync_complete"));
  return count;
}

/* ───────────────────────── ٢) النسخة المحلية الآمنة ───────────────────────── */

export interface LocalSnapshot {
  savedAt: string;
  backup: ShadingBackup;
}

/** نسخة كاملة محفوظة داخل الجهاز نفسه — تعمل حتى بلا إنترنت. */
export function saveLocalSnapshot(): LocalSnapshot {
  const snapshot: LocalSnapshot = { savedAt: new Date().toISOString(), backup: buildShadingBackup() };
  try {
    localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(snapshot));
  } catch {
    /* الذاكرة ممتلئة — تُترك النسخة اليدوية (تنزيل الملف) */
  }
  return snapshot;
}

export function getLocalSnapshot(): LocalSnapshot | null {
  try {
    const raw = localStorage.getItem(SNAPSHOT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LocalSnapshot;
    return parsed?.backup ? parsed : null;
  } catch {
    return null;
  }
}

/* ───────────────────────── ٣) GitHub ───────────────────────── */

export function loadGithubConfig(): GithubBackupConfig {
  try {
    const raw = localStorage.getItem(CONFIG_KEY);
    if (!raw) return { ...DEFAULT_GITHUB_CONFIG };
    const parsed = JSON.parse(raw) as Partial<GithubBackupConfig>;
    return { ...DEFAULT_GITHUB_CONFIG, ...parsed };
  } catch {
    return { ...DEFAULT_GITHUB_CONFIG };
  }
}

export function saveGithubConfig(config: GithubBackupConfig): void {
  const token = config.token.trim();
  localStorage.setItem(CONFIG_KEY, JSON.stringify({ ...config, token }));
}

function toBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  bytes.forEach((b) => { binary += String.fromCharCode(b); });
  return btoa(binary);
}

function fromBase64(base64: string): string {
  const binary = atob(base64.replace(/\s/g, ""));
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

const API = "https://api.github.com";

function headers(token: string): HeadersInit {
  return {
    Authorization: `Bearer ${token.trim()}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
  };
}

function githubError(status: number, action: "read" | "write"): string {
  if (status === 401) return "التوكن غير صحيح أو منتهي — أنشئ توكن جديداً.";
  if (status === 403) return "التوكن لا يملك صلاحية «Contents: Read and write» على هذا المستودع.";
  if (status === 404) return action === "read" ? "لا توجد نسخة محفوظة في هذا المسار بعد." : "المستودع أو المسار غير موجود أو التوكن لا يصل إليه.";
  if (status === 409) return "تعارض في التحديث — أعد المحاولة بعد لحظة.";
  if (status === 422) return "المسار أو الفرع غير صالح.";
  return `رفض GitHub الطلب (${status}).`;
}

/** يحفظ النسخة في GitHub (يُنشئ الملف أو يحدّثه). */
export async function saveShadingToGithub(config: GithubBackupConfig, backup: ShadingBackup): Promise<GithubResult<{ commitUrl?: string }>> {
  const { owner, repo, branch, path, token } = config;
  if (!owner.trim() || !repo.trim() || !path.trim()) return { ok: false, error: "اكتب اسم المستخدم والمستودع والمسار." };
  if (!token.trim()) return { ok: false, error: "أضف GitHub Token أولاً (صلاحية Contents: Read and write)." };

  const url = `${API}/repos/${encodeURIComponent(owner.trim())}/${encodeURIComponent(repo.trim())}/contents/${path
    .split("/")
    .map(encodeURIComponent)
    .join("/")}`;

  try {
    // 1) هل الملف موجود؟ نحتاج sha للتحديث.
    let sha: string | undefined;
    const head = await fetch(`${url}?ref=${encodeURIComponent(branch || "main")}`, { headers: headers(token) });
    if (head.ok) {
      const info = (await head.json()) as { sha?: string };
      sha = info.sha;
    } else if (head.status !== 404) {
      return { ok: false, error: githubError(head.status, "read") };
    }

    // 2) كتابة الملف.
    const body = {
      message: `shading backup ${new Date().toISOString().slice(0, 16).replace("T", " ")}`,
      content: toBase64(JSON.stringify(backup, null, 2)),
      branch: branch || "main",
      ...(sha ? { sha } : {}),
    };
    const put = await fetch(url, {
      method: "PUT",
      headers: { ...headers(token), "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!put.ok) return { ok: false, error: githubError(put.status, "write") };
    const result = (await put.json()) as { commit?: { html_url?: string } };
    return { ok: true, value: { commitUrl: result.commit?.html_url } };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? `تعذّر الاتصال بـ GitHub: ${error.message}` : "تعذّر الاتصال بـ GitHub." };
  }
}

/** يقرأ آخر نسخة محفوظة في GitHub ويُرجعها (بلا تطبيق). */
export async function loadShadingFromGithub(config: GithubBackupConfig): Promise<GithubResult<ShadingBackup>> {
  const { owner, repo, branch, path, token } = config;
  if (!owner.trim() || !repo.trim() || !path.trim()) return { ok: false, error: "أكمل بيانات المستودع والمسار." };
  if (!token.trim()) return { ok: false, error: "أضف GitHub Token أولاً." };

  const url = `${API}/repos/${encodeURIComponent(owner.trim())}/${encodeURIComponent(repo.trim())}/contents/${path
    .split("/")
    .map(encodeURIComponent)
    .join("/")}?ref=${encodeURIComponent(branch || "main")}`;

  try {
    const res = await fetch(url, { headers: headers(token) });
    if (!res.ok) return { ok: false, error: githubError(res.status, "read") };
    const info = (await res.json()) as { content?: string };
    if (!info.content) return { ok: false, error: "الملف فارغ أو غير صالح." };
    const parsed = JSON.parse(fromBase64(info.content)) as ShadingBackup;
    return { ok: true, value: parsed };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? `تعذّر قراءة النسخة: ${error.message}` : "تعذّر قراءة النسخة من GitHub." };
  }
}
