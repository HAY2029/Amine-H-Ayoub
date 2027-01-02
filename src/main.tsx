import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { SupportErrorBoundary } from "./components/SupportErrorBoundary";
// توقيتات مقاطع المعلم والطفل (ملفات «صوتي») تُدمج في مربعات تظليل المصحف قبل أي عرض
import "./data/shading/segmentTimingsRuntime";
// @ts-ignore - virtual module
// @ts-ignore - virtual:pwa-register is provided by vite-plugin-pwa at build time
import { registerSW } from "virtual:pwa-register";
import { initCloudAudioAvailability } from "./data/audioUrls";
import { warmUpGameVoices } from "./utils/gameVoice";
import { initAnalytics } from "./utils/posthog";
import { startReminderScheduler } from "./utils/notifications";
import { initPerformanceMode } from "./utils/gameFeel";

// الوضع الخفي/الاقتصادي: يُفعَّل ويُحفظ تلقائياً على الأجهزة الضعيفة قبل أول رسم.
try { initPerformanceMode(); } catch { /* ignore */ }

// Early error reporting (delegates to index.html overlay when available)
function reportBootError(kind: string, err: unknown) {
  try {
    const w = window as unknown as { __showBootError?: (k: string, e: unknown) => void };
    if (typeof w.__showBootError === "function") {
      w.__showBootError(kind, err);
      return;
    }
    const root = document.getElementById("root");
    if (root && root.children.length > 0 && kind === "unhandledrejection") return;
    const msg =
      err && typeof err === "object" && "message" in err
        ? `${String((err as { message?: unknown }).message ?? err)}`
        : String(err ?? "Unknown error");
    const box = document.createElement("div");
    box.setAttribute("dir", "ltr");
    box.style.cssText =
      "position:fixed;top:0;right:0;bottom:0;left:0;z-index:2147483647;" +
      "background:#fff7ed;color:#7c2d12;padding:16px;overflow:auto;" +
      "font-family:monospace;font-size:12px;white-space:pre-wrap;word-break:break-word;";
    box.textContent = `[${kind}]\n${msg}`;
    (document.body || document.documentElement).appendChild(box);
  } catch { /* ignore */ }
}

if (typeof window !== "undefined") {
  window.onerror = (message, source, lineno, colno, error) => {
    reportBootError("window.onerror", error || `${String(message)} (${source}:${lineno}:${colno})`);
    return false;
  };
  window.addEventListener("unhandledrejection", (event) => {
    reportBootError("unhandledrejection", event.reason ?? event);
  });
}

// PWA: Guard against iframe/preview/Tauri contexts
const isTauriEnv = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

const isInIframe = (() => {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
})();

const isPreviewHost =
  window.location.hostname.includes("id-preview--") ||
  window.location.hostname.includes("lovableproject.com");

try {
  if ((isTauriEnv || isPreviewHost || isInIframe) && "serviceWorker" in navigator) {
    navigator.serviceWorker?.getRegistrations?.().then((registrations) => {
      registrations.forEach((r) => {
        try { r.unregister(); } catch { /* ignore */ }
      });
    }).catch(() => { /* ignore */ });
  }
} catch { /* ignore */ }

// Register service worker in web production only (not inside Tauri APK)
try {
  if ("serviceWorker" in navigator && !isTauriEnv && !isPreviewHost && !isInIframe) {
    registerSW({ immediate: true });
  }
} catch { /* ignore */ }

/** تُنفّذ عمليات التهيئة الخلفية دون حجب العرض / الاستجابة للواجهة. */
function runBackgroundWarmup() {
  // صوت التشجيع في الخلفية من أول دخول — بهدوء وبلا أي رسالة خطأ
  try { warmUpGameVoices(); } catch { /* ignore */ }

  // جلب قائمة التلاوات المتوفرة من السيرفر يجري في الخلفية دون حجب فتح التطبيق
  try { initCloudAudioAvailability().catch(() => { /* ignore */ }); } catch { /* ignore */ }

  // دقائق التلاوة تُسجَّل مؤرّخة من مسارات الحفظ نفسها (addReadingMinutes)
  // فلا حاجة لعدّاد منفصل هنا — تجنّباً للاحتساب المزدوج في التقرير الأسبوعي.

  // تحليلات PostHog تُحمَّل في الخلفية بعد الموافقة فقط (بدون حجب العرض)
  try { initAnalytics(); } catch { /* ignore */ }

  // محرّك التذكير اليومي بالورد القرآني (إشعار محلي في الوقت الذي ضبطه ولي الأمر)
  try { startReminderScheduler(); } catch { /* ignore */ }
}

async function bootstrap() {
  try {
    const rootEl = document.getElementById("root");
    if (!rootEl) {
      reportBootError("bootstrap", new Error("Missing #root element"));
      return;
    }
    // الأداء: عرض التطبيق فوراً بدون أي انتظار
    createRoot(rootEl).render(
      <React.StrictMode>
        <SupportErrorBoundary>
          <App />
        </SupportErrorBoundary>
      </React.StrictMode>,
    );
  } catch (err) {
    reportBootError("bootstrap", err);
    return;
  }

  // تنفيذ التسخين الخلفية في إطار تبديل الرسوم (idle) أو في الخلفية،
  // دون حجب الإطلاق وإظهار شاشة فارغة للشاشة الأولى.
  if (typeof requestIdleCallback === "function") {
    requestIdleCallback(runBackgroundWarmup, { timeout: 3000 });
  } else {
    // fallback: صغيرة لتجنّب تعليق الواجهة
    setTimeout(runBackgroundWarmup, 0);
  }
}

bootstrap();
