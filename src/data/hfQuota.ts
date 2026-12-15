/**
 * حصة Hugging Face للصوت.
 *
 * الفكرة: كل ردّ من Hugging Face يحمل حدود الطلبات في ترويسات
 * `RateLimit` و`RateLimit-Policy`. نحفظ آخر قراءة، ونخصم منها الطلبات
 * التي أرسلناها بعدها، ونعرف البايتات المحمّلة اليوم. عندما تقترب الحصة
 * من النهاية (أو ينتهي حدّ البايتات اليومي) نطلب من بقية التطبيق أن
 * يستخدم Internet Archive، ثم نعود تلقائياً بعد تجديد النافذة.
 *
 * المفتاح اختياري: التطبيق يعمل بلا مفتاح، والمفتاح يرفع الحدّ فقط.
 * لا يُرسَل المفتاح مع ملفات الصوت نفسها، بل مع فحص الحساب فقط،
 * حتى لا يفشل تشغيل الصوت بسبب قيود CORS في المتصفح.
 */

const TOKEN_KEY = "mushaf:hfToken";
const STATE_KEY = "mushaf:hfQuota:v1";
export const HF_QUOTA_EVENT = "mushaf:hfquota";

/** حدّ البايتات اليومي لهذا الجهاز. عند تجاوزه يُستعمل Archive بقية اليوم. */
export const HF_DAILY_BYTES_BUDGET = 4 * 1024 * 1024 * 1024; // 4 GB
/** نحتفظ بهذا العدد من الطلبات فلا نصل إلى 429 أبداً. */
const RESERVE_REQUESTS = 2;
/** نعيد فحص الحصة كل خمس دقائق ما دام هناك مفتاح. */
const CHECK_TTL_MS = 5 * 60 * 1000;
const DEFAULT_BLOCK_MS = 5 * 60 * 1000;

export interface RateLimitInfo {
  remaining: number;
  limit: number | null;
  resetInSeconds: number | null;
}

export interface HfQuotaState {
  /** اليوم الحالي بصيغة YYYY-MM-DD لتصفير العدّادات اليومية. */
  day: string;
  /** طلبات أُرسلت اليوم إلى Hugging Face. */
  requests: number;
  /** بايتات نُزّلت اليوم من Hugging Face. */
  bytes: number;
  /** أقل عدد طلبات متبقٍ رآه آخر ردّ. */
  remaining: number | null;
  /** حدّ الطلبات في النافذة (RateLimit-Policy q=). */
  limit: number | null;
  /** وقت نهاية نافذة الحدود (epoch ms). */
  windowResetAt: number | null;
  /** وقت آخر قراءة للترويسات. */
  checkedAt: number;
  /** طلبات أُرسلت بعد آخر قراءة (تُخصم من `remaining`). */
  requestsSinceCheck: number;
  /** المفتاح مرفوض (401). نتجاهله ونستمر كزائر. */
  tokenInvalid: boolean;
  /** إيقاف Hugging Face مؤقتاً حتى هذا الوقت (429/403). */
  blockedUntil: number;
  lastStatus: number | null;
}

const todayKey = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const emptyState = (): HfQuotaState => ({
  day: todayKey(),
  requests: 0,
  bytes: 0,
  remaining: null,
  limit: null,
  windowResetAt: null,
  checkedAt: 0,
  requestsSinceCheck: 0,
  tokenInvalid: false,
  blockedUntil: 0,
  lastStatus: null,
});

let memory: HfQuotaState | null = null;

function readState(): HfQuotaState {
  if (typeof localStorage === "undefined") return memory ?? (memory = emptyState());
  try {
    const raw = localStorage.getItem(STATE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<HfQuotaState>) : null;
    const base = { ...emptyState(), ...(parsed ?? {}) };
    if (base.day !== todayKey()) {
      // يوم جديد: نُصفّر العدّادات اليومية ونُبقي قراءة الحدود إن كانت نافذتها مستمرة.
      base.day = todayKey();
      base.requests = 0;
      base.bytes = 0;
    }
    return base;
  } catch {
    return emptyState();
  }
}

function writeState(state: HfQuotaState): void {
  memory = state;
  if (typeof localStorage !== "undefined") {
    try { localStorage.setItem(STATE_KEY, JSON.stringify(state)); } catch { /* ممتلئ أو محظور */ }
  }
  if (typeof window !== "undefined") {
    try { window.dispatchEvent(new CustomEvent(HF_QUOTA_EVENT)); } catch { /* ignore */ }
  }
}

export function getHfQuotaState(): HfQuotaState {
  if (!memory) memory = readState();
  return memory;
}

/** يقرأ ترويسات RateLimit الخاصة بـ Hugging Face: "api";r=0;t=55 */
export function parseRateLimitHeaders(getHeader: (name: string) => string | null): RateLimitInfo | null {
  const raw = getHeader("ratelimit");
  if (!raw) return null;
  const group = raw.split(",").map((part) => part.trim()).find((part) => part.includes('"api"')) ?? raw;
  const remaining = /(?:^|;)r=(\d+)/.exec(group);
  if (!remaining) return null;
  const reset = /(?:^|;)t=(\d+)/.exec(group);
  const policy = getHeader("ratelimit-policy") ?? "";
  const limit = /(?:^|;)q=(\d+)/.exec(policy);
  return {
    remaining: Number(remaining[1]),
    limit: limit ? Number(limit[1]) : null,
    resetInSeconds: reset ? Number(reset[1]) : null,
  };
}

/**
 * يسجّل ردّاً من Hugging Face: يزيد عدّاد الطلبات، ويحفظ الحدود،
 * ويحجز تحويلاً إلى Archive عند 429 أو 403.
 */
export function noteHfResponse(status: number, headers?: Headers | null): void {
  const state = getHfQuotaState();
  state.requests += 1;
  state.requestsSinceCheck += 1;
  state.lastStatus = status;

  const info = headers ? parseRateLimitHeaders((name) => headers.get(name)) : null;
  const now = Date.now();
  if (info) {
    state.remaining = info.remaining;
    if (info.limit !== null) state.limit = info.limit;
    state.checkedAt = now;
    state.requestsSinceCheck = 0;
    if (info.resetInSeconds !== null) state.windowResetAt = now + info.resetInSeconds * 1000;
  }

  if (status === 401) state.tokenInvalid = true;
  if (status === 429 || status === 403) {
    const waitMs = info?.resetInSeconds ? info.resetInSeconds * 1000 : DEFAULT_BLOCK_MS;
    state.blockedUntil = Math.max(state.blockedUntil, now + Math.min(waitMs, 15 * 60_000));
  }
  writeState(state);
}

/** يضيف بايتات نُزّلت من Hugging Face إلى عدّاد اليوم. */
export function noteHfBytes(bytes: number): void {
  if (!Number.isFinite(bytes) || bytes <= 0) return;
  const state = getHfQuotaState();
  state.bytes += Math.round(bytes);
  writeState(state);
}

export function getHfToken(): string {
  const fromEnv = (import.meta.env.VITE_HF_TOKEN as string | undefined)?.trim();
  if (fromEnv) return fromEnv;
  if (typeof localStorage === "undefined") return "";
  return (localStorage.getItem(TOKEN_KEY) ?? "").trim();
}

export function setHfToken(token: string): void {
  const clean = token.trim();
  if (typeof localStorage === "undefined") return;
  if (clean) localStorage.setItem(TOKEN_KEY, clean);
  else localStorage.removeItem(TOKEN_KEY);
  const state = getHfQuotaState();
  state.tokenInvalid = false;
  state.checkedAt = 0;
  state.requestsSinceCheck = 0;
  writeState(state);
}

export function clearHfToken(): void {
  setHfToken("");
  resetHfQuotaStats();
}

/** يمسح عدّادات اليوم وقراءة الحدود (لا يمسح المفتاح). */
export function resetHfQuotaStats(): void {
  const state = emptyState();
  writeState(state);
}

/** عدد الطلبات المتبقية فعلياً الآن (بعد خصم طلباتنا الأخيرة). */
export function getRemainingRequests(): number | null {
  const s = getHfQuotaState();
  if (s.remaining === null) return null;
  if (s.windowResetAt !== null && s.windowResetAt <= Date.now()) {
    // انتهت النافذة والحدّ عاد. إن لم نعرف حجمه فالرقم مجهول لا صفر،
    // حتى لا يبقى الصوت على Archive بلا سبب.
    return s.limit ?? null;
  }
  return Math.max(0, s.remaining - s.requestsSinceCheck);
}

/** هل يجب استخدام Archive الآن بدل Hugging Face؟ */
export function hfQuotaExhausted(): boolean {
  const s = getHfQuotaState();
  const now = Date.now();
  if (s.blockedUntil > now) return true;
  if (s.bytes >= HF_DAILY_BYTES_BUDGET) return true;
  if (s.tokenInvalid) return false; // المفتاح مرفوض: نستمر كزائر بلا توقّف
  const remaining = getRemainingRequests();
  return remaining !== null && remaining <= RESERVE_REQUESTS;
}

/** سبب التحويل إلى Archive — لنصّ واضح في الواجهة. */
export function getHfQuotaReason(): "none" | "rate-limit" | "daily-budget" | "requests" {
  const s = getHfQuotaState();
  const now = Date.now();
  if (s.blockedUntil > now) return "rate-limit";
  if (s.bytes >= HF_DAILY_BYTES_BUDGET) return "daily-budget";
  if (!s.tokenInvalid && s.remaining !== null) {
    const remaining = getRemainingRequests();
    if (remaining !== null && remaining <= RESERVE_REQUESTS && (s.windowResetAt === null || s.windowResetAt > now)) return "requests";
  }
  return "none";
}

export interface VerifyResult {
  ok: boolean;
  user?: string;
  role?: string;
  error?: string;
}

let verifying: Promise<VerifyResult> | null = null;

/**
 * يتحقّق من المفتاح ويقرأ حصته من `whoami-v2`
 * (أول ردّ يحمل ترويسات الحدود الخاصة بالحساب).
 */
export function verifyHfToken(): Promise<VerifyResult> {
  if (verifying) return verifying;
  const token = getHfToken();
  if (!token) {
    return Promise.resolve({ ok: false, error: "no-token" });
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  verifying = (async (): Promise<VerifyResult> => {
    try {
      const res = await fetch("https://huggingface.co/api/whoami-v2", {
        headers: { Authorization: `Bearer ${token}` },
        signal: controller.signal,
        cache: "no-store",
      });
      noteHfResponse(res.status, res.headers);
      if (!res.ok) {
        return { ok: false, error: res.status === 401 ? "رقم المفتاح غير صحيح أو منتهٍ" : `HTTP ${res.status}` };
      }
      const data = (await res.json()) as { name?: string; auth?: { accessToken?: { role?: string } } };
      return { ok: true, user: data?.name ?? "", role: data?.auth?.accessToken?.role ?? "" };
    } catch {
      return { ok: false, error: "تعذّر الاتصال بسيرفر Hugging Face" };
    } finally {
      clearTimeout(timeout);
      verifying = null;
    }
  })();
  return verifying;
}

/** يفحص الحصة إن مرّ وقت طويل على آخر قراءة — بلا انتظار ولا تعطيل. */
export function refreshHfQuotaIfStale(): void {
  if (!getHfToken()) return;
  const state = getHfQuotaState();
  if (state.tokenInvalid) return;
  if (Date.now() - state.checkedAt < CHECK_TTL_MS) return;
  void verifyHfToken();
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 م.ب";
  const mb = bytes / (1024 * 1024);
  if (mb < 1024) return `${mb.toFixed(mb < 10 ? 1 : 0)} م.ب`;
  return `${(mb / 1024).toFixed(2)} ج.ب`;
}

export interface HfQuotaSummary {
  hasToken: boolean;
  tokenInvalid: boolean;
  remaining: number | null;
  limit: number | null;
  resetInMs: number | null;
  bytesToday: number;
  requestsToday: number;
  dailyBudget: number;
  exhausted: boolean;
  reason: ReturnType<typeof getHfQuotaReason>;
}

export function getHfQuotaSummary(): HfQuotaSummary {
  const s = getHfQuotaState();
  return {
    hasToken: Boolean(getHfToken()),
    tokenInvalid: s.tokenInvalid,
    remaining: getRemainingRequests(),
    limit: s.limit,
    resetInMs: s.windowResetAt ? Math.max(0, s.windowResetAt - Date.now()) : null,
    bytesToday: s.bytes,
    requestsToday: s.requests,
    dailyBudget: HF_DAILY_BYTES_BUDGET,
    exhausted: hfQuotaExhausted(),
    reason: getHfQuotaReason(),
  };
}
