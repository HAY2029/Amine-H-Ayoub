/**
 * إحساس اللعب الخفيف: الوضع الخفيف للأجهزة القديمة، واحترام prefers-reduced-motion،
 * والاهتزاز الخفيف الاختياري عند دعم الجهاز.
 */

declare const __REDMI_A2_COMPAT__: boolean | undefined;

export type PerformanceMode = "auto" | "lite" | "full";

const LITE_KEY = "mushaf:gameLite:v1";
const PERF_KEY = "mushaf:perfMode:v1";
const LITE_EVENT = "mushaf:gamelite";

export function prefersReducedMotion(): boolean {
  try {
    return typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : false;
  } catch {
    return false;
  }
}

/** يكشف تلقائياً الأجهزة الضعيفة أو القديمة دون التأثير على الأجهزة القوية. */
export function isLowEndDevice(): boolean {
  if (typeof __REDMI_A2_COMPAT__ !== "undefined" && __REDMI_A2_COMPAT__) return true;
  try {
    if (typeof navigator === "undefined") return false;
    const nav = navigator as Navigator & {
      deviceMemory?: number;
      connection?: { saveData?: boolean; effectiveType?: string };
    };
    const mem = nav.deviceMemory;
    const cores = nav.hardwareConcurrency;
    if (typeof mem === "number" && mem > 0 && mem <= 3) return true;
    if (typeof cores === "number" && cores > 0 && cores <= 4) return true;
    if (nav.connection?.saveData) return true;
    const net = nav.connection?.effectiveType;
    if (net === "slow-2g" || net === "2g") return true;
    if (typeof window !== "undefined" && typeof (window as unknown as { ResizeObserver?: unknown }).ResizeObserver !== "function") {
      return true;
    }
  } catch { /* ignore */ }
  return false;
}

export function getPerformanceMode(): PerformanceMode {
  try {
    const saved = localStorage.getItem(PERF_KEY);
    if (saved === "auto" || saved === "lite" || saved === "full") return saved;
    // توافق مع المفتاح السابق gameLite:v1
    const legacy = localStorage.getItem(LITE_KEY);
    if (legacy === "1") return "lite";
    if (legacy === "0") return "full";
  } catch { /* ignore */ }
  return "auto";
}

function resolveLiteForMode(mode: PerformanceMode): boolean {
  if (mode === "lite") return true;
  if (mode === "full") return false;
  return isLowEndDevice() || prefersReducedMotion();
}

function applyLiteAttribute(on: boolean, mode: PerformanceMode = getPerformanceMode()): void {
  try {
    if (typeof document !== "undefined") {
      document.documentElement.dataset.gameLite = on ? "true" : "false";
      document.documentElement.dataset.perfMode = mode;
    }
  } catch { /* ignore */ }
}

function notifyPerfChange(lite: boolean, mode: PerformanceMode): void {
  applyLiteAttribute(lite, mode);
  if (typeof window !== "undefined") {
    try {
      window.dispatchEvent(new CustomEvent(LITE_EVENT, { detail: { lite, mode } }));
    } catch { /* ignore */ }
  }
}

export function getLiteMode(): boolean {
  return resolveLiteForMode(getPerformanceMode());
}

/**
 * تهيئة وضع الأداء عند الإقلاع: إن لم تكن هناك قيمة محفوظة والجهاز ضعيف،
 * يُفعَّل الوضع الخفيف ويُحفظ في mushaf:perfMode:v1 حتى تبقى نفس النتيجة لاحقاً.
 */
export function initPerformanceMode(): PerformanceMode {
  let hasSaved = false;
  try {
    const saved = localStorage.getItem(PERF_KEY);
    if (saved === "auto" || saved === "lite" || saved === "full") hasSaved = true;
    else {
      const legacy = localStorage.getItem(LITE_KEY);
      if (legacy === "1" || legacy === "0") hasSaved = true;
    }
  } catch { /* ignore */ }

  if (!hasSaved && isLowEndDevice()) {
    return setPerformanceMode("lite");
  }
  return getPerformanceMode();
}

export function setPerformanceMode(mode: PerformanceMode): PerformanceMode {
  try {
    localStorage.setItem(PERF_KEY, mode);
    if (mode === "auto") localStorage.removeItem(LITE_KEY);
    else localStorage.setItem(LITE_KEY, mode === "lite" ? "1" : "0");
  } catch { /* ignore */ }
  notifyPerfChange(resolveLiteForMode(mode), mode);
  return mode;
}

export function setLiteMode(on: boolean): boolean {
  setPerformanceMode(on ? "lite" : "full");
  return on;
}

export function subscribeLiteMode(cb: (on: boolean) => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => cb(getLiteMode());
  window.addEventListener(LITE_EVENT, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(LITE_EVENT, handler);
    window.removeEventListener("storage", handler);
  };
}

export function isReducedMotionOrLite(): boolean {
  return getLiteMode() || prefersReducedMotion();
}

export function particleCount(full: number, lite: number): number {
  return isReducedMotionOrLite() ? Math.max(0, lite) : Math.max(0, full);
}

export function staggerDelayMs(index: number, step = 45): number {
  return isReducedMotionOrLite() ? 0 : index * step;
}

/** اهتزاز خفيف اختياري بعد فحص دعم الجهاز. */
export function lightVibrate(pattern: number | number[] = 12): void {
  try {
    if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
    if (prefersReducedMotion()) return;
    navigator.vibrate(pattern);
  } catch { /* ignore */ }
}

// اضبط خاصية الأداء التكيّفي على المستند عند التحميل.
applyLiteAttribute(getLiteMode(), getPerformanceMode());
