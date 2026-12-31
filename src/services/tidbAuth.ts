const TOKEN_KEY = "mushaf:tidbAuthToken:v1";
const USER_KEY = "mushaf:tidbAuthUser:v1";

export interface TiDBUser { id: string; email: string; }

export function getToken(): string | null {
  try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
}

export function getUser(): TiDBUser | null {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

function setSession(token: string, user: TiDBUser) {
  try {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  } catch { /* ignore */ }
  window.dispatchEvent(new Event("mushaf:tidbAuthChange"));
}

export function clearSession() {
  try {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  } catch { /* ignore */ }
  window.dispatchEvent(new Event("mushaf:tidbAuthChange"));
}

/** ترجمة أخطاء الخادم المعروفة إلى رسائل عربية واضحة. */
const ERROR_MESSAGES: Record<string, string> = {
  "Email already registered": "هذا البريد مسجّل من قبل — جرّب تسجيل الدخول.",
  "Invalid credentials": "البريد الإلكتروني أو كلمة السر غير صحيحة.",
  "Email and password required": "اكتب البريد الإلكتروني وكلمة السر.",
  "Password too short": "كلمة السر قصيرة جداً (أقل من 6 أحرف).",
  "No token": "انتهت الجلسة — سجّل الدخول من جديد.",
  "Invalid session": "انتهت الجلسة — سجّل الدخول من جديد.",
  "Method not allowed": "الطلب غير مسموح لهذه الخدمة.",
  "Server error": "تعذّر إكمال العملية في الخادم.",
};

function translateError(raw: string | undefined, status: number): string {
  const text = (raw || "").trim();
  if (text && ERROR_MESSAGES[text]) return ERROR_MESSAGES[text];
  if (/DATABASE_URL/i.test(text)) return "خدمة الحساب غير مهيأة (DATABASE_URL غير موجود).";
  if (/Cannot read propert|undefined|is not a function|\bTypeError\b/i.test(text)) {
    return "حدث خطأ غير متوقع في الخادم — أعد المحاولة.";
  }
  if (/duplicate/i.test(text)) return "هذا البريد مسجّل من قبل — جرّب تسجيل الدخول.";
  if (text) return text;
  return `تعذّر إكمال العملية (استجابة الخادم ${status}).`;
}

/** تجاهل أي استجابة ناقصة: لا نقرأ user.id إلا بعد التأكد من وجود المستخدم. */
function normalizeUser(raw: any): TiDBUser | null {
  if (!raw || raw.id === undefined || raw.id === null) return null;
  return { id: String(raw.id), email: String(raw.email || "") };
}

type ParsedResponse = { data: any } | { error: string };

/**
 * يقرأ استجابة fetch كنص أولاً، ثم يحاول تحويله إلى JSON.
 * يمنع خطأ «Unexpected end of JSON input» عند ردود فارغة أو غير JSON (404/500/HTML).
 */
async function readJsonResponse(res: Response): Promise<ParsedResponse> {
  let text = "";
  try {
    text = await res.text();
  } catch {
    return { error: `تعذّر قراءة استجابة الخادم (${res.status}).` };
  }
  const contentType = (res.headers.get("content-type") || "").toLowerCase();
  const trimmed = text.trim();
  if (!trimmed) {
    return {
      error: res.ok
        ? `الخادم أرجع استجابة فارغة (${res.status}). تأكد أن مسارات /api تعمل.`
        : `الخادم أرجع خطأ بلا تفاصيل (${res.status}).`,
    };
  }
  if (contentType.includes("text/html") || trimmed.startsWith("<")) {
    return { error: `الخادم أرجع صفحة HTML بدل JSON (${res.status}). خدمة /api غير متاحة الآن.` };
  }
  try {
    return { data: JSON.parse(trimmed) };
  } catch {
    return { error: `استجابة الخادم ليست JSON صالحة (${res.status}).` };
  }
}

const AUTH_TIMEOUT_MS = 10000;

function isOfflineNow(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

async function fetchWithTimeout(input: string, init?: RequestInit, timeoutMs = AUTH_TIMEOUT_MS): Promise<Response> {
  if (typeof AbortController === "undefined") {
    return fetch(input, init);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => {
    try { controller.abort(); } catch { /* ignore */ }
  }, timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function formatNetworkError(e: unknown): string {
  if (isOfflineNow()) {
    return "لا يوجد اتصال بالإنترنت حالياً — يمكنك مواصلة استخدام المصحف والألعاب أوفلاين.";
  }
  if (e instanceof DOMException && e.name === "AbortError") {
    return "انتهت مهلة الاتصال بالخادم — تحقق من جودة الشبكة وأعد المحاولة.";
  }
  if (e instanceof Error && /abort/i.test(e.message)) {
    return "انتهت مهلة الاتصال بالخادم — تحقق من جودة الشبكة وأعد المحاولة.";
  }
  if (e instanceof Error && /failed to fetch|network|load failed/i.test(e.message)) {
    return "تعذّر الوصول إلى الخادم — تحقق من الاتصال بالإنترنت.";
  }
  return e instanceof Error ? `تعذّر الاتصال بالخادم: ${e.message}` : "تعذّر الاتصال بالخادم.";
}

export async function signUp(email: string, password: string): Promise<{ ok: true; user: TiDBUser } | { ok: false; error: string }> {
  if (isOfflineNow()) {
    return { ok: false, error: "لا يوجد اتصال بالإنترنت حالياً — لا يمكن إنشاء حساب الآن، لكن المصحف والألعاب متاحة أوفلاين." };
  }
  try {
    const res = await fetchWithTimeout("/api/auth/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    const parsed = await readJsonResponse(res);
    if ("error" in parsed) return { ok: false, error: parsed.error };
    const data = parsed.data;
    if (!res.ok || !data?.ok) return { ok: false, error: translateError(data?.error, res.status) };
    const user = normalizeUser(data?.user);
    if (!user || !data?.token) return { ok: false, error: "استجابة الخادم غير مكتملة — لم تصل بيانات الحساب. أعد المحاولة." };
    setSession(String(data.token), user);
    return { ok: true, user };
  } catch (e) {
    return { ok: false, error: formatNetworkError(e) };
  }
}

export async function signIn(email: string, password: string): Promise<{ ok: true; user: TiDBUser } | { ok: false; error: string }> {
  if (isOfflineNow()) {
    return { ok: false, error: "لا يوجد اتصال بالإنترنت حالياً — يمكنك متابعة استخدام المصحف والألعاب أوفلاين." };
  }
  try {
    const res = await fetchWithTimeout("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    const parsed = await readJsonResponse(res);
    if ("error" in parsed) return { ok: false, error: parsed.error };
    const data = parsed.data;
    if (!res.ok || !data?.ok) return { ok: false, error: translateError(data?.error, res.status) };
    const user = normalizeUser(data?.user);
    if (!user || !data?.token) return { ok: false, error: "استجابة الخادم غير مكتملة — لم تصل بيانات الحساب. أعد المحاولة." };
    setSession(String(data.token), user);
    return { ok: true, user };
  } catch (e) {
    return { ok: false, error: formatNetworkError(e) };
  }
}

export async function signOut(): Promise<void> {
  const token = getToken();
  try {
    if (token && !isOfflineNow()) {
      await fetchWithTimeout("/api/auth/logout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      }, 4000);
    }
  } catch { /* ignore — clear local session anyway */ }
  clearSession();
}

export async function getCurrentUser(): Promise<TiDBUser | null> {
  const token = getToken();
  if (!token) return null;
  if (isOfflineNow()) return getUser();
  try {
    const res = await fetchWithTimeout(`/api/auth/me?token=${encodeURIComponent(token)}`, undefined, 6000);
    const parsed = await readJsonResponse(res);
    if ("error" in parsed) return getUser();
    const data = parsed.data;
    if (!res.ok || !data?.ok) {
      if (res.status === 401 || res.status === 403 || data?.error === "Invalid session" || data?.error === "No token") {
        clearSession();
        return null;
      }
      return getUser();
    }
    const user = normalizeUser(data?.user);
    if (!user) {
      clearSession();
      return null;
    }
    // refresh stored user
    try { localStorage.setItem(USER_KEY, JSON.stringify(user)); } catch { /* ignore */ }
    return user;
  } catch {
    return getUser();
  }
}

export function onAuthStateChange(cb: (user: TiDBUser | null) => void): () => void {
  const handler = () => cb(getUser());
  window.addEventListener("mushaf:tidbAuthChange", handler);
  // initial
  void getCurrentUser().then(cb);
  return () => window.removeEventListener("mushaf:tidbAuthChange", handler);
}
