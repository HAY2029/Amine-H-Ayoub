import { toast } from "@/hooks/use-toast";
import { requestPermission, sendNotification, isPermissionGranted, cancel, Schedule } from "@tauri-apps/plugin-notification";
import { isTauri } from "./tauriUtils";

/** هل الجهاز يعمل بنظام iOS / iPadOS؟ */
export function isIOSDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  return /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && (navigator.maxTouchPoints || 0) > 1);
}

/** هل الجهاز أندرويد؟ */
export function isAndroidDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  return /android/i.test(navigator.userAgent || "");
}

/** هل الهاتف/الجهاز اللوحي؟ (لإخفاء خيار الشاشة العائمة) */
export function isPhoneOrTablet(): boolean {
  return isIOSDevice() || isAndroidDevice();
}

/** معرّفات إشعارات الجدولة المحلية (٧ أيام متتالية) */
const SCHEDULE_IDS = [41001, 41002, 41003, 41004, 41005, 41006, 41007];

/**
 * جدولة تذكير الورد اليومي كإشعارات نظام حقيقية على أندرويد و iOS
 * (تظهر حتى لو كان التطبيق مغلقاً). تُعاد جدولة الأيام السبعة القادمة
 * عند كل فتح للتطبيق أو تغيير للوقت.
 */
export async function scheduleMobileReminders(): Promise<void> {
  if (!isTauri() || !isPhoneOrTablet()) return;
  try {
    for (const id of SCHEDULE_IDS) {
      try { await cancel([id]); } catch { /* لا يوجد إشعار مجدول بهذا المعرّف */ }
    }
    const settings = getReminderSettings();
    if (!settings.enabled || !settings.dailyLessonEnabled) return;
    let granted = await isPermissionGranted();
    if (!granted) granted = (await requestPermission()) === "granted";
    if (!granted) return;
    const [th, tm] = (settings.dailyLessonTime || "").split(":").map(Number);
    if (!Number.isFinite(th) || !Number.isFinite(tm)) return;
    const now = new Date();
    for (let i = 0; i < SCHEDULE_IDS.length; i++) {
      const when = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, th, tm, 0, 0);
      if (when.getTime() <= now.getTime() + 30_000) when.setDate(when.getDate() + 1);
      await sendNotification({
        id: SCHEDULE_IDS[i],
        title: "وقت الورد القرآني",
        body: "حان وقت الاستماع والتلاوة — دقائق قليلة مع كتاب الله تفتح الألعاب وتزيد النور.",
        schedule: Schedule.at(when, false, true),
      });
    }
  } catch (err) {
    console.error("Schedule mobile reminders failed:", err);
  }
}

/** نغمة تنبيه لطيفة ومريحة عند صدور أي إشعار (Web Audio API) */
export function playNotificationChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    // النغمة الأولى: نغمة دافئة هادئة
    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = "sine";
    osc1.frequency.setValueAtTime(587.33, now); // D5
    gain1.gain.setValueAtTime(0.12, now);
    gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.3);

    // النغمة الثانية: رنين متناغم أعلى
    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = "sine";
    osc2.frequency.setValueAtTime(880, now + 0.12); // A5
    gain2.gain.setValueAtTime(0.15, now + 0.12);
    gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    osc2.start(now + 0.12);
    osc2.stop(now + 0.55);
  } catch {
    // تجاهل أخطاء قيود تشغيل الصوت التلقائي
  }
}

/** واجهة إعدادات التذكيرات */
export interface ReminderSettings {
  enabled: boolean;                 // تفعيل التذكيرات عموماً
  soundEnabled: boolean;            // تشغيل صوت التنبيه
  dailyLessonEnabled: boolean;      // تذكير الدرس / الورد القرآني اليومي
  dailyLessonTime: string;          // وقت التذكير بالصيغة "HH:MM"
  fridayKahfEnabled: boolean;       // تذكير سورة الكهف كل جمعة
  morningAthkarEnabled: boolean;    // تذكير أذكار الصباح
  eveningAthkarEnabled: boolean;    // تذكير أذكار المساء
  playtimeWarningsEnabled: boolean; // تنبيهات اقتراب وانتهاء وقت اللعب
}

export const DEFAULT_REMINDER_SETTINGS: ReminderSettings = {
  enabled: true,
  soundEnabled: true,
  dailyLessonEnabled: true,
  dailyLessonTime: "17:00",
  fridayKahfEnabled: true,
  morningAthkarEnabled: true,
  eveningAthkarEnabled: true,
  playtimeWarningsEnabled: true,
};

const REMINDER_SETTINGS_KEY = "mushaf:reminder_settings:v2";

export function getReminderSettings(): ReminderSettings {
  try {
    const raw = localStorage.getItem(REMINDER_SETTINGS_KEY);
    if (raw) return { ...DEFAULT_REMINDER_SETTINGS, ...JSON.parse(raw) };
  } catch (e) {
    console.error(e);
  }
  return DEFAULT_REMINDER_SETTINGS;
}

export function saveReminderSettings(settings: Partial<ReminderSettings>): ReminderSettings {
  const current = getReminderSettings();
  const updated = { ...current, ...settings };
  try {
    localStorage.setItem(REMINDER_SETTINGS_KEY, JSON.stringify(updated));
  } catch (e) {
    console.error(e);
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("mushaf:reminder_settings_changed", { detail: updated }));
  }
  void scheduleMobileReminders();
  return updated;
}

// طلب إذن الإشعارات لكافة المنصات
export async function requestNotificationPermission(): Promise<boolean> {
  try {
    if (await isTauri()) {
      let granted = await isPermissionGranted();
      if (!granted) {
        const permission = await requestPermission();
        granted = permission === "granted";
      }
      return granted;
    }
  } catch (err) {
    console.error("Tauri permission error:", err);
  }

  if (typeof window === "undefined" || !("Notification" in window)) return false;
  if (Notification.permission === "granted") {
    void subscribeWebPush();
    return true;
  }
  if (Notification.permission !== "denied") {
    try {
      const permission = await Notification.requestPermission();
      if (permission === "granted") {
        void subscribeWebPush();
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }
  return false;
}

/** الاشتراك في إشعارات الويب (مطلوب لإشعارات iPhone عند تثبيت التطبيق على الشاشة الرئيسية) */
async function subscribeWebPush(): Promise<void> {
  try {
    const { requestPushSubscription } = await import("./pushNotifications");
    await requestPushSubscription();
  } catch {
    /* المفاتيح غير مضبوطة أو المتصفح لا يدعم Push */
  }
}

/**
 * إرسال إشعار فوري: يعمل على نظام التشغيل مباشرة (Windows/Android عبر Tauri أو المتصفح)
 * مع تشغيل صوت تنبيه نقي وإظهار تنبيه داخلي (Toast) مرئي لضمان وصول التنبيه بكل الأحوال.
 */
export async function showLocalNotification(
  title: string,
  body: string,
  options?: { skipToast?: boolean; sound?: boolean }
) {
  const settings = getReminderSettings();
  const shouldPlaySound = options?.sound !== false && settings.soundEnabled;

  if (shouldPlaySound) {
    playNotificationChime();
  }

  let nativeSuccess = false;

  // 1. نظام تشغيل Tauri (تطبيقات سطح المكتب و Android المجمعة)
  try {
    if (await isTauri()) {
      let granted = await isPermissionGranted();
      if (!granted) {
        const permission = await requestPermission();
        granted = permission === "granted";
      }
      if (granted) {
        await sendNotification({ title, body });
        nativeSuccess = true;
      }
    }
  } catch (err) {
    console.error("Tauri notification error:", err);
  }

  // 2. نظام المتصفح أو ServiceWorker في بيئة الويب والهواتف المحمولة
  if (!nativeSuccess && typeof window !== "undefined" && "Notification" in window) {
    if (Notification.permission === "default") {
      await requestNotificationPermission();
    }

    if (Notification.permission === "granted") {
      try {
        if ("serviceWorker" in navigator) {
          try {
            const reg = await Promise.race([
              navigator.serviceWorker.ready,
              new Promise<null>((r) => setTimeout(() => r(null), 1200)),
            ]);
            if (reg && reg.showNotification) {
              await reg.showNotification(title, {
                body,
                icon: "/pwa-192x192.png",
                badge: "/pwa-192x192.png",
                tag: title,
                dir: "rtl",
                lang: "ar",
                data: { url: "/" },
              });
              nativeSuccess = true;
            }
          } catch {
            /* fall back to standard Notification */
          }
        }
        if (!nativeSuccess) {
          new Notification(title, { body, icon: "/pwa-192x192.png", tag: title });
          nativeSuccess = true;
        }
      } catch (err) {
        console.error("Native notification display failed", err);
      }
    }
  }

  // 3. تنبيه داخلي فوري (Toast) لضمان رؤية الإشعار حتى لو كان المستخدم يتنقل داخل التطبيق
  if (!options?.skipToast) {
    toast({ title, description: body });
  }

  return nativeSuccess;
}

/**
 * المحرّك الخلفي الشامل للإشعارات والتذكيرات الذكية
 * يعمل في الخلفية طوال فترة تشغيل التطبيق
 */
/** علامة تُثبَّت بعد أول إقلاع حتى لا يُعاد عرض دفعة الإشعارات القديمة */
const FIRST_RUN_KEY = "mushaf:notif:firstrun_done";

/** يكتب مفتاح اليوم حتى لا ينطلق تذكير اليوم بعد فوات وقته */
const suppressReminder = (key: string, value: string) => {
  try { localStorage.setItem(key, value); } catch { /* ignore */ }
};

/**
 * المحرّك الخلفي للتذكير اليومي بالورد القرآني:
 * يفحص كل ٣٠ ثانية، وعند حلول الوقت المضبوط من ولي الأمر يُرسل إشعاراً
 * مرة واحدة فقط في اليوم (يُثبَّت مفتاح اليوم بعد الإرسال).
 * يُستدعى مرة واحدة عند الإقلاع.
 */
export function startReminderScheduler(): void {
  if (typeof window === "undefined") return;
  const marker = "__mushafReminderScheduler";
  const globalWindow = window as unknown as Record<string, unknown>;
  if (globalWindow[marker]) return;
  globalWindow[marker] = true;

  const todayKey = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };

  /** أقصى مدة تأخير يُقبل فيها إرسال تذكير اليوم بعد فوات وقته (٣ ساعات) */
  const CATCH_UP_MINUTES = 180;

  const tick = () => {
    const s = getReminderSettings();
    if (!s.enabled || !s.dailyLessonEnabled) return;
    const [th, tm] = (s.dailyLessonTime || "").split(":").map(Number);
    if (!Number.isFinite(th) || !Number.isFinite(tm)) return;

    const now = new Date();
    const target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), th, tm, 0, 0);
    const lateByMinutes = (now.getTime() - target.getTime()) / 60_000;
    // لم يحن الوقت بعد، أو فات وقته بكثر (يُرسل مرة واحدة فقط في يومه)
    if (lateByMinutes < 0 || lateByMinutes > CATCH_UP_MINUTES) return;
    const firedKey = `mushaf:wird_fired:${todayKey()}`;
    try {
      if (localStorage.getItem(firedKey)) return;
      localStorage.setItem(firedKey, "1");
    } catch {
      /* ignore */
    }
    void showLocalNotification(
      "وقت الورد القرآني",
      "حان وقت الاستماع والتلاوة — دقائق قليلة مع كتاب الله تفتح الألعاب وتزيد النور.",
      { sound: true },
    );
  };

  window.setInterval(tick, 60_000);
  // فحص فوري بعد الإقلاع حتى لا يضيع وقت مضبوط في نفس الدقيقة
  window.setTimeout(tick, 8_000);

  // جدولة إشعارات النظام على الهواتف (تعمل والتطبيق مغلق)
  void scheduleMobileReminders();

  // إشعارات الويب و iPhone (PWA): إن كان الإذن ممنوحاً نشترك تلقائياً،
  // وإلا نطلبه مرة واحدة عند أول لمسة/نقرة (شرط iOS و Safari).
  if (!isTauri() && typeof window !== "undefined" && "Notification" in window) {
    if (Notification.permission === "granted") {
      void subscribeWebPush();
    } else if (Notification.permission === "default") {
      const askOnce = () => {
        window.removeEventListener("pointerdown", askOnce);
        window.removeEventListener("keydown", askOnce);
        void requestNotificationPermission().then((granted) => {
          if (granted) void scheduleMobileReminders();
        });
      };
      window.addEventListener("pointerdown", askOnce, { once: true, passive: true });
      window.addEventListener("keydown", askOnce, { once: true });
    }
  }
}
