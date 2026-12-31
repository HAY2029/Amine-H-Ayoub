/**
 * ناقل أحداث الشخصيات الثلاث (سِراج، وِئام، حَكيم) وكاشفات الأعطال العامة.
 * يستخدم CustomEvent فقط، فلا يضيف أي عبء على إعادة رسم المصحف أو الألعاب.
 */

export type CompanionId = "siraj" | "wiam" | "hakim";
export type CompanionState = "idle" | "thinking" | "happy" | "helping" | "warning";
export type CompanionEventType =
  | "offline"
  | "online"
  | "sync-success"
  | "sync-error"
  | "sync-conflict"
  | "failure"
  | "download-request";

export interface CompanionEvent {
  type: CompanionEventType;
  id?: CompanionId;
  message?: string;
  detail?: any;
  at: number;
}

const COMPANION_EVENT = "mushaf:companion";

export function emitCompanionEvent(event: Omit<CompanionEvent, "at"> & { at?: number }): void {
  if (typeof window === "undefined") return;
  try {
    const payload: CompanionEvent = { ...event, at: event.at ?? Date.now() };
    window.dispatchEvent(new CustomEvent(COMPANION_EVENT, { detail: payload }));
  } catch { /* ignore */ }
}

export function subscribeCompanionEvents(cb: (event: CompanionEvent) => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = (e: Event) => {
    const detail = (e as CustomEvent<CompanionEvent>).detail;
    if (detail && typeof detail.type === "string") cb(detail);
  };
  window.addEventListener(COMPANION_EVENT, handler);
  return () => window.removeEventListener(COMPANION_EVENT, handler);
}

export function safeGetHashPath(): string {
  try {
    const raw = window.location.hash.replace(/^#/, "").split("?")[0];
    return raw || "/";
  } catch {
    return "/";
  }
}

export function emitFailure(raw: string, source: string): void {
  emitCompanionEvent({ type: "failure", id: "hakim", detail: { raw, source } });
}

let detectorsInstalled = false;

/** يثبّت مستمعي الأخطاء العامة (أخطاء التشغيل، الوعود المرفوضة، أخطاء الوسائط). */
export function installCompanionDetectors(): () => void {
  if (detectorsInstalled || typeof window === "undefined") return () => {};
  detectorsInstalled = true;

  const onError = (ev: ErrorEvent) => {
    const raw = `${ev.message || ""} ${ev.error ? String((ev.error as Error).message || ev.error) : ""}`.trim();
    if (raw) emitFailure(raw, "window");
  };
  const onRejection = (ev: PromiseRejectionEvent) => {
    const reason = ev.reason;
    const raw =
      reason && typeof reason === "object" && "message" in reason
        ? String((reason as { message?: string }).message || "")
        : String(reason || "");
    if (raw) emitFailure(raw, "promise");
  };
  const onMediaError = (ev: Event) => {
    const target = ev.target as HTMLMediaElement | null;
    if (!target || typeof target.tagName !== "string") return;
    if (target.tagName !== "AUDIO" && target.tagName !== "VIDEO") return;
    const err = target.error;
    emitFailure(`media error ${err ? err.code : ""} ${target.currentSrc || target.src || ""}`.trim(), "media");
  };

  window.addEventListener("error", onError);
  window.addEventListener("unhandledrejection", onRejection);
  document.addEventListener("error", onMediaError, true);

  return () => {
    window.removeEventListener("error", onError);
    window.removeEventListener("unhandledrejection", onRejection);
    document.removeEventListener("error", onMediaError, true);
    detectorsInstalled = false;
  };
}
