import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { getDeviceId } from "@/utils/deviceInfo";
import { supabaseUrl, supabaseAnonKey, hasValidSupabaseKey, supabaseConfigError, CLOUD_CONNECTION_ERROR } from "./supabaseEnv";
import { CLOUD_STORAGE_SHADING_ONLY, isShadingCloudKey } from "@/data/cloudScope";

// يُعاد تصديره هنا للتوافق مع من كان يستورده من هذا الملف؛
// أما من يحتاج الفحص فقط فيستورد من supabaseEnv كي لا يجذب حزمة Supabase كاملة.
export { hasValidSupabaseKey, supabaseUrl, supabaseAnonKey, supabaseConfigError, CLOUD_CONNECTION_ERROR };

/**
 * No-op query builder: every chained method returns itself, and
 * resolving the promise yields { data: null, error: null }.
 * This prevents 401 errors when no Supabase key is configured.
 */
const NOOP_RESULT = { data: null, error: null, count: null, status: 200, statusText: "OK" };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const noopBuilder: any = new Proxy(
  {},
  {
    get(_target, _prop) {
      // .then / .catch / .finally → make it thenable (Promise-like)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      if (_prop === "then") return (resolve: any) => Promise.resolve(NOOP_RESULT).then(resolve);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      if (_prop === "catch") return (reject: any) => Promise.resolve(NOOP_RESULT).catch(reject);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      if (_prop === "finally") return (cb: any) => Promise.resolve(NOOP_RESULT).finally(cb);
      // Any other chained call (.select, .eq, .single, .upsert, etc.) → return self
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return (..._args: any[]) => noopBuilder;
    },
  }
);

function isNewSupabaseApiKey(value: string): boolean {
  return value.startsWith('sb_publishable_') || value.startsWith('sb_secret_');
}

/**
 * قاطع دائرة للسحابة: إن فشل الاتصال بـ Supabase (CORS أو انقطاع الخدمة أو مشروع معلّق)
 * نتوقف عن إرسال الطلبات لخمس دقائق ونعمل محلياً، بدل تكرار أخطاء الشبكة في كل شاشة.
 */
let cloudDownUntil = 0;
const CLOUD_COOLDOWN_MS = 5 * 60 * 1000;

/** يستجيب كأن السيرفر ردّ بنجاح بلا بيانات — يحفظ عمل التطبيق محلياً بسلاسة */
function mockSupabaseResponse(init?: RequestInit): Response {
  const method = (init?.method || "GET").toUpperCase();
  const mockBody = method === "GET" || method === "HEAD" ? "[]" : "{}";
  return new Response(mockBody, {
    status: 200,
    statusText: "OK",
    headers: { "Content-Type": "application/json" },
  });
}

/**
 * هل نمنع هذا الطلب من الوصول إلى السيرفر؟
 * - أي رفع ملف إلى Storage ممنوع.
 * - الكتابة في جدول store مسموحة فقط لمفاتيح التظليل وربط التظليل بالصوت.
 * - المصادقة (auth) لا تُمسّ أبداً.
 */
function isBlockedCloudWrite(input: RequestInfo | URL, init?: RequestInit): boolean {
  const fallbackMethod = typeof Request !== "undefined" && input instanceof Request ? input.method : "GET";
  const method = (init?.method || fallbackMethod).toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return false;

  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (!url.includes("/rest/v1/") && !url.includes("/storage/v1/")) return false;

  // لا رفع صوت أو صور إلى Storage.
  if (url.includes("/storage/v1/")) return true;

  const table = url.split("/rest/v1/")[1]?.split("?")[0] ?? "";
  if (table !== "store") return true;

  const rawBody = typeof init?.body === "string" ? init.body : "";
  try {
    const parsed: unknown = JSON.parse(rawBody || "{}");
    const rows = Array.isArray(parsed) ? parsed : [parsed];
    return !rows.every((row) => isShadingCloudKey((row as { key?: unknown } | null)?.key));
  } catch {
    return true;
  }
}

function createSupabaseFetch(supabaseKey: string): typeof fetch {
  return async (input, init) => {
    // If device is offline, safely return empty response to prevent network failures
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      return mockSupabaseResponse(init);
    }

    // السحابة غير متاحة مؤقتاً (فشل سابق) → لا نكرر الطلبات الفاشلة
    if (Date.now() < cloudDownUntil) {
      return mockSupabaseResponse(init);
    }

    const headers = new Headers(
      typeof Request !== 'undefined' && input instanceof Request ? input.headers : undefined,
    );

    if (init?.headers) {
      new Headers(init.headers).forEach((value, key) => headers.set(key, value));
    }

    // New Supabase API keys are opaque strings, not bearer JWTs.
    if (isNewSupabaseApiKey(supabaseKey) && headers.get('Authorization') === `Bearer ${supabaseKey}`) {
      headers.delete('Authorization');
    }

    if (CLOUD_STORAGE_SHADING_ONLY && isBlockedCloudWrite(input, init)) {
      // السيرفر مخصص لملفات التظليل وربطها بالصوت: أي كتابة أخرى تبقى محلية.
      return mockSupabaseResponse(init);
    }

    headers.set('apikey', supabaseKey);
    try {
      const devId = getDeviceId();
      if (devId) {
        headers.set('x-device-id', devId);
      }
    } catch {
      // ignore
    }

    // مهلة أمان ذكية (4 ثوانٍ) لمنع تعليق التطبيق أو ظهور أخطاء ERR_TIMED_OUT في الكونسول
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 4000);
    // نربط إشارة الطلب الأصلية (إن وُجدت) بالمهلة كي لا يتجاوز الطلب 4 ثوانٍ أبداً
    const externalSignal = init?.signal;
    let detachExternal: (() => void) | null = null;
    if (externalSignal && typeof externalSignal.addEventListener === "function") {
      if (externalSignal.aborted) controller.abort();
      else {
        const onAbort = () => controller.abort();
        externalSignal.addEventListener("abort", onAbort, { once: true } as AddEventListenerOptions);
        detachExternal = () => {
          try { externalSignal.removeEventListener("abort", onAbort); } catch { /* ignore */ }
        };
      }
    }
    const signal = controller.signal;

    try {
      const response = await fetch(input, { ...init, headers, signal });
      clearTimeout(timeoutId);
      detachExternal?.();
      // عطل خادم/مشروع معلّق: نفعّل الهدنة كي لا تتكرر الطلبات الفاشلة
      if (response.status >= 500) {
        cloudDownUntil = Date.now() + CLOUD_COOLDOWN_MS;
      }
      return response;
    } catch {
      clearTimeout(timeoutId);
      detachExternal?.();
      // فشل الشبكة أو بطء الاتصال أو حجب CORS: يكمل التطبيق عمله محلياً دون تعليق أو إزعاج
      cloudDownUntil = Date.now() + CLOUD_COOLDOWN_MS;
      return mockSupabaseResponse(init);
    }
  };
}

function createSafeClient(): SupabaseClient {
  if (hasValidSupabaseKey()) {
    let devId = "";
    try { devId = getDeviceId(); } catch { /* ignore */ }

    return createClient(supabaseUrl, supabaseAnonKey, {
      realtime: {
        heartbeatIntervalMs: 30000,
        params: {
          eventsPerSecond: 2,
        },
      },
      global: {
        headers: {
          "Cache-Control": "no-cache",
          ...(devId ? { "x-device-id": devId } : {}),
        },
        fetch: createSupabaseFetch(supabaseAnonKey),
      },
    });
  }

  // When no key is available, return a proxy that silently no-ops every call.
  // This prevents ALL 401 errors across the entire app without touching each file.
  console.warn("[supabase] " + (supabaseConfigError() || "خدمة السحابة غير مهيّأة") + " — العمل محلياً بدون مزامنة.");
  return new Proxy({} as SupabaseClient, {
    get(_target, prop) {
      // .from(), .functions.invoke(), .auth, .storage, etc. → return noopBuilder
      if (prop === "functions") {
        return { invoke: () => Promise.resolve(NOOP_RESULT) };
      }
      if (prop === "from" || prop === "rpc") {
        return () => noopBuilder;
      }
      if (prop === "auth") {
        return {
          getSession: () => Promise.resolve({ data: { session: null }, error: null }),
          onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
        };
      }
      if (prop === "storage") {
        return { from: () => noopBuilder };
      }
      // Catch-all for any other property
      return () => noopBuilder;
    },
  });
}

// Create a safe supabase client - won't crash or make failing requests if credentials are missing
export const supabase = createSafeClient();
