import { invoke, convertFileSrc } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { isKidsMode, hasKidsPin } from "@/data/kidsLock";

/** هل نعمل داخل بيئة Tauri الأصلية (حاسوب أو هاتف)؟ */
export const isTauriRuntime = (): boolean => {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
};

/** اسم قديم محفوظ للتوافق مع بقية الملفات. */
export const isTauri = (): boolean => isTauriRuntime();

/** Tauri على الحاسوب فقط (ليس Android ولا iOS). */
export const isDesktopTauri = (): boolean => {
  if (!isTauriRuntime()) return false;
  try {
    const ua = typeof navigator !== "undefined" ? navigator.userAgent || "" : "";
    if (/Android|iPhone|iPad|iPod|Mobile/i.test(ua)) return false;
    const platform = typeof navigator !== "undefined" ? (navigator.platform || "") : "";
    if (/Android|iPhone|iPad|iPod/i.test(platform)) return false;
    return true;
  } catch {
    return false;
  }
};

/**
 * تطبيع رابط واتساب إلى https://wa.me/<digits> مع الحفاظ على ?text=.
 * يقبل: رقماً (بمسافات أو + أو 00 بادئة)، أو whatsapp://send?phone=...&text=...،
 * أو رابط wa.me جاهزاً. لا يضيف رمز دولة لرقم محلي يبدأ بـ 0.
 */
export function normalizeWhatsAppUrl(input: string): string {
  const raw = String(input ?? "").trim();
  if (!raw) return "";

  let phone = "";
  let text = "";

  let parsed: URL | null = null;
  try {
    parsed = new URL(raw);
  } catch {
    parsed = null;
  }

  if (parsed) {
    if (parsed.protocol === "whatsapp:") {
      phone = parsed.searchParams.get("phone") || "";
      text = parsed.searchParams.get("text") || "";
    } else if (/(^|\.)wa\.me$/i.test(parsed.hostname) || /(^|\.)whatsapp\.com$/i.test(parsed.hostname)) {
      phone = parsed.searchParams.get("phone") || parsed.pathname.replace(/[^0-9]/g, "");
      text = parsed.searchParams.get("text") || "";
    } else {
      // رابط خارجي آخر: نعيده كما هو حتى لا نفسد وجهته
      return raw;
    }
  } else {
    // رقم خام أو رقم مع استعلام نصي
    const [numPart, queryPart] = raw.split("?");
    phone = numPart || "";
    if (queryPart) {
      try {
        text = new URLSearchParams(queryPart).get("text") || "";
      } catch {
        text = "";
      }
    }
  }

  let digits = String(phone).replace(/[^\d+]/g, "");
  if (digits.startsWith("+")) digits = digits.slice(1);
  if (digits.startsWith("00")) digits = digits.slice(2);
  digits = digits.replace(/\D/g, "");

  const base = digits ? `https://wa.me/${digits}` : "https://wa.me/";
  if (!text) return base;
  return `${base}?text=${encodeURIComponent(text)}`;
}

/** نسخ نص إلى الحافظة مع بديل للمتصفحات القديمة. */
async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* نجرّب الطريقة البديلة */
  }
  try {
    if (typeof document === "undefined") return false;
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "true");
    area.style.cssText = "position:fixed;top:-1000px;right:-1000px;opacity:0;";
    document.body.appendChild(area);
    area.select();
    const ok = typeof document.execCommand === "function" ? document.execCommand("copy") : false;
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

async function notifyLinkCopied(url: string): Promise<void> {
  const copied = await copyTextToClipboard(url);
  try {
    const { toast } = await import("@/hooks/use-toast");
    toast({
      title: copied ? "تم نسخ الرابط" : "تعذّر فتح الرابط",
      description: copied ? "الصقه في المتصفح أو تطبيق واتساب لفتحه." : url,
    });
  } catch {
    /* الإشعار تحسيني فقط */
  }
}

/**
 * فتح رابط خارجي بأمان على Tauri (حاسوب/هاتف) والويب.
 * يعيد true إن سُلّم الرابط لفتّاح خارجي/متصفح، وfalse إن انتهى إلى نسخ الرابط فقط.
 */
export async function openExternalLink(url: string): Promise<boolean> {
  const raw = String(url ?? "").trim();
  if (!raw) return false;

  // الخروج من وضع ملء الشاشة أولاً لضمان فتح الروابط الخارجية بشكل صحيح
  if (typeof document !== "undefined" && document.fullscreenElement) {
    try {
      await document.exitFullscreen();
    } catch {
      /* ignore */
    }
  }

  if (isTauriRuntime()) {
    try {
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      const appWindow = getCurrentWindow();
      if (await appWindow.isFullscreen()) {
        await appWindow.setFullscreen(false);
      }
    } catch (e) {
      console.warn("Failed to exit Tauri fullscreen:", e);
    }

    const attempts: string[] = [raw];
    if (/^whatsapp:/i.test(raw)) {
      const alt = normalizeWhatsAppUrl(raw);
      if (alt && alt !== raw) attempts.push(alt);
    }
    for (const attempt of attempts) {
      try {
        const { openUrl } = await import("@tauri-apps/plugin-opener");
        await openUrl(attempt);
        return true;
      } catch (e) {
        console.warn("plugin-opener openUrl failed:", e);
      }
      try {
        await invoke("plugin:opener|open_url", { url: attempt });
        return true;
      } catch (e) {
        console.warn("opener invoke failed:", e);
      }
    }

    // محاولة داخل WebView قبل الاستسلام
    try {
      window.open(raw, "_blank", "noopener,noreferrer");
      return true;
    } catch (e) {
      console.warn("window.open in Tauri failed:", e);
    }

    await notifyLinkCopied(raw);
    return false;
  }

  if (typeof window !== "undefined") {
    try {
      // مع noopener يعيد المتصفح null رغم نجاح الفتح، لذلك لا نعتبر null فشلاً
      window.open(raw, "_blank", "noopener,noreferrer");
      return true;
    } catch (e) {
      console.warn("window.open failed:", e);
    }
    await notifyLinkCopied(raw);
    return false;
  }
  return false;
}

// ── وضع المالك (المطوّر): يفتح لصاحب التطبيق المصحفَ وأدوات المحتوى لإكمال العمل ──
const OWNER_KEY = "mushaf:devReader";
/** هل وضع المالك مُفعَّل على هذا الجهاز؟ */
export const isMushafDevEnabled = (): boolean => {
  try { return localStorage.getItem(OWNER_KEY) === "1"; } catch { return false; }
};
export const setMushafDev = (on: boolean): void => {
  try { localStorage.setItem(OWNER_KEY, on ? "1" : "0"); } catch { /* ignore */ }
  if (typeof window !== "undefined") window.dispatchEvent(new Event("mushaf:ownermode"));
};
/** المصحف مُتاح لجميع المستخدمين الآن. */
export const shouldHideMushaf = (): boolean => false;

export interface DownloadProgressPayload {
  surah_number: number;
  progress: number;
  status: "downloading" | "completed" | "error";
  downloaded_bytes?: number;
  total_bytes?: number;
}

/**
 * Checks if a Surah audio is downloaded locally.
 */
export async function checkOfflineStatus(surahNumber: number): Promise<boolean> {
  if (!isTauri()) return false;
  try {
    return await invoke<boolean>("check_offline_status", { surahNumber });
  } catch (e) {
    console.error("check_offline_status error:", e);
    return false;
  }
}

/**
 * Gets the local asset URL for a downloaded Surah audio.
 */
export async function getOfflineAudioUrl(surahNumber: number): Promise<string | null> {
  if (!isTauri()) return null;
  try {
    const path = await invoke<string>("get_offline_audio_url", { surahNumber });
    return convertFileSrc(path);
  } catch (e) {
    console.error("get_offline_audio_url error:", e);
    return null;
  }
}

/**
 * Initiates the download of a Surah audio in the Rust backend.
 */
export async function downloadSurah(audioUrl: string, surahNumber: number): Promise<string | null> {
  if (!isTauri()) return null;
  try {
    return await invoke<string>("download_surah", { audioUrl, surahNumber });
  } catch (e) {
    console.error("download_surah error:", e);
    return null;
  }
}

/**
 * Listens to download progress events emitted by the Rust backend.
 */
export function listenToDownloadProgress(
  onProgress: (payload: DownloadProgressPayload) => void
): () => void {
  if (!isTauri()) return () => {};

  let unsubscribe: (() => void) | null = null;
  let disposed = false;

  listen<DownloadProgressPayload>("download-progress", (event) => {
    onProgress(event.payload);
  })
    .then((unsub) => {
      // إن طُلب الإلغاء قبل اكتمال التسجيل نُزيل المستمع فوراً بدل تسريبه
      if (disposed) {
        try { unsub(); } catch { /* ignore */ }
      } else {
        unsubscribe = unsub;
      }
    })
    .catch((e) => {
      console.warn("listen download-progress failed:", e);
    });

  return () => {
    disposed = true;
    try { unsubscribe?.(); } catch { /* ignore */ }
    unsubscribe = null;
  };
}

let bypassCloseLock = false;

/**
 * Intercepts Tauri window close requests when Kids Mode is active.
 */
export async function setupTauriCloseHandler(onRequestUnlock: () => void): Promise<() => void> {
  if (!isTauri()) return () => {};
  try {
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    const appWindow = getCurrentWindow();
    const unlisten = await appWindow.onCloseRequested(async (event) => {
      if (bypassCloseLock) {
        // Legitimate close confirmed by user/parent - do not intercept!
        return;
      }
      if (isKidsMode() && hasKidsPin()) {
        event.preventDefault();
        onRequestUnlock();
      }
    });
    return unlisten;
  } catch (e) {
    console.warn("Tauri close handler setup:", e);
    return () => {};
  }
}

/**
 * Closes the application completely (Tauri native exit / window destroy).
 */
export async function closeTauriApp(): Promise<void> {
  bypassCloseLock = true;
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("mushaf:flush_time"));
  }
  if (isTauri()) {
    try {
      await invoke("exit_app");
      return;
    } catch {
      try {
        const { getCurrentWindow } = await import("@tauri-apps/api/window");
        const appWindow = getCurrentWindow();
        await appWindow.destroy();
        return;
      } catch (e) {
        console.error("Failed to destroy Tauri window:", e);
      }
    }
  }
  // في المتصفح لا يمكن إغلاق نافذة لم يفتحها السكربت ("Scripts may close only the windows
  // that were opened by them")، لذا لا نستدعي window.close() خارج Tauri.
  // (في Tauri تمّت المحاولة أعلاه عبر exit_app / destroy.)
}

/**
 * Opens an external URL safely in default system browser across Tauri desktop, mobile, and web.
 */
export async function openExternalUrl(url: string): Promise<void> {
  await openExternalLink(url);
}

/**
 * Saves a base64 image string to the user's Downloads folder on Tauri.
 */
export async function saveBase64Image(base64Data: string, filename: string): Promise<string | null> {
  if (!isTauri()) return null;
  try {
    return await invoke<string>("save_base64_image", { base64Data, filename });
  } catch (e) {
    console.error("Failed to save image via Tauri:", e);
    return null;
  }
}

/** Saves a generated image natively when available, with a browser download fallback. */
export async function saveImageDataUrl(dataUrl: string, filename: string): Promise<string | null> {
  if (isTauri()) {
    //  على التطبيق الأصلي نحفظ الصورة مرة واحدة فقط في معرض الصور/الصور (بلا نسخة إضافية من المتصفح)
    return saveBase64Image(dataUrl.split(",")[1] || "", filename);
  }

  const link = document.createElement("a");
  link.download = filename;
  link.href = dataUrl;
  document.body.appendChild(link);
  link.click();
  link.remove();
  return null;
}
