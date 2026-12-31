/**
 * إصلاحات «حَكيم» الآمنة: إعادة تهيئة الصوت، مسح الجزء التالف من الكاش فقط،
 * فحص مساحة التخزين، وتفعيل الوضع الخفيف. لا يمس أي إصلاح تقدّم الطفل أو النجوم أو الحساب.
 */

import { resetGameAudio, unlockGameAudio } from "../utils/gameAudio";
import { setLiteMode } from "../utils/gameFeel";

export type FailureKind = "audio-decode" | "cache-corrupt" | "storage-full" | "object-url" | "performance" | "unknown";

export interface FailureInfo {
  kind: FailureKind;
  title: string;
  message: string;
  technical: string;
}

export function classifyFailure(raw: string): FailureKind {
  const text = String(raw || "");
  if (/quota|quotaexceeded|storage.{0,12}full|ns_error_dom_quota/i.test(text)) return "storage-full";
  if (/decode|encoding|mediasource|not\s?supported|media error|media_err|audio.{0,20}(fail|error)|demux/i.test(text)) return "audio-decode";
  if (/object\s?url|blob:.*(revoked|not found)|err_file_not_found|null.{0,10}objecturl/i.test(text)) return "object-url";
  if (/cache|service.?worker|failed to fetch dynamically|chunk|integrity/i.test(text)) return "cache-corrupt";
  if (/lag|jank|long task|frame drop|slow device|frozen/i.test(text)) return "performance";
  return "unknown";
}

export function describeFailure(raw: string, kindOverride?: FailureKind): FailureInfo {
  const kind = kindOverride || classifyFailure(raw);
  switch (kind) {
    case "audio-decode":
      return {
        kind,
        title: "تعذّر تشغيل الصوت",
        message: "الملف الصوتي المحلي لم يُقرأ جيداً، أو محرك الصوت توقّف. اضغط «إعادة تهيئة الصوت» ثم جرّب مرة أخرى.",
        technical: raw,
      };
    case "storage-full":
      return {
        kind,
        title: "مساحة التخزين ممتلئة",
        message: "مساحة الجهاز المخصّصة للتطبيق قاربت الامتلاء، لذلك لم يُحفظ التعديل الأخير. امسح الجزء التالف من الكاش فقط، ثم أعد المحاولة.",
        technical: raw,
      };
    case "object-url":
      return {
        kind,
        title: "رابط الملف المؤقّت انتهى",
        message: "رابط مؤقّت لملف صوتي انتهى مفعوله. إعادة تهيئة الصوت تعيد قراءة الملف المحلي من جديد.",
        technical: raw,
      };
    case "cache-corrupt":
      return {
        kind,
        title: "جزء من الكاش تالف",
        message: "جزء من ملفات التطبيق المخزّنة لا يقرأ. امسح الجزء التالف فقط — تقدّم الطفل والنجوم والحساب لن تُمس.",
        technical: raw,
      };
    case "performance":
      return {
        kind,
        title: "الجهاز بطيء قليلاً",
        message: "التطبيق يعمل لكن الجهاز ثقيل. فعّل الوضع الخفيف لتقليل الجسيمات والتأثيرات.",
        technical: raw,
      };
    default:
      return {
        kind,
        title: "حدث عطل أثناء التشغيل",
        message: "لم نتعرّف على سبب محدد، والبيانات المحفوظة آمنة. جرّب الإصلاحات الآمنة أو أعد فتح التطبيق.",
        technical: raw,
      };
  }
}

export function isRepairableKind(kind: FailureKind): boolean {
  return kind === "audio-decode" || kind === "cache-corrupt" || kind === "storage-full" || kind === "object-url" || kind === "performance";
}

/** إعادة تهيئة محرك الصوت وإعادة قراءة أي ملف صوتي محلي فشل تحميله. */
export async function repairAudioPipeline(): Promise<string> {
  try { resetGameAudio(); } catch { /* ignore */ }
  try { unlockGameAudio(); } catch { /* ignore */ }
  let reloaded = 0;
  try {
    const els = document.querySelectorAll("audio, video");
    els.forEach((el) => {
      const media = el as HTMLMediaElement;
      try {
        if (media.error) {
          media.load();
          reloaded += 1;
        }
      } catch { /* ignore */ }
    });
  } catch { /* ignore */ }
  return reloaded > 0
    ? `أعدتُ تشغيل محرك الصوت وقراءة ${reloaded} ملف صوتي محلي من جديد.`
    : "أعدتُ تشغيل محرك الصوت بنجاح. جرّب التلاوة أو اللعبة مرة أخرى.";
}

/** مسح الجزء التالف فقط من الكاش (لا يمس localStorage ولا تقدّم الطفل ولا الحساب). */
export async function clearBrokenCache(onlyUrl?: string): Promise<{ removed: number; cachesTouched: number; text: string }> {
  let removed = 0;
  let cachesTouched = 0;
  if (typeof caches === "undefined" || !caches) {
    return { removed: 0, cachesTouched: 0, text: "هذا الجهاز لا يدعم كاش التطبيق. لم نمس أي بيانات." };
  }
  try {
    const names = await caches.keys();
    for (const name of names) {
      try {
        const cache = await caches.open(name);
        const requests = await cache.keys();
        let touched = false;
        for (const req of requests) {
          if (onlyUrl && !req.url.includes(onlyUrl)) continue;
          let broken = false;
          try {
            const res = await cache.match(req);
            if (!res) broken = true;
            else if (res.type !== "opaque" && (res.status === 0 || res.status >= 400)) broken = true;
          } catch {
            broken = true;
          }
          if (broken) {
            const deleted = await cache.delete(req);
            if (deleted) { removed += 1; touched = true; }
          }
        }
        if (touched) cachesTouched += 1;
        if (!onlyUrl && /corrupt|broken|damaged|temp/i.test(name)) {
          const ok = await caches.delete(name);
          if (ok) cachesTouched += 1;
        }
      } catch { /* ignore cache */ }
    }
  } catch { /* ignore */ }
  return {
    removed,
    cachesTouched,
    text:
      removed > 0
        ? `أزلتُ ${removed} عنصراً تالفاً من الكاش فقط. تقدّم الطفل والنجوم والحساب لم تُمس.`
        : "لم أجد عناصر تالفة في الكاش. تقدّم الطفل والنجوم والحساب سليمة.",
  };
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 م.ب";
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(1)} ج.ب`;
  if (mb >= 1) return `${mb.toFixed(1)} م.ب`;
  return `${Math.max(1, Math.round(bytes / 1024))} ك.ب`;
}

export async function getStorageEstimate(): Promise<{ supported: boolean; usage?: number; quota?: number; text: string }> {
  try {
    const storage = typeof navigator !== "undefined" ? (navigator as Navigator & { storage?: StorageManager }).storage : undefined;
    if (!storage || typeof storage.estimate !== "function") {
      return { supported: false, text: "الجهاز لا يوفّر فحص مساحة التخزين. التخزين المحلي يعمل بشكل طبيعي." };
    }
    const est = await storage.estimate();
    const usage = typeof est.usage === "number" ? est.usage : 0;
    const quota = typeof est.quota === "number" ? est.quota : 0;
    if (quota > 0) {
      const pct = Math.min(100, Math.round((usage / quota) * 100));
      return { supported: true, usage, quota, text: `المستخدم ${formatBytes(usage)} من أصل ${formatBytes(quota)} (${pct}%).` };
    }
    return { supported: true, usage, quota, text: `المستخدم حالياً ${formatBytes(usage)} من مساحة الجهاز.` };
  } catch {
    return { supported: false, text: "تعذّر قراءة مساحة التخزين الآن. جرّب لاحقاً." };
  }
}

/** تفعيل الوضع الخفيف للأجهزة القديمة (يوقف الجسيمات ويقلل التأثيرات). */
export function enableLiteModeForOldDevices(): string {
  setLiteMode(true);
  return "فُعّل الوضع الخفيف: أُوقفت الجسيمات الزائدة وخُفّفت الحركات على الجهاز.";
}
