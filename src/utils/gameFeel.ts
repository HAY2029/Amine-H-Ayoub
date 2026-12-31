/**
 * إحساس اللعب الخفيف: الوضع الخفيف للأجهزة القديمة، واحترام prefers-reduced-motion،
 * والاهتزاز الخفيف الاختياري عند دعم الجهاز.
 */

declare const __REDMI_A2_COMPAT__: boolean | undefined;

const LITE_KEY = "mushaf:gameLite:v1";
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

function isLowEndDevice(): boolean {
  try {
    const nav = navigator as Navigator & { deviceMemory?: number };
    const mem = nav.deviceMemory;
    const cores = nav.hardwareConcurrency;
    if (typeof mem === "number" && mem > 0 && mem <= 2) return true;
    if (typeof cores === "number" && cores > 0 && cores <= 2) return true;
  } catch { /* ignore */ }
  return false;
}

function applyLiteAttribute(on: boolean): void {
  try {
    if (typeof document !== "undefined") {
      document.documentElement.dataset.gameLite = on ? "true" : "false";
    }
  } catch { /* ignore */ }
}

export function getLiteMode(): boolean {
  if (typeof __REDMI_A2_COMPAT__ !== "undefined" && __REDMI_A2_COMPAT__) return true;
  try {
    const raw = localStorage.getItem(LITE_KEY);
    if (raw === "1") return true;
    if (raw === "0") return false;
  } catch { /* ignore */ }
  return isLowEndDevice() || prefersReducedMotion();
}

export function setLiteMode(on: boolean): boolean {
  try { localStorage.setItem(LITE_KEY, on ? "1" : "0"); } catch { /* ignore */ }
  applyLiteAttribute(on);
  if (typeof window !== "undefined") {
    try { window.dispatchEvent(new CustomEvent(LITE_EVENT, { detail: on })); } catch { /* ignore */ }
  }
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

// اضبط خاصية Lite Mode على المستند عند التحميل.
applyLiteAttribute(getLiteMode());
