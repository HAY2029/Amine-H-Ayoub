import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Moon, Sun, Baby, ChevronLeft, X, BarChart3, Wrench, Pencil, User, GraduationCap, BookOpen, Lock, Settings as SettingsIcon, MessageSquare, Delete, Headphones, Power, Check, Clock, Star, Gift, Palette, Eye, EyeOff, RotateCcw, Sparkles, Mic, ShieldCheck, Undo2, Cloud, LogOut, RefreshCw, Loader2, Link2, Timer, Scissors, PlayCircle, LayoutGrid, Smartphone, Bell, Download, Trash2 } from "lucide-react";
import { isMushafDevEnabled, setMushafDev, closeTauriApp, isTauri } from "../utils/tauriUtils";
import { requestNotificationPermission, isPhoneOrTablet, scheduleMobileReminders } from "../utils/notifications";
import { getAppMode, setAppMode, getProfiles, addProfile, kidsHidden, setKidsHidden, setPureMode, isPureMode, isPureModePermanent, getCoins, addCoins, type AppMode } from "../data/kidsProfile";
import { redeemOneTimeCode, syncAdminDataFromServer } from "../data/titles";
import {
  getLocalShadingSettings,
  saveShadingToServer,
  applyAndSaveShading,
  syncShadingFromServer,
  PRESET_SHADING_COLORS,
  getAyahShadingStyle,
  DEFAULT_SETTINGS,
  type ShadingSettings
} from "../services/shadingSyncService";


import PinModal from "../components/PinModal";
import AdminGamesModal from "../components/AdminGamesModal";
import TermsPrivacyModal from "../components/TermsPrivacyModal";
import WhatsAppIcon from "../components/WhatsAppIcon";
import { openWhatsAppSupport, SUPPORT_WHATSAPP_DISPLAY } from "../services/resendService";
import { toast } from "../hooks/use-toast";

import { hasKidsPin, setKidsPin, removeKidsPin, setKidsLocked, isKidsMode, lockParentSession } from "../data/kidsLock";
import AppFooter from "../components/AppFooter";
import AppNav from "../components/AppNav";
import { isBackgroundAudioEnabled, setBackgroundAudioEnabled } from "../utils/backgroundAudio";
import { hasAnalyticsConsent, setAnalyticsConsent } from "../utils/posthog";
import { applyTheme, getTheme, THEME_KEY } from "../utils/theme";
import { getLiteMode, getPerformanceMode, setPerformanceMode, subscribeLiteMode, type PerformanceMode } from "../utils/gameFeel";
import { getSoundPrefs, saveSoundPrefs, subscribeSoundPrefs } from "../utils/gameAudio";
import { stopGameVoice } from "../utils/gameVoice";
import { getReaderPrefs, saveReaderPrefs } from "../data/readerPrefs";
import { APP_VERSION_LABEL } from "../data/appVersion";
import { summarizeCurrentBackup, undoRestore, downloadKidsBackup, type KidsBackupSummary } from "../data/kidsBackup";
import {
  cloudAvailable,
  getCloudBackupMeta,
  getCloudUser,
  signOutCloud,
  type CloudUser,
} from "../data/cloudBackup";
import {
  CLOUD_SYNC_EVENT,
  getCloudSyncStatus,
  syncCloudNow,
  type CloudSyncStatus,
} from "../data/cloudAutoSync";
import CloudAuthCard from "../components/CloudAuthCard";
import WidgetPrompt from "../components/WidgetPrompt";
import DayNightSwitch from "../components/ui/DayNightSwitch";
import Intro3DCarousel from "../components/Intro3DCarousel";

/** روابط شريط التنقّل السريع — قفزة واحدة لأي قسم. */
const QUICK_LINKS: { id: string; label: string; Icon: React.ComponentType<{ className?: string }> }[] = [
  { id: "sec-protect", label: "الأمان والطفل", Icon: Lock },
  { id: "sec-mode", label: "الوضع", Icon: BookOpen },
  { id: "sec-audio", label: "التلاوة والصوت", Icon: Headphones },
  { id: "sec-appearance", label: "الأداء والمظهر", Icon: Moon },
  { id: "sec-backup", label: "الحساب والبيانات", Icon: ShieldCheck },
  { id: "sec-stars", label: "النجوم", Icon: Star },
  { id: "sec-shading", label: "التظليل", Icon: Palette },
  { id: "sec-app", label: "التطبيق", Icon: BarChart3 },
  { id: "sec-teacher", label: "أدوات المعلّم", Icon: Wrench },
];

/**
 * شرح موحّد يظهر أسفل عنوان الخيار مباشرةً.
 * سطر عربي قصير: ماذا يفعل الخيار؟ ومتى يُنصح بتشغيله أو إيقافه؟
 * تصميم واحد لكل الصفحة حتى تبقى القراءة مريحة على الجوال والحاسوب.
 */
const Hint = ({ children, className = "" }: { children: React.ReactNode; className?: string }) => (
  <span className={`mt-1 block text-[11px] leading-relaxed text-muted-foreground ${className}`}>
    {children}
  </span>
);

/** عنوان قسم صغير فوق مجموعة مرتّبة — لون واحد موحّد للكل. */
const Section = ({ id, label, children, className = "", icon = <SettingsIcon className="w-4 h-4" />, hint }: { id?: string; label: string; children: React.ReactNode; className?: string; icon?: React.ReactNode; hint?: string }) => (
    <section id={id} className={`min-w-0 scroll-mt-28 ${className}`}>
    <div className="relative overflow-hidden rounded-[1.6rem] border border-border/70 bg-card/90 backdrop-blur-sm shadow-[0_10px_30px_-22px_rgba(0,0,0,0.45)] transition-all duration-300 hover:border-accent/40 hover:shadow-[0_16px_40px_-24px_rgba(0,0,0,0.5)]">
      {/* شريط لوني جانبي يميّز كل بطاقة بلا عناوين عائمة */}
      <span aria-hidden className="pointer-events-none absolute inset-y-0 right-0 w-[3px] bg-gradient-to-b from-accent via-accent/40 to-transparent" />
      <div className="flex items-start gap-2.5 border-b border-border/50 bg-gradient-to-l from-accent/[0.10] via-transparent to-transparent px-3.5 py-2.5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-accent/25 to-accent/5 text-accent ring-1 ring-accent/25">{icon}</span>
        <div className="min-w-0 flex-1">
          <h2 className="break-words text-[13px] font-extrabold leading-snug tracking-wide text-foreground">{label}</h2>
          {hint && <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">{hint}</p>}
        </div>
      </div>
      <div className="divide-y divide-border/40">{children}</div>
    </div>
  </section>
);

/** صفّ داخل مجموعة (بلا بطاقة منفصلة — تفصلها خطوط المجموعة) بأيقونة موحّدة. */
const Item = ({ icon, title, desc, onClick, right }: { icon: React.ReactNode; title: string; desc?: string; onClick?: () => void; right?: React.ReactNode }) => (
  <button onClick={onClick} className="w-full flex items-center gap-3 p-3 text-right hover:bg-muted/60 active:scale-[0.99] transition-all">
    <span className="w-11 h-11 rounded-xl bg-secondary text-accent flex items-center justify-center shrink-0">{icon}</span>
    <span className="flex-1 min-w-0">
      <span className="block break-words font-bold text-foreground">{title}</span>
      {desc && <Hint>{desc}</Hint>}
    </span>
    {right ?? <ChevronLeft className="w-5 h-5 shrink-0 text-muted-foreground" />}
  </button>
);

export default function SettingsPage() {
  const navigate = useNavigate();

  // الودجت متاح على الهاتف فقط
  const isMobileDevice = isPhoneOrTablet();
  const [widgetPromptOpen, setWidgetPromptOpen] = useState(false);
  const [theme, setTheme] = useState<"dark" | "light">(getTheme);
  const [perfMode, setPerfMode] = useState<PerformanceMode>(() => getPerformanceMode());
  const [liteActive, setLiteActive] = useState<boolean>(() => getLiteMode());
  const [gameSoundMuted, setGameSoundMuted] = useState<boolean>(() => getSoundPrefs().muted);
  const [preferOffline, setPreferOffline] = useState<boolean>(() => getReaderPrefs().preferOfflineAudio);
  const [clearingCache, setClearingCache] = useState(false);
  const [showIntroPreview, setShowIntroPreview] = useState(false);
  const [appMode, setMode] = useState<AppMode>(getAppMode);

  const handleClearTempCache = async () => {
    if (clearingCache) return;
    setClearingCache(true);
    try {
      // مسح الكاش المؤقت فقط دون لمس تقدّم الطفل أو رمز ولي الأمر أو الحساب
      try { localStorage.removeItem("mushaf:hf-surahs-cache-v5"); } catch { /* ignore */ }
      if (typeof caches !== "undefined") {
        const names = await caches.keys();
        for (const name of names) {
          if (name === "quran-audio-cache-v1") continue; // نُبقي الصوتيات المحمّلة محلياً
          await caches.delete(name).catch(() => false);
        }
      }
      toast({
        title: "تم مسح الكاش المؤقت بنجاح",
        description: "تم الحفاظ على تقدّم الطفل والصوتيات المحمّلة محلياً.",
      });
    } catch {
      toast({
        title: "تعذّر مسح الكاش المؤقت",
        description: "حاول مرة أخرى لاحقاً.",
        variant: "destructive",
      });
    } finally {
      setClearingCache(false);
    }
  };

  useEffect(() => {
    const handleThemeChange = (e: Event) => {
      const custom = e as CustomEvent<"dark" | "light">;
      setTheme(custom.detail || getTheme());
    };
    window.addEventListener("mushaf:theme", handleThemeChange);
    const unsubLite = subscribeLiteMode((on) => {
      setLiteActive(on);
      setPerfMode(getPerformanceMode());
    });
    const unsubSound = subscribeSoundPrefs((p) => setGameSoundMuted(p.muted));
    return () => {
      window.removeEventListener("mushaf:theme", handleThemeChange);
      unsubLite();
      unsubSound();
    };
  }, []);

  // ── النسخ الاحتياطي لتقدّم الأطفال ──
  const [backupSummary, setBackupSummary] = useState<KidsBackupSummary>(summarizeCurrentBackup);
  const [undoSnapshot, setUndoSnapshot] = useState<Record<string, string> | null>(null);

  const handleUndoRestore = () => {
    if (!undoSnapshot) return;
    const written = undoRestore(undoSnapshot);
    setUndoSnapshot(null);
    setBackupSummary(summarizeCurrentBackup());
    toast({ title: "تم التراجع", description: `أُعيدت ${written} قيمة كما كانت قبل الاستعادة.` });
    setTimeout(() => window.location.reload(), 900);
  };

  // ── الحساب والنسخة على الإنترنت ──
  const [cloudUser, setCloudUser] = useState<CloudUser | null>(null);
  const [cloudBusy, setCloudBusy] = useState<null | "out">(null);
  const [cloudSavedAt, setCloudSavedAt] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<CloudSyncStatus>(getCloudSyncStatus);
  const cloudReady = cloudAvailable();

  // حالة المزامنة تأتي من وحدة المزامنة التلقائية (حدث)، فلا أزرار يدوية للحفظ/الاستعادة.
  useEffect(() => {
    const onSync = (event: Event) => {
      const detail = (event as CustomEvent<CloudSyncStatus>).detail;
      if (!detail) return;
      setSyncStatus(detail);
      if (detail.savedAt) setCloudSavedAt(detail.savedAt);
    };
    window.addEventListener(CLOUD_SYNC_EVENT, onSync);
    return () => window.removeEventListener(CLOUD_SYNC_EVENT, onSync);
  }, []);

  useEffect(() => {
    if (!cloudReady) return;
    let active = true;
    void (async () => {
      const user = await getCloudUser();
      if (!active) return;
      setCloudUser(user);
      if (user) {
        const meta = await getCloudBackupMeta();
        if (active && meta) setCloudSavedAt(meta.savedAt);
      }
    })();
    return () => { active = false; };
  }, [cloudReady]);

  const handleCloudSignOut = async () => {
    setCloudBusy("out");
    await signOutCloud();
    setCloudBusy(null);
    setCloudUser(null);
    setCloudSavedAt(null);
    toast({ title: "تم تسجيل الخروج" });
  };

  const handleCloudSyncNow = () => {
    void syncCloudNow();
  };

  const syncLabel = (() => {
    switch (syncStatus.state) {
      case "checking":
        return "جارٍ التحقق من النسخة…";
      case "uploading":
        return "جارٍ رفع نسختك إلى الحساب…";
      case "downloading":
        return "جارٍ تنزيل النسخة الأحدث…";
      case "error":
        return syncStatus.message || "تعثّرت المزامنة — تحقّق من الاتصال";
      case "off":
        return "لم يتم تسجيل الدخول بعد";
      default:
        return syncStatus.savedAt
          ? `محفوظة تلقائياً • ${new Date(syncStatus.savedAt).toLocaleString("ar")}`
          : "بانتظار أول مزامنة تلقائية";
    }
  })();

  const [owner, setOwner] = useState(isMushafDevEnabled);
  const [showAdmin, setShowAdmin] = useState(false);
  useEffect(() => { const h = () => setOwner(isMushafDevEnabled()); window.addEventListener("mushaf:ownermode", h); return () => window.removeEventListener("mushaf:ownermode", h); }, []);
  const disableOwner = () => { setMushafDev(false); setOwner(false); toast({ title: "أُوقف وضع المالك", description: "عادت رسالة التطوير للمستخدمين" }); };
  const [hideKids, setHideKids] = useState(kidsHidden);
  // قرار «تلاوات فقط» النهائي: يمنع أي تبديل للوضع من الإعدادات
  const purePermanent = isPureModePermanent();
  const [showSplash, setShowSplash] = useState<AppMode | false>(false);
  const toggleHideKids = () => { 
    if (kidsHidden() && purePermanent) {
      toast({ title: "وضع التلاوات فقط مقفل نهائياً", description: "اخترتَ هذا الوضع في التهيئة الأولى كقرار لا رجوع فيه.", variant: "destructive" });
      return;
    }
    const next = !kidsHidden(); 
    setKidsHidden(next); 
    setPureMode(next); // تفعيل الوضع العادي الصارم عند إخفاء الأطفال
    setHideKids(next); 
    if (next) {
      toast({ title: "أُخفي ركن الأطفال والألعاب بالكامل" });
    } else {
      setShowSplash("kids");
      setTimeout(() => navigate("/games"), 1500);
    }
  };
  // كلمة المرور (رمز وليّ الأمر): تعيين/تغيير/إزالة من الإعدادات
  const [hasPin, setHasPin] = useState(hasKidsPin);
  const [pinFlow, setPinFlow] = useState<null | "verifyOld" | "setNew">(null);
  const [pendingMode, setPendingMode] = useState<AppMode | null>(null);
  const [bgAudio, setBgAudio] = useState(isBackgroundAudioEnabled);
  const [analyticsOn, setAnalyticsOn] = useState(hasAnalyticsConsent);
  const [showTerms, setShowTerms] = useState(false);
  const [coins, setCoins] = useState(getCoins);
  const [rewardCode, setRewardCode] = useState("");
  const [rewardCodeMessage, setRewardCodeMessage] = useState("");
  const changePin = () => setPinFlow(hasKidsPin() ? "verifyOld" : "setNew");
  const removePin = () => { removeKidsPin(); setHasPin(false); toast({ title: "أُزيلت كلمة المرور" }); };
  const redeemRewardCode = async () => {
    await syncAdminDataFromServer();
    const amount = redeemOneTimeCode(rewardCode);
    if (amount < 0) {
      setRewardCodeMessage("الكود غير صالح أو استُخدم من قبل");
      return;
    }
    addCoins(amount);
    setCoins(getCoins());
    setRewardCode("");
    setRewardCodeMessage(`تمت إضافة ${amount} نجمة إلى الملف النشط`);
    toast({ title: `تمت إضافة ${amount} نجمة` });
  };

  // إعدادات تظليل الآيات (المعلّم وحده والطفل وحده وتعيين يدوي)
  const [shadingSettings, setShadingSettings] = useState<ShadingSettings>(getLocalShadingSettings);
  const [previewSpeaker, setPreviewSpeaker] = useState<"teacher" | "kids">("teacher");
  const [showShadingSettings, setShowShadingSettings] = useState(false);

  useEffect(() => {
    syncShadingFromServer().then(setShadingSettings).catch(() => {});
    const handleShadingChanged = (e: Event) => {
      const detail = (e as CustomEvent<ShadingSettings>).detail;
      if (detail) setShadingSettings(detail);
    };
    window.addEventListener("mushaf:shading_changed", handleShadingChanged);
    return () => window.removeEventListener("mushaf:shading_changed", handleShadingChanged);
  }, []);

  const updateShading = (patch: Partial<ShadingSettings>) => {
    const updated = applyAndSaveShading(patch);
    if (updated) {
      setShadingSettings(updated);
    }
  };

  const changeMode = (m: AppMode, style?: "pure" | "flexible") => {
    if (purePermanent && !(m === "parent" && style === "pure")) {
      toast({
        title: "وضع التلاوات فقط مقفل نهائياً",
        description: "اخترتَ هذا الوضع في التهيئة الأولى كقرار لا رجوع فيه، فلا يمكن مغادرته.",
        variant: "destructive",
      });
      return;
    }
    if (m === "kids" && kidsHidden()) {
      setKidsHidden(false);
      setPureMode(false); // تعطيل الوضع العادي عند التبديل للأطفال
      setHideKids(false);
    }
    // تحديد النمط لوليّ الأمر: مرن (ألعاب متاحة) أو صارم (بلا ألعاب)
    if (m === "parent") {
      const parentStyle = style ?? (kidsHidden() ? "pure" : "flexible");
      setPureMode(parentStyle === "pure");
      setKidsHidden(parentStyle === "pure");
      setHideKids(parentStyle === "pure");
    }
    setShowSplash(m);
    setTimeout(() => {
      setShowSplash(false);
      if (m === "kids" && !hasKidsPin()) {
         setPendingMode("kids");
         setPinFlow("setNew");
      } else {
         setMode(m); setAppMode(m);
         if (m === "kids") setKidsLocked(true);
         if (m === "parent") setKidsLocked(false);
         if (m === "kids" && getProfiles().length === 0) addProfile({ name: "طفلي" });
         const parentLabel = kidsHidden() ? "وضع صارم — تلاوات فقط" : "وضع مرن — تلاوات مع الألعاب";
         toast({ title: m === "parent" ? parentLabel : "وضع الأطفال" });
         if (m === "kids") navigate("/games");     // الانتقال لركن الأطفال بعد تجهيز الوضع
         if (m === "parent") navigate("/audio");   // الانتقال لواجهة وليّ الأمر (التلاوات)
      }
    }, 2000);
  };

  useEffect(() => { applyTheme(theme); try { localStorage.setItem(THEME_KEY, theme); } catch { /* ignore */ } }, [theme]);
  useEffect(() => {
    const handleAppMode = () => setMode(getAppMode());
    window.addEventListener("mushaf:appmode", handleAppMode);
    return () => window.removeEventListener("mushaf:appmode", handleAppMode);
  }, []);
  // ملاحظة: التحقق من رمز وليّ الأمر صار في حراسة المسارات (App.tsx):
  // في وضع الأطفال لا تُركّب هذه الصفحة إطلاقاً قبل إدخال الرمز، فلا تظهر محتوياتها
  // ولا يمكن الوصول إليها برابط مباشر أو بإعادة توجيه من صفحة أخرى.

  // قفزة سريعة لأي قسم دون تمرير يدوي طويل
  const jumpTo = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };





  return (
    <div className="min-h-screen page-nour text-foreground" dir="rtl">
      <AppNav />
      {showSplash && (
        <div className="fixed inset-0 z-[200] flex flex-col items-center justify-center bg-background/95 backdrop-blur-md animate-in fade-in duration-500">
          <div className="w-24 h-24 mb-6 relative">
            <div className="absolute inset-0 rounded-full border-4 border-accent border-t-transparent animate-spin" />
            <div className="absolute inset-2 rounded-full bg-accent/20 flex items-center justify-center">
              {showSplash === "kids" ? <Baby className="w-10 h-10 text-accent animate-pulse" /> : <User className="w-10 h-10 text-accent animate-pulse" />}
            </div>
          </div>
          <h2 className="text-2xl font-extrabold text-foreground mb-2">
            {showSplash === "kids" ? "جاري تجهيز ركن الأطفال..." : "جاري التبديل لوضع وليّ الأمر..."}
          </h2>
          <p className="text-muted-foreground">
            {showSplash === "kids" ? "لحظات ونبدأ المرح والتعلم" : "جاري إعداد واجهة الاستخدام"}
          </p>
        </div>
      )}
      {/* وهج خفيف علوي بلون التطبيق الواحد */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-56 bg-gradient-to-b from-accent/5 to-transparent" aria-hidden="true" />

      <div className="settings-page-content page-with-bottom-nav relative mx-auto grid max-w-6xl grid-flow-row-dense grid-cols-1 gap-4 px-3 py-3 sm:gap-5 sm:px-6 sm:py-6 lg:grid-cols-3 lg:gap-5">
        {isKidsMode() && (
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-accent/30 bg-accent/10 px-3 py-2 text-[11px] font-bold text-foreground lg:col-span-3">
            <span className="flex items-center gap-1.5">
              <Lock className="h-3.5 w-3.5 text-accent" />
              أنت في مساحة الوالدين — وضع الأطفال ما زال مقفلاً
            </span>
            <button
              type="button"
              onClick={() => { lockParentSession(); navigate("/games"); }}
              className="shrink-0 rounded-full bg-accent px-3 py-1 text-[11px] font-extrabold text-accent-foreground active:scale-95"
            >
              رجوع لركن الأطفال
            </button>
          </div>
        )}

        <header className="flex items-center justify-between lg:col-span-3">
          <button type="button" onClick={() => navigate(-1)} className="group flex h-10 items-center gap-1 rounded-full border border-border/70 bg-card/80 px-4 text-sm font-bold text-secondary-foreground shadow-sm backdrop-blur transition-all hover:-translate-y-0.5 hover:border-accent/50 hover:shadow-soft active:scale-95">
            <ArrowRight className="h-4 w-4" /> رجوع
          </button>
          <span className="rounded-full border border-border/60 bg-card/60 px-3 py-1.5 text-[11px] font-bold text-muted-foreground backdrop-blur">مساحة العائلة</span>
        </header>

        {/* بطاقة العنوان — تدرّج هادئ بلونين فقط */}
        <div className="relative isolate overflow-hidden rounded-[1.8rem] border-2 border-violet-400/30 bg-gradient-to-l from-indigo-600 to-violet-700 p-4 sm:p-7 animate-fade-up lg:col-span-3 text-white">
          
          <span
            aria-hidden
            className="pointer-events-none absolute inset-0 opacity-[0.13]"
            style={{ backgroundImage: "radial-gradient(circle, #ffffff 1.2px, transparent 1.3px)", backgroundSize: "22px 22px" }}
          />
          <span className="pointer-events-none absolute -bottom-16 -left-16 h-52 w-52 rounded-full bg-white/10 blur-3xl" aria-hidden />
          <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3 sm:gap-4">
              <span className="flex h-12 w-12 sm:h-16 sm:w-16 shrink-0 items-center justify-center rounded-2xl sm:rounded-[1.35rem] bg-white/15 border border-white/25 text-white shadow-lg">
                <SettingsIcon className="h-6 w-6 sm:h-8 sm:w-8" />
              </span>
              <div>
                <div className="mb-1 flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-[0.18em] text-violet-100">
                  <Sparkles className="h-3.5 w-3.5" /> إعداداتك، بطريقتك
                </div>
                <h1 className="font-extrabold text-2xl sm:text-4xl text-white">الإعدادات</h1>
                <p className="mt-0.5 text-xs text-violet-100/90 sm:mt-1 sm:text-sm">خصص تجربة القرآن الكريم لتناسبك وعائلتك.</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => window.dispatchEvent(new Event("mushaf:open_app_guide"))}
                className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-[11px] sm:text-xs font-black text-violet-700 shadow-sm transition-all hover:bg-white/90 active:scale-95"
              >
                <PlayCircle className="h-4 w-4" />
                شرح التطبيق
              </button>
              <span className="inline-flex items-center gap-2 rounded-full bg-white/15 border border-white/20 px-3 py-1.5 text-[11px] sm:text-xs font-bold backdrop-blur-sm">
                <span className="h-2 w-2 rounded-full bg-emerald-300 shadow-[0_0_0_3px_rgba(110,231,183,0.25)]" />
                {appMode === "kids" ? "وضع الأطفال" : isPureMode() || hideKids ? "تلاوات فقط" : "الوضع الشامل"}
              </span>
              <span className="inline-flex items-center gap-2 rounded-full bg-white/15 border border-white/20 px-3 py-1.5 text-[11px] sm:text-xs font-bold backdrop-blur-sm">
                {theme === "dark" ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
                المظهر {theme === "dark" ? "الليلي" : "النهاري"}
              </span>
            </div>
          </div>
        </div>

        {/* شريط التنقّل السريع — قفزة واحدة لأي قسم دون تمرير */}
        <nav aria-label="انتقال سريع بين الأقسام" className="sticky top-2 z-30 lg:col-span-3">
          <div className="flex gap-1.5 overflow-x-auto rounded-2xl border border-border/70 bg-card/90 p-1.5 shadow-soft backdrop-blur-md [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {[...QUICK_LINKS, ...(owner ? [{ id: "sec-owner", label: "المالك", Icon: Wrench }] : [])].map((q) => (
              <button
                key={q.id}
                type="button"
                onClick={() => jumpTo(q.id)}
                className="group flex shrink-0 items-center gap-1.5 rounded-xl border border-transparent px-2.5 py-1.5 text-[11px] font-extrabold text-foreground/75 transition-all hover:border-accent/40 hover:bg-accent/10 hover:text-accent active:scale-95"
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-accent/10 text-accent transition-colors group-hover:bg-accent/20">
                  <q.Icon className="h-3.5 w-3.5" />
                </span>
                {q.label}
              </button>
            ))}
          </div>
        </nav>
        <Section
          id="sec-mode"
          label="وضع استخدام التطبيق"
          hint="اختر من يستخدم الجهاز الآن: العائلة مع الألعاب، أو استماع هادئ للكبار، أو ركن آمن للطفل."
          className="order-2 lg:col-span-2"
        >
          {purePermanent && (
            <div className="mx-3 mt-3 flex items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[11px] font-bold leading-relaxed text-amber-800 dark:text-amber-300">
              <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>وضع «تلاوات فقط» مقفل نهائياً بحسب قرارك في التهيئة الأولى — لا يمكن الانتقال إلى وضع آخر.</span>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 p-3 sm:p-4">
            {[
              {
                key: "flex",
                title: "الوضع الشامل",
                subtitle: "تلاوات + ألعاب",
                description: "تلاوات القرآن مع ركن الألعاب متاحاً — مناسب للعائلة عندما يستخدم الجهازَ أطفالٌ وكبار معاً.",
                Icon: BookOpen,
                isActive: () => !isPureMode() && appMode === "parent" && !hideKids,
                onClick: () => changeMode("parent", "flexible"),
              },
              {
                key: "pure",
                title: "الوضع الهادئ",
                subtitle: "تلاوات فقط",
                description: "استماع وقراءة هادئة للكبار، ويُخفى ركن الأطفال والألعاب بالكامل — مناسبة للاستخدام الشخصي.",
                Icon: Headphones,
                isActive: () => (isPureMode() || hideKids) && appMode === "parent",
                onClick: () => changeMode("parent", "pure"),
              },
              {
                key: "kids",
                title: "ركن الأطفال",
                subtitle: "مقفل برمز PIN",
                description: "بيئة تعليمية مخصّصة للطفل ومقفلة برمز حماية — فعّلها عند إعطاء الجهاز للطفل وحده.",
                Icon: Baby,
                isActive: () => appMode === "kids",
                onClick: () => changeMode("kids"),
              },
            ].map((o) => {
              const active = o.isActive();
              const lockedByPermanent = purePermanent && o.key !== "pure";
              return (
                <button
                  key={o.key}
                  type="button"
                  onClick={o.onClick}
                  disabled={lockedByPermanent}
                  aria-disabled={lockedByPermanent}
                  className={`relative rounded-2xl border-2 p-3.5 text-right transition-all active:scale-[0.98] ${lockedByPermanent ? "opacity-50 cursor-not-allowed" : ""} ${
                    active
                      ? "border-accent bg-accent/10 shadow-soft"
                      : "border-border/70 bg-card/70 hover:border-accent/40"
                  }`}
                >
                  <div className="flex flex-col gap-2.5">
                    <div className="flex items-center justify-between">
                      <span className={`w-10 h-10 rounded-xl border flex items-center justify-center transition-colors ${
                        active ? "border-accent/25 bg-accent/15 text-accent" : "border-border/60 bg-secondary text-muted-foreground"
                      }`}>
                        <o.Icon className="w-5 h-5" />
                      </span>
                      <span className={`w-5 h-5 rounded-full flex items-center justify-center border-2 transition-all ${
                        active ? "bg-accent border-accent" : "border-border/60 bg-transparent"
                      }`}>
                        {active && <Check className="w-3.5 h-3.5 text-white stroke-[3]" />}
                      </span>
                    </div>
                    <div>
                      <span className="block font-extrabold text-sm text-foreground">{o.title}</span>
                      <span className="block text-[10px] font-bold text-accent">{o.subtitle}</span>
                    </div>
                    <p className="text-[10px] leading-relaxed text-muted-foreground">{o.description}</p>
                  </div>
                </button>
              );
            })}
          </div>
          <p className="mx-3 mb-3 mt-1 flex items-start gap-2 rounded-xl bg-secondary/50 px-3 py-2 text-[10px] font-bold leading-relaxed text-muted-foreground">
            <RotateCcw className="mt-0.5 h-3 w-3 shrink-0 text-accent" />
            للتبديل: اضغط على الوضع المطلوب ويُطبَّق فوراً — يُطلب رمز وليّ الأمر عند أول دخول لوضع الأطفال فقط، ويمكنك الرجوع في أي وقت من الشريط العلوي.
          </p>
        </Section>

        <Section id="sec-protect" label="الأمان والطفل" className="order-1" icon={<Lock className="w-4 h-4" />} hint="أدوات حماية الطفل وإدارة ملفّه — يُنصح بضبطها قبل إعطاء الجهاز لطفلك.">
          <Item
            icon={<Baby className="w-5 h-5 text-accent" />}
            title={hideKids ? "إظهار ركن الأطفال والألعاب" : "إخفاء ركن الأطفال والألعاب"}
            desc={hideKids ? "الركن مخفيّ حالياً وتظهر التلاوات فقط. اضغط لإظهار الألعاب من جديد." : "يُخفي ركن الأطفال والألعاب من كل الواجهات ويبقى الاستماع فقط — فعّله إن أردت جهازاً للكبار."}
            onClick={toggleHideKids}
            right={<span className={`text-[11px] font-extrabold px-2 py-0.5 rounded-full ${hideKids ? "bg-destructive/15 text-destructive" : "bg-success/15 text-success"}`}>{hideKids ? "مخفيّ" : "ظاهر"}</span>}
          />
          <Item
            icon={<Lock className="w-5 h-5 text-accent" />}
            title={hasPin ? "تغيير رمز وليّ الأمر (PIN)" : "تعيين رمز وليّ الأمر (PIN)"}
            desc={hasPin ? "رمز الحماية الحالي يمنع الطفل من فتح الإعدادات أو الخروج من ركنه. اضغط لتغييره." : "عيّن رمزاً من ٤ أرقام يحمي الإعدادات ويمنع الطفل من الخروج — يُنصح بتعيينه قبل تشغيل وضع الأطفال."}
            onClick={changePin}
          />
          {hasPin && (
            <Item
              icon={<Delete className="w-5 h-5 text-destructive" />}
              title="إزالة رمز وليّ الأمر"
              desc="يحذف رمز الحماية نهائياً، وستُفتح الإعدادات بلا رمز — استخدمه فقط إذا نسيت الرمز أو لم تعد تحتاجه." 
              onClick={removePin}
            />
          )}
          <Item
            icon={<User className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />}
            title="إدارة ملف الطفل"
            desc="أضف ملفاً لكل طفل واختر صورته واسمه — كل طفل يحتفظ بنجومه وتقدّمه الخاص."
            onClick={() => navigate("/profiles")}
          />
          <Item
            icon={<ShieldCheck className="w-5 h-5 text-accent" />}
            title="لوحة ولي الأمر"
            desc="شاشة متابعة تعرض تقدّم الطفل والآيات المسموعة والشهادات — مناسبة للمراجعة الأسبوعية." 
            onClick={() => navigate("/parent")}
          />
        </Section>

        <Section id="sec-stars" label="النجوم والمكافآت" className="order-6" icon={<Star className="w-4 h-4" />} hint="النجوم تُكسب من التلاوة والاستماع، وتُضاف هنا فقط بأكواد المكافآت الرسمية.">
          <div className="p-3 space-y-3">
            <div className="surface-lux flex items-center justify-between rounded-xl bg-accent/10 p-3">
              <span className="flex items-center gap-2 text-sm font-extrabold"><Star className="w-5 h-5 fill-current text-amber-500" /> رصيد الملف النشط</span>
              <span className="inline-flex items-center gap-1 text-lg font-black text-accent">{coins.toLocaleString("en-US")} <Star className="w-4 h-4 fill-current" /></span>
            </div>
            <div className="space-y-2">
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                <b>النزاهة التعليمية:</b> النجوم تُكسب حصرياً من تلاوة القرآن والاستماع للآيات؛ وهذا الحقل مخصص فقط لأكواد المكافآت الرسمية المعتمدة ولا يُسمح بإضافة نقاط عشوائية.
              </p>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  value={rewardCode}
                  onChange={(event) => { setRewardCode(event.target.value.toUpperCase()); setRewardCodeMessage(""); }}
                  placeholder="مثال: ABC12345"
                  aria-label="كود النجوم"
                  dir="ltr"
                  className="min-w-0 flex-1 rounded-xl bg-background border border-border px-3 py-3 text-center text-sm font-bold tracking-wider"
                />
                <button type="button" onClick={() => void redeemRewardCode()} disabled={!rewardCode.trim()} className="w-full shrink-0 rounded-xl bg-accent px-4 py-3 text-sm font-bold text-accent-foreground disabled:opacity-40 flex items-center justify-center gap-1 sm:w-auto">
                  <Gift className="w-4 h-4" /> إضافة
                </button>
              </div>
              {rewardCodeMessage && <p className="text-xs font-bold text-center text-accent">{rewardCodeMessage}</p>}
            </div>
          </div>
        </Section>

        {/* ===== الحساب والبيانات (تسجيل الدخول، المزامنة، النسخ الاحتياطي، الكاش، الإصدار) ===== */}
        <Section id="sec-backup" label="الحساب والبيانات" className="order-5 lg:col-span-2" icon={<ShieldCheck className="w-4 h-4" />} hint="احفظ تقدّم أطفالك في حساب، أو نزّل نسخة احتياطية — حتى لا يضيع التقدّم عند مسح الكاش أو تغيير الجهاز.">
          <div className="p-3 space-y-3">
            <p className="text-[11px] leading-relaxed text-muted-foreground">
              نسخة واحدة تجمع <b>كل</b> تقدّم الطفل المحفوظ على هذا الجهاز: النجوم، الآيات المسموعة،
              الشارات، السلسلة اليومية، الملفّات والشخصية، مشتريات المتجر، وجدول الوقت — حتى لا يضيع
              جهد الطفل بمسح كاش أو تغيير جهاز.
            </p>

{/* ===== النسخة على الإنترنت عبر حساب ===== */}
            <div className="rounded-2xl border border-border bg-background/60 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-sm font-extrabold text-foreground">
                  <Cloud className="w-4 h-4 text-accent" /> النسخة على الإنترنت (حساب)
                </span>
                {cloudUser && (
                  <button
                    type="button"
                    onClick={handleCloudSignOut}
                    disabled={cloudBusy !== null}
                    className="flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-[11px] font-bold text-muted-foreground disabled:opacity-50"
                  >
                    <LogOut className="w-3.5 h-3.5" /> خروج
                  </button>
                )}
              </div>

              {!cloudReady ? (
                <p className="text-[11px] leading-relaxed text-muted-foreground">
                  السحابة غير مهيّأة في هذه النسخة (مفتاح Supabase غير موجود)، لذلك لا يتوفّر الحفظ في حساب.
                </p>
              ) : cloudUser ? (
                <>
                  <p className="text-[11px] leading-relaxed text-muted-foreground">
                    مسجّل الدخول: <b dir="ltr" className="text-foreground">{cloudUser.email}</b> • مزامنة تلقائية
                  </p>
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-border/70 bg-secondary/50 px-3 py-2">
                    <span className="flex min-w-0 items-center gap-2 text-[11px] font-bold text-foreground">
                      {syncStatus.state === "checking" || syncStatus.state === "uploading" || syncStatus.state === "downloading" ? (
                        <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin text-accent" />
                      ) : (
                        <RefreshCw className="w-3.5 h-3.5 shrink-0 text-accent" />
                      )}
                      <span className={`truncate ${syncStatus.state === "error" ? "text-destructive" : ""}`}>{syncLabel}</span>
                    </span>
                    <button
                      type="button"
                      onClick={handleCloudSyncNow}
                      disabled={syncStatus.state === "checking" || syncStatus.state === "uploading" || syncStatus.state === "downloading"}
                      className="shrink-0 rounded-lg border border-border bg-background px-2.5 py-1.5 text-[10px] font-bold text-muted-foreground disabled:opacity-50"
                    >
                      مزامنة الآن
                    </button>
                  </div>
                  <p className="text-[10px] leading-relaxed text-muted-foreground">
                    يُرفع التقدّم تلقائياً بعد كل تغيير، ويُنزّل من حسابك عند وجود نسخة أحدث — بلا حفظ أو استعادة يدوية. استخدم «مزامنة الآن» فقط إذا أردت التحديث فوراً.
                  </p>
                </>
              ) : (
                <CloudAuthCard
                  onSignedIn={async () => {
                    const user = await getCloudUser();
                    setCloudUser(user);
                    const meta = await getCloudBackupMeta();
                    setCloudSavedAt(meta?.savedAt ?? null);
                    void syncCloudNow();
                  }}
                />
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[
                { label: "ملفّات الأطفال", value: String(backupSummary.profiles) },
                { label: "رصيد النجوم", value: backupSummary.coins.toLocaleString("en-US") },
                { label: "آيات مسموعة", value: backupSummary.listenedAyahs.toLocaleString("en-US") },
                { label: "أيام متتالية", value: String(backupSummary.streakDays) },
              ].map((stat) => (
                <div key={stat.label} className="rounded-xl border border-border/70 bg-background/60 px-2.5 py-2 text-center">
                  <div className="text-lg font-black text-accent">{stat.value}</div>
                  <div className="text-[10px] font-bold text-muted-foreground">{stat.label}</div>
                </div>
              ))}
            </div>

            <p className="text-center text-[10px] font-bold text-muted-foreground">
              حجم النسخة ≈ {backupSummary.sizeKb} كيلوبايت • {backupSummary.keyCount} عنصر محفوظ
            </p>

            <Hint className="text-center">
              زر التصدير ينزّل ملف JSON واحداً فيه كل التقدّم — أنشئه دورياً واحفظه في مكان آمن لاستعادته لاحقاً.
            </Hint>
            <button
              type="button"
              onClick={() => {
                const name = downloadKidsBackup();
                toast(
                  name
                    ? { title: "تم تصدير النسخة الاحتياطية", description: `اسم الملف: ${name}` }
                    : { title: "تعذر تصدير النسخة", description: "حاول مرة أخرى", variant: "destructive" },
                );
              }}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-accent/40 bg-accent/10 px-4 py-2.5 text-xs font-black text-accent active:scale-95 transition-transform"
            >
              <ShieldCheck className="w-4 h-4" /> تصدير النسخة الاحتياطية (ملف JSON)
            </button>

            {undoSnapshot && (
              <button
                type="button"
                onClick={handleUndoRestore}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-border bg-secondary px-4 py-2.5 text-xs font-bold text-foreground"
              >
                <Undo2 className="w-4 h-4" /> تراجع عن آخر استعادة
              </button>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/50">
              <button
                type="button"
                onClick={() => void handleClearTempCache()}
                disabled={clearingCache}
                className="inline-flex items-center gap-1.5 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-[11px] font-bold text-destructive hover:bg-destructive/15 active:scale-95 transition-all disabled:opacity-50"
              >
                {clearingCache ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                <span>مسح الكاش المؤقت</span>
              </button>
              <span className="rounded-full bg-secondary px-3 py-1.5 text-[11px] font-extrabold text-muted-foreground">
                {APP_VERSION_LABEL}
              </span>
            </div>
            <Hint>
              امسح الكاش المؤقت إذا توقّف التطبيق عن تحديث المحتوى أو ظهرت مشاكل في العرض. التقدّم والصوتيات المحمّلة لا تُمسّ.
            </Hint>

            <p className="flex items-start gap-1.5 text-[10px] leading-relaxed text-muted-foreground">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" />
              لا تتضمّن النسخة رمز ولي الأمر ولا الأسرار ولا ملفّات الصوت المخزّنة، ومسح الكاش المؤقت لا يمسّ تقدّم الطفل.
            </p>
          </div>
        </Section>

        {/* ===== الأداء والمظهر ===== */}
        <Section id="sec-appearance" label="الأداء والمظهر" className="order-4" icon={<Moon className="w-4 h-4" />} hint="اختر لون الواجهة وسرعة الأداء المناسبة لجهازك.">
          <div className="flex items-center justify-between gap-3 p-3 sm:p-3.5">
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-10 h-10 rounded-xl bg-secondary text-accent flex items-center justify-center shrink-0">
                {theme === "dark" ? <Moon className="w-5 h-5" /> : <Sun className="w-5 h-5" />}
              </span>
              <div className="min-w-0">
                <span className="block font-bold text-foreground">الثيم</span>
                <Hint>
                  يغيّر ألوان التطبيق بين الوضع النهاري والليلي. اختر الليلي للقراءة الليلية لتقليل إجهاد العين.
                </Hint>
              </div>
            </div>
            <div className="shrink-0">
              <DayNightSwitch size={20} id="settings-single-day-night-switch" />
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 p-3 sm:p-3.5">
            <div className="min-w-0 flex-1 basis-52">
              <span className="block font-bold text-foreground">وضع الأداء</span>
              <Hint>
                يتحكم في الحركات والمؤثرات. «تلقائي» يختار الأنسب لجهازك — اختر «سريع وخفيف» لأجهزة مثل Redmi A2، و«كامل» لجهاز قوي.
              </Hint>
              <Hint className="font-bold text-accent">
                الحالي: {liteActive ? "سريع وخفيف (توفير البطارية والمعالج)" : "كامل بالمؤثرات البصرية"}
              </Hint>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {([
                { id: "auto", label: "تلقائي" },
                { id: "lite", label: "سريع وخفيف" },
                { id: "full", label: "كامل" },
              ] as const).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setPerformanceMode(opt.id);
                    setPerfMode(opt.id);
                    setLiteActive(getLiteMode());
                    toast({ title: `تم ضبط وضع الأداء: ${opt.label}` });
                  }}
                  className={`px-3 py-1.5 rounded-full text-[11px] font-extrabold transition-all active:scale-95 ${
                    perfMode === opt.id ? "bg-accent text-accent-foreground shadow-soft" : "bg-secondary text-muted-foreground"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </Section>

        {/* ===== مظهر تظليل الآيات (المعلّم والطفل) ===== */}
        <Section id="sec-shading" label="مظهر تظليل الآيات (المعلّم والطفل)" className="order-7 lg:col-span-3" icon={<Palette className="w-4 h-4" />} hint="اختر شكل ولون التظليل الذي يتبع الصوت أثناء التلاوة في المصحف.">
          <Item
            icon={<Palette className="w-5 h-5 text-accent" />}
            title="إعدادات المظهر والتظليل"
            desc="اضغط لفتح تخصيص ألوان التظليل وشفافيته وإظهاره أو إخفائه — تُطبَّق التغييرات فوراً على المصحف."
            onClick={() => setShowShadingSettings(prev => !prev)}
            right={<ChevronLeft className={`w-5 h-5 text-muted-foreground transition-transform ${showShadingSettings ? "-rotate-90" : ""}`} />}
          />
          {showShadingSettings && (
            <div className="bg-background/50 border-t border-border animate-fade-in pb-3">
              {/* حالة التظليل العامة: مفعّل / مخفي */}
          <div className="flex items-center justify-between p-3.5">
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-xl bg-secondary text-accent flex items-center justify-center">
                <Palette className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <span className="block font-bold text-foreground">تظليل الآيات أثناء التلاوة</span>
                <Hint>
                  يُظهر تظليلاً متحركاً يتتبّع الصوت على الآية. أوقفه إذا أردت قراءة صافية بلا ألوان.
                </Hint>
              </div>
            </div>
            <button
              onClick={() => {
                const next = !shadingSettings.hidden;
                updateShading({ hidden: next });
              }}
              className={`px-3.5 py-1.5 rounded-full text-xs font-extrabold flex items-center gap-1.5 transition-all active:scale-95 ${
                !shadingSettings.hidden
                  ? "bg-accent text-accent-foreground shadow-soft"
                  : "bg-secondary text-muted-foreground"
              }`}
            >
              {!shadingSettings.hidden ? <><Eye className="w-3.5 h-3.5" /> مفعّل</> : <><EyeOff className="w-3.5 h-3.5" /> مخفي</>}
            </button>
          </div>

          {/* المعاينة الحية للآية الكريمة */}
          <div className="p-3.5 space-y-3 bg-muted/20">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                <Sparkles className="w-4 h-4 text-accent animate-pulse" />
                <span>معاينة حية لشكل التظليل على المصحف:</span>
              </div>
              {/* مفتاح التبديل للمعاينة: المعلم أو الطفل */}
              <div className="flex rounded-xl bg-secondary p-1">
                <button
                  type="button"
                  onClick={() => setPreviewSpeaker("teacher")}
                  className={`px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1 transition-all ${
                    previewSpeaker === "teacher"
                      ? "bg-amber-500 text-amber-950 shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Mic className="w-3.5 h-3.5" /> صوت المعلّم
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewSpeaker("kids")}
                  className={`px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1 transition-all ${
                    previewSpeaker === "kids"
                      ? "bg-sky-500 text-sky-950 shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Baby className="w-3.5 h-3.5" /> صوت الطفل
                </button>
              </div>
            </div>

            {/* صندوق عرض الآية المحاكي لصفحة المصحف */}
            {(() => {
              const activeColor = previewSpeaker === "teacher"
                ? (shadingSettings.teacherColor || "#f59e0b")
                : (shadingSettings.kidsColor || "#0ea5e9");
              const style = getAyahShadingStyle(activeColor, shadingSettings.opacity);
              return (
                <div
                  className="rounded-2xl p-4 text-center transition-all duration-300 relative overflow-hidden"
                  style={{
                    backgroundColor: shadingSettings.hidden ? "transparent" : style.fill,
                    borderWidth: "2px",
                    borderStyle: "solid",
                    borderColor: shadingSettings.hidden ? "var(--border)" : style.stroke,
                    boxShadow: shadingSettings.hidden ? "none" : `0 4px 20px ${style.glow}`,
                  }}
                >
                  <p className="font-quran text-lg md:text-xl text-foreground select-none leading-loose">
                    بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ ﴿١﴾
                  </p>
                  <div className="mt-1 flex items-center justify-center gap-2 text-[11px] font-bold text-muted-foreground">
                    <span>التظليل الحالي:</span>
                    <span
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-mono text-white text-[10px]"
                      style={{ backgroundColor: activeColor }}
                    >
                      {previewSpeaker === "teacher" ? <><GraduationCap className="w-3 h-3" /> المعلّم</> : <><Baby className="w-3 h-3" /> الطفل</>}: {activeColor}
                    </span>
                    <span>قوة الشفافية: {Math.round(shadingSettings.opacity * 100)}%</span>
                  </div>
                </div>
              );
            })()}
          </div>

          {/* لون تظليل المعلّم وحده */}
          <div className="p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-xl bg-amber-500/15 text-amber-600 flex items-center justify-center font-bold">
                  <Mic className="w-4 h-4" />
                </span>
                <div>
                  <h3 className="font-bold text-sm text-foreground">لون تظليل المعلّم</h3>
                  <Hint>اللون الذي يظهر على الآية أثناء صوت المعلّم. اختر لوناً واضحاً ومختلفاً عن لون الطفل.</Hint>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className="w-4 h-4 rounded-full border border-black/20 shadow-sm"
                  style={{ backgroundColor: shadingSettings.teacherColor || "#f59e0b" }}
                />
                <span className="text-xs font-mono font-bold px-2 py-1 rounded-lg bg-secondary text-foreground">
                  {shadingSettings.teacherColor || "#f59e0b"}
                </span>
              </div>
            </div>

            {/* باليت الألوان الجاهزة للمعلّم */}
            <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
              {PRESET_SHADING_COLORS.map(c => {
                const isSelected = (shadingSettings.teacherColor || "#f59e0b").toLowerCase() === c.hex.toLowerCase();
                return (
                  <button
                    key={`teacher-${c.key}`}
                    type="button"
                    onClick={() => {
                      updateShading({ teacherColor: c.hex });
                      setPreviewSpeaker("teacher");
                    }}
                    className={`flex flex-col items-center gap-1 p-2 rounded-xl border-2 transition-all active:scale-95 ${
                      isSelected
                        ? "border-amber-500 bg-amber-500/10 shadow-sm scale-105"
                        : "border-border/40 bg-secondary/30 hover:border-border"
                    }`}
                  >
                    <span
                      className="w-7 h-7 rounded-full flex items-center justify-center shadow-inner"
                      style={{ backgroundColor: c.hex }}
                    >
                      {isSelected && <Check className="w-3.5 h-3.5 text-white stroke-[3] drop-shadow" />}
                    </span>
                    <span className="text-[10px] font-bold text-foreground/80">{c.label}</span>
                  </button>
                );
              })}
            </div>

            {/* التعيين اليدوي للون المعلّم */}
            <div className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-secondary/50 border border-border/60">
              <div className="flex items-center gap-2.5 min-w-0">
                <label
                  htmlFor="settings-teacher-color-picker"
                  className="relative cursor-pointer group shrink-0"
                  title="انقر لفتح منتقي الألوان اليدوي"
                >
                  <input
                    id="settings-teacher-color-picker"
                    type="color"
                    value={shadingSettings.teacherColor || "#f59e0b"}
                    onChange={(e) => {
                      updateShading({ teacherColor: e.target.value });
                      setPreviewSpeaker("teacher");
                    }}
                    className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
                  />
                  <div
                    className="w-9 h-9 rounded-xl border-2 border-white shadow-md flex items-center justify-center transition-transform group-hover:scale-105"
                    style={{ backgroundColor: shadingSettings.teacherColor || "#f59e0b" }}
                  >
                    <Palette className="w-4 h-4 text-white drop-shadow" />
                  </div>
                </label>
                <div className="min-w-0">
                  <span className="block font-bold text-xs text-foreground">تعيين يدوي للون المعلّم</span>
                  <Hint>استخدمه لاختيار درجة لون غير موجودة في القائمة.</Hint>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <span className="text-xs text-muted-foreground font-mono">#</span>
                <input
                  type="text"
                  maxLength={7}
                  value={shadingSettings.teacherColor || "#f59e0b"}
                  onChange={(e) => {
                    const val = e.target.value.startsWith("#") ? e.target.value : `#${e.target.value}`;
                    if (val.length <= 7) {
                      updateShading({ teacherColor: val });
                      setPreviewSpeaker("teacher");
                    }
                  }}
                  className="w-24 px-2.5 py-1.5 text-center text-xs font-mono font-bold rounded-lg border border-border bg-background text-foreground uppercase tracking-wider"
                  placeholder="#f59e0b"
                  dir="ltr"
                />
              </div>
            </div>
          </div>

          {/* لون تظليل الطفل وحده */}
          <div className="p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-xl bg-sky-500/15 text-sky-600 flex items-center justify-center font-bold">
                  <Baby className="w-4 h-4" />
                </span>
                <div>
                  <h3 className="font-bold text-sm text-foreground">لون تظليل الطفل</h3>
                  <Hint>اللون الذي يظهر على الآية أثناء ترديد الطفل. يُنصح بلون مختلف عن لون المعلّم ليسهل التمييز.</Hint>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className="w-4 h-4 rounded-full border border-black/20 shadow-sm"
                  style={{ backgroundColor: shadingSettings.kidsColor || "#0ea5e9" }}
                />
                <span className="text-xs font-mono font-bold px-2 py-1 rounded-lg bg-secondary text-foreground">
                  {shadingSettings.kidsColor || "#0ea5e9"}
                </span>
              </div>
            </div>

            {/* باليت الألوان الجاهزة للطفل */}
            <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
              {PRESET_SHADING_COLORS.map(c => {
                const isSelected = (shadingSettings.kidsColor || "#0ea5e9").toLowerCase() === c.hex.toLowerCase();
                return (
                  <button
                    key={`kids-${c.key}`}
                    type="button"
                    onClick={() => {
                      updateShading({ kidsColor: c.hex });
                      setPreviewSpeaker("kids");
                    }}
                    className={`flex flex-col items-center gap-1 p-2 rounded-xl border-2 transition-all active:scale-95 ${
                      isSelected
                        ? "border-sky-500 bg-sky-500/10 shadow-sm scale-105"
                        : "border-border/40 bg-secondary/30 hover:border-border"
                    }`}
                  >
                    <span
                      className="w-7 h-7 rounded-full flex items-center justify-center shadow-inner"
                      style={{ backgroundColor: c.hex }}
                    >
                      {isSelected && <Check className="w-3.5 h-3.5 text-white stroke-[3] drop-shadow" />}
                    </span>
                    <span className="text-[10px] font-bold text-foreground/80">{c.label}</span>
                  </button>
                );
              })}
            </div>

            {/* التعيين اليدوي للون الطفل */}
            <div className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-secondary/50 border border-border/60">
              <div className="flex items-center gap-2.5 min-w-0">
                <label
                  htmlFor="settings-kids-color-picker"
                  className="relative cursor-pointer group shrink-0"
                  title="انقر لفتح منتقي الألوان اليدوي"
                >
                  <input
                    id="settings-kids-color-picker"
                    type="color"
                    value={shadingSettings.kidsColor || "#0ea5e9"}
                    onChange={(e) => {
                      updateShading({ kidsColor: e.target.value });
                      setPreviewSpeaker("kids");
                    }}
                    className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
                  />
                  <div
                    className="w-9 h-9 rounded-xl border-2 border-white shadow-md flex items-center justify-center transition-transform group-hover:scale-105"
                    style={{ backgroundColor: shadingSettings.kidsColor || "#0ea5e9" }}
                  >
                    <Palette className="w-4 h-4 text-white drop-shadow" />
                  </div>
                </label>
                <div className="min-w-0">
                  <span className="block font-bold text-xs text-foreground">تعيين يدوي للون الطفل</span>
                  <Hint>استخدمه لاختيار درجة لون غير موجودة في القائمة.</Hint>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <span className="text-xs text-muted-foreground font-mono">#</span>
                <input
                  type="text"
                  maxLength={7}
                  value={shadingSettings.kidsColor || "#0ea5e9"}
                  onChange={(e) => {
                    const val = e.target.value.startsWith("#") ? e.target.value : `#${e.target.value}`;
                    if (val.length <= 7) {
                      updateShading({ kidsColor: val });
                      setPreviewSpeaker("kids");
                    }
                  }}
                  className="w-24 px-2.5 py-1.5 text-center text-xs font-mono font-bold rounded-lg border border-border bg-background text-foreground uppercase tracking-wider"
                  placeholder="#0ea5e9"
                  dir="ltr"
                />
              </div>
            </div>
          </div>

          {/* قوة وشفافية التظليل */}
          <div className="p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <div className="min-w-0">
                <span className="block font-bold text-sm text-foreground">قوة وشفافية التظليل</span>
                <Hint>تزيد وضوح اللون فوق الكلمات. ارفعها لوضوح أكبر، أو اخفضها لقراءة أهدأ وأقرب لورق المصحف.</Hint>
              </div>
              <span className="text-sm font-extrabold text-accent bg-accent/10 px-2.5 py-1 rounded-full tabular-nums">
                {Math.round(shadingSettings.opacity * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={30}
              max={100}
              step={5}
              value={Math.round(shadingSettings.opacity * 100)}
              onChange={(e) => updateShading({ opacity: Number(e.target.value) / 100 })}
              className="w-full h-3 rounded-full appearance-none cursor-pointer"
              style={{
                background: `linear-gradient(to right, var(--accent) ${((shadingSettings.opacity - 0.3) / 0.7) * 100}%, rgba(0,0,0,0.08) ${((shadingSettings.opacity - 0.3) / 0.7) * 100}%)`,
              }}
              aria-label="قوة التظليل"
            />
            <div className="flex justify-between text-[10px] text-muted-foreground font-bold px-0.5">
              <span>أهدأ وأخف (30%)</span>
              <span>أبرز وأوضح (100%)</span>
            </div>
          </div>

          {/* أزرار الإجراءات: استعادة الافتراضي + الانتقال للمصحف */}
          <div className="p-3.5 flex flex-wrap items-center justify-between gap-2 bg-muted/20">
            <button
              type="button"
              onClick={() => {
                updateShading({
                  teacherColor: DEFAULT_SETTINGS.teacherColor,
                  kidsColor: DEFAULT_SETTINGS.kidsColor,
                  opacity: DEFAULT_SETTINGS.opacity,
                  hidden: false,
                });
                toast({ title: "تمت استعادة إعدادات التظليل الافتراضية" });
              }}
              className="px-3.5 py-2 rounded-xl text-xs font-bold text-muted-foreground hover:text-foreground bg-secondary hover:bg-secondary/80 flex items-center gap-1.5 transition-all active:scale-95"
            >
              <RotateCcw className="w-3.5 h-3.5" /> استعادة الألوان الافتراضية
            </button>

            <button
              type="button"
              onClick={() => navigate("/mushaf")}
              className="px-4 py-2 rounded-xl text-xs font-extrabold text-accent bg-accent/15 hover:bg-accent/25 flex items-center gap-1.5 transition-all active:scale-95"
            >
              <BookOpen className="w-3.5 h-3.5" /> تجربة التظليل في المصحف الآن
            </button>
          </div>
          </div>
          )}
        </Section>

        {/* ===== التلاوة والصوت والتحميل ===== */}
        <Section id="sec-audio" label="التلاوة والصوت والتحميل" className="order-3 lg:col-span-2" icon={<Headphones className="w-4 h-4" />} hint="تحكم في مصدر التلاوة وتشغيلها في الخلفية وأصوات الألعاب والتحميل للاستخدام دون إنترنت.">
          <div className="flex items-center justify-between gap-3 p-3">
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-10 h-10 rounded-xl bg-secondary text-accent flex items-center justify-center shrink-0">
                <Download className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <span className="block font-bold">استخدام الصوت المحمّل تلقائياً</span>
                <Hint>
                  يشغّل السورة المحفوظة على الجهاز بدل الجلب من الإنترنت — فعّله لتوفير البيانات وسرعة التشغيل، وأوقفه لتجربة أحدث نسخة من السيرفر.
                </Hint>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                const next = !preferOffline;
                setPreferOffline(next);
                saveReaderPrefs({ preferOfflineAudio: next });
                toast({ title: next ? "تم تفعيل أولوية الصوت المحمّل محلياً" : "تم إيقاف أولوية الصوت المحمّل" });
              }}
              className={`shrink-0 px-3.5 py-1.5 rounded-full text-xs font-extrabold transition-all active:scale-95 ${
                preferOffline ? "bg-accent text-accent-foreground shadow-soft" : "bg-secondary text-muted-foreground"
              }`}
            >
              {preferOffline ? "مفعّل" : "معطّل"}
            </button>
          </div>
          <Item
            icon={<BookOpen className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />}
            title="إدارة الصوتيات المحمّلة"
            desc="افتح المصحف أو قائمة السور لتنزيل السور وحذفها. نزّل السور مسبقاً قبل السفر أو عند ضعف الإنترنت للاستماع دون اتصال."
            onClick={() => navigate("/mushaf")}
          />
          <div className="flex items-center justify-between gap-3 p-3">
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-10 h-10 rounded-xl bg-secondary text-accent flex items-center justify-center shrink-0">
                <Headphones className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <span className="block font-bold">تشغيل في الخلفية</span>
                <Hint>
                  يستمر في التلاوة عند قفل الشاشة أو تصغير التطبيق. فعّله للاستماع الطويل، وأوقفه لتوفير البطارية.
                </Hint>
              </div>
            </div>
            <button
              onClick={() => {
                const next = !bgAudio;
                setBgAudio(next);
                setBackgroundAudioEnabled(next);
                toast({ title: next ? "تم تفعيل التشغيل في الخلفية" : "تم تعطيل التشغيل في الخلفية" });
              }}
              className={`shrink-0 px-3.5 py-1.5 rounded-full text-xs font-extrabold transition-all active:scale-95 ${
                bgAudio ? "bg-accent text-accent-foreground shadow-soft" : "bg-secondary text-muted-foreground"
              }`}
            >
              {bgAudio ? "مفعّل" : "معطّل"}
            </button>
          </div>
          <div className="flex items-center justify-between gap-3 p-3">
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-10 h-10 rounded-xl bg-secondary text-accent flex items-center justify-center shrink-0">
                <Sparkles className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <span className="block font-bold">أصوات الألعاب</span>
                <Hint>
                  يشغّل أو يكتم المؤثرات وأصوات التشجيع في الألعاب. اكتمها في الأماكن الهادئة أو ليلاً.
                </Hint>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                const nextMuted = !gameSoundMuted;
                if (nextMuted) stopGameVoice();
                saveSoundPrefs({ muted: nextMuted });
                setGameSoundMuted(nextMuted);
                toast({ title: nextMuted ? "تم كتم أصوات الألعاب" : "تم تشغيل أصوات الألعاب" });
              }}
              className={`shrink-0 px-3.5 py-1.5 rounded-full text-xs font-extrabold transition-all active:scale-95 ${
                !gameSoundMuted ? "bg-accent text-accent-foreground shadow-soft" : "bg-secondary text-muted-foreground"
              }`}
            >
              {!gameSoundMuted ? "مفعّلة" : "مكتومة"}
            </button>
          </div>
        </Section>

        {/* ===== الودجت (الهاتف فقط) ===== */}
        {isMobileDevice && (
        <Section id="sec-widget" label="الودجت" className="order-9 lg:col-span-1" icon={<LayoutGrid className="w-4 h-4" />} hint="أضف آية اليوم وذكر اليوم ونجومك إلى شاشة هاتفك الرئيسية.">
          <div className="space-y-3 p-3 sm:p-4">
            <p className="text-[11px] leading-relaxed text-muted-foreground">
              ودجت الهاتف: <span className="font-extrabold text-foreground">آية اليوم</span>، <span className="font-extrabold text-foreground">ذكر اليوم</span>، <span className="font-extrabold text-foreground">نجومي ووردي</span>، و<span className="font-extrabold text-foreground">ورد اليوم</span> — بستة أشكال جميلة وستة أحجام: 3×3، 4×3، 3×4، 4×4، 4×2، 5×3.
            </p>

            <button
              type="button"
              onClick={() => setWidgetPromptOpen(true)}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-accent px-3 py-2.5 text-xs font-extrabold text-accent-foreground shadow-soft transition active:scale-95"
            >
              <Smartphone className="h-4 w-4" /> طريقة إضافة الودجت
            </button>

            <button
              type="button"
              onClick={() => navigate("/widget")}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-border bg-secondary px-3 py-2.5 text-xs font-extrabold text-foreground transition active:scale-95"
            >
              <LayoutGrid className="h-4 w-4" /> اختيار الشكل والحجم (6 أشكال)
            </button>
            <div className="space-y-1.5 rounded-xl border border-border/70 bg-secondary/40 px-3 py-2.5 text-[11px] font-bold leading-relaxed text-muted-foreground">
              <p className="flex items-start gap-1.5"><Smartphone className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" /> أندرويد: اضغط مطولاً على الشاشة الرئيسية ← «الودجت» ← اختر «آية اليوم» أو «ذكر اليوم» لمصحف أيوب أمين.</p>
              <p className="flex items-start gap-1.5"><Smartphone className="mt-0.5 h-3.5 w-3.5 shrink-0 text-foreground" /> آيفون / آيباد: اضغط مطولاً على الشاشة الرئيسية ← زر + ← اختر ودجت «مصحف أيوب أمين».</p>
            </div>
          </div>
        </Section>
        )}

        <WidgetPrompt isOpen={widgetPromptOpen} onClose={() => setWidgetPromptOpen(false)} />

        {/* ===== التطبيق ===== */}
        <Section id="sec-app" label="التطبيق والدعم" className={`order-8 ${isMobileDevice ? "lg:col-span-2" : "lg:col-span-3"}`} icon={<BarChart3 className="w-4 h-4" />} hint="الخصوصية والإشعارات والدعم والإبلاغ عن المشاكل.">
          <div className="flex items-center justify-between gap-3 p-3">
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-10 h-10 rounded-xl bg-secondary text-accent flex items-center justify-center shrink-0">
                <BarChart3 className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <span className="block break-words font-bold">تحليلات الاستخدام (PostHog)</span>
                <Hint>
                  يرسل أحداث استخدام مجهولة الهوية وإخفاء كامل للحقول لمساعدتنا على تحسين التطبيق. أوقفه إن أردت منع الإرسال.
                </Hint>
              </div>
            </div>
            <button
              onClick={() => {
                const next = !analyticsOn;
                setAnalyticsOn(next);
                setAnalyticsConsent(next);
                toast({ title: next ? "تم تفعيل التحليلات" : "تم إيقاف التحليلات" });
              }}
              className={`px-3.5 py-1.5 rounded-full text-xs font-extrabold transition-all active:scale-95 shrink-0 ${
                analyticsOn ? "bg-accent text-accent-foreground shadow-soft" : "bg-secondary text-muted-foreground"
              }`}
            >
              {analyticsOn ? "مفعّل" : "معطّل"}
            </button>
          </div>
          <Item
            icon={<Bell className="w-5 h-5 text-amber-500" />}
            title="الإشعارات والتذكيرات"
            desc="تذكيرك بالورد اليومي والأذكار في موعدها — فعّلها إن أردت تذكيراً تلقائياً. اضغط لمنح الإذن."
            onClick={() => {
              void (async () => {
                const granted = await requestNotificationPermission();
                if (granted) {
                  try { await scheduleMobileReminders(); } catch { /* ignore */ }
                  toast({
                    title: "الإشعارات مفعّلة",
                    description: "ستصلك تذكيرات الورد القرآني في وقتها المحدد.",
                  });
                } else {
                  toast({
                    title: "إذن الإشعارات غير ممنوح",
                    description: "فعّل الإشعارات من إعدادات الجهاز أو المتصفح ثم أعد المحاولة.",
                    variant: "destructive",
                  });
                }
              })();
            }}
          />
          <Item
            icon={<WhatsAppIcon className="w-5 h-5 text-[#25D366]" />}
            title={`تواصل مع الدعم الفني عبر واتساب (${SUPPORT_WHATSAPP_DISPLAY})`}
            desc="راسلنا مباشرة عبر واتساب للإبلاغ عن مشكلة أو اقتراح تحسين."
            onClick={() => {
              void openWhatsAppSupport();
              toast({
                title: "جاري فتح واتساب الدعم الفني",
                description: `مراسلة فورية مباشرة على الرقم (${SUPPORT_WHATSAPP_DISPLAY})`,
              });
            }}
          />
          <Item
            icon={<ShieldCheck className="w-5 h-5 text-emerald-500" />}
            title="بنود الموافقة وسياسة الخصوصية والاستخدام"
            desc="اقرأ الشروط وسياسة الخصوصية. لا تُشارك بياناتك مع جهات خارجية، وصور الأطفال لا تُرفع للسيرفر."
            onClick={() => setShowTerms(true)}
          />
          <Item icon={<Power className="w-5 h-5 text-destructive" />} title="إغلاق التطبيق والخروج" desc="يغلق النافذة بالكامل مع حفظ الجلسة وتقدّمك — استخدمه لإنهاء الاستخدام لا لتصغير النافذة." onClick={() => closeTauriApp()} />
        </Section>

        {/* ===== أدوات المعلّم — ظاهرة دائماً للجوال والحاسوب ===== */}
        <Section
          id="sec-teacher"
          label="أدوات المعلّم"
          className="order-10 lg:col-span-3"
          icon={<GraduationCap className="w-4 h-4" />}
          hint="أدوات متقدّمة للمعلّم وإعداد المحتوى — ليست مطلوبة للاستخدام اليومي."
        >
          <div className="relative space-y-3.5 overflow-hidden bg-gradient-to-bl from-amber-500/10 via-card to-violet-500/10 p-3.5 sm:p-5">
            <span aria-hidden className="pointer-events-none absolute -top-16 -left-12 h-44 w-44 rounded-full bg-amber-400/15 blur-3xl" />
            <span aria-hidden className="pointer-events-none absolute -bottom-20 -right-12 h-44 w-44 rounded-full bg-violet-500/15 blur-3xl" />

            <div className="relative flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400 to-amber-600 text-white shadow-lg">
                  <GraduationCap className="h-6 w-6" />
                </span>
                <div className="min-w-0">
                  <h3 className="text-sm font-extrabold text-foreground">أدوات إعداد المحتوى</h3>
                  <p className="text-[11px] leading-relaxed text-muted-foreground">
                    ظلّل الآيات، اربطها بموقع الصوت، وحدّد من يتكلّم — كل شيء من مكان واحد.
                  </p>
                </div>
              </div>
              {import.meta.env.VITE_TEACHER_TOOLS !== "false" && (
                <button
                  type="button"
                  onClick={() => navigate("/teacher-tools")}
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-foreground/90 px-3.5 py-2 text-[11px] font-extrabold text-background transition-all active:scale-95"
                >
                  كل الأدوات <ChevronLeft className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* لوحة الحالة + تحكم سريع من غير مغادرة القسم */}
            <div className="relative space-y-2.5 rounded-2xl border border-border/60 bg-card/70 p-3">
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl border border-border/60 bg-background/60 px-1.5 py-2">
                  <div className="text-[10px] font-bold text-muted-foreground">التظليل</div>
                  <div className={`text-xs font-extrabold ${shadingSettings.hidden ? "text-destructive" : "text-emerald-600 dark:text-emerald-400"}`}>
                    {shadingSettings.hidden ? "مخفي" : "مفعّل"}
                  </div>
                </div>
                <div className="rounded-xl border border-border/60 bg-background/60 px-1.5 py-2">
                  <div className="text-[10px] font-bold text-muted-foreground">الصوت المظلَّل</div>
                  <div className="text-xs font-extrabold text-foreground">
                    {(shadingSettings.speaker || "teacher") === "kids" ? "الطفل" : "المعلّم"}
                  </div>
                </div>
                <div className="rounded-xl border border-border/60 bg-background/60 px-1.5 py-2">
                  <div className="text-[10px] font-bold text-muted-foreground">الشفافية</div>
                  <div className="text-xs font-extrabold text-accent tabular-nums">{Math.round(shadingSettings.opacity * 100)}%</div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => updateShading({ hidden: !shadingSettings.hidden })}
                  className="flex shrink-0 items-center gap-1.5 rounded-xl bg-secondary px-3 py-2 text-[11px] font-extrabold text-foreground transition-all active:scale-95"
                >
                  {shadingSettings.hidden ? <><Eye className="h-3.5 w-3.5 text-accent" /> إظهار التظليل</> : <><EyeOff className="h-3.5 w-3.5 text-muted-foreground" /> إخفاء التظليل</>}
                </button>
                <input
                  type="range"
                  min={30}
                  max={100}
                  step={5}
                  value={Math.round(shadingSettings.opacity * 100)}
                  onChange={(e) => updateShading({ opacity: Number(e.target.value) / 100 })}
                  className="h-2.5 min-w-0 flex-1 cursor-pointer appearance-none rounded-full"
                  style={{
                    background: `linear-gradient(to right, var(--accent) ${((shadingSettings.opacity - 0.3) / 0.7) * 100}%, rgba(0,0,0,0.08) ${((shadingSettings.opacity - 0.3) / 0.7) * 100}%)`,
                  }}
                  aria-label="شفافية التظليل السريعة"
                />
              </div>
            </div>

            {/* ربط التظليل بالصوت — اختيار من يتكلّم + ربط تلقائي بمقاطع الصوت */}
            <div className="relative space-y-2.5 rounded-2xl border border-amber-500/25 bg-background/70 p-3">
              <div className="flex items-center gap-2">
                <Link2 className="h-4 w-4 text-amber-500" />
                <h4 className="text-xs font-extrabold text-foreground">ربط التظليل بالصوت</h4>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {([
                  { key: "teacher" as const, title: "تظليل صوت المعلّم", color: shadingSettings.teacherColor || "#f59e0b", Icon: Mic, tint: "bg-amber-500/15 text-amber-600" },
                  { key: "kids" as const, title: "تظليل صوت الطفل", color: shadingSettings.kidsColor || "#0ea5e9", Icon: Baby, tint: "bg-sky-500/15 text-sky-600" },
                ]).map((m) => {
                  const active = (shadingSettings.speaker || "teacher") === m.key;
                  return (
                    <button
                      key={m.key}
                      type="button"
                      onClick={() => {
                        updateShading({ speaker: m.key });
                        setPreviewSpeaker(m.key);
                        toast({ title: m.key === "teacher" ? "التظليل يتبع صوت المعلّم" : "التظليل يتبع صوت الطفل" });
                      }}
                      className={`flex items-center gap-2.5 rounded-xl border-2 p-2.5 text-right transition-all active:scale-[0.98] ${active ? "border-amber-500 bg-amber-500/10 shadow-sm" : "border-border/60 bg-card/60 hover:border-amber-400/50"}`}
                    >
                      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${m.tint}`}>
                        <m.Icon className="h-4 w-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-xs font-extrabold text-foreground">{m.title}</span>
                        <span className="block font-mono text-[10px] text-muted-foreground">{m.color}</span>
                      </span>
                      <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 ${active ? "border-amber-500 bg-amber-500" : "border-border"}`}>
                        {active && <Check className="h-2.5 w-2.5 text-white stroke-[4]" />}
                      </span>
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => navigate("/sync-audio")}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-[11px] font-extrabold text-amber-700 transition-all active:scale-[0.98] dark:text-amber-300"
              >
                <Sparkles className="h-3.5 w-3.5" /> ربط تلقائي بمقاطع الصوت — استوديو الربط
              </button>
              <p className="text-[10px] leading-relaxed text-muted-foreground">
                اللونان يُضبطان من قسم «مظهر تظليل الآيات» في أعلى الصفحة — وهنا تختار أيّ صوت يستخدم أيّ لون أثناء التشغيل.
              </p>
            </div>

            {/* الآيات الطويلة: تقسيم الآية الواحدة بين المعلّم والطفل */}
            <div className="relative space-y-2.5 rounded-2xl border border-violet-500/25 bg-background/70 p-3">
              <div className="flex items-center gap-2">
                <Scissors className="h-4 w-4 text-violet-500" />
                <h4 className="text-xs font-extrabold text-foreground">آية طويلة؟ اقسمها بين المعلّم والطفل</h4>
              </div>
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                في السور الطويلة لا تُقرأ الآية دفعة واحدة: يقرأ المعلّم جزءاً، يكرّره الطفل، ثم يُكمل المعلّم الجزء التالي — والتظليل ينتقل مع كل جزء.
              </p>
              <ol className="space-y-1.5">
                {[
                  "افتح استوديو الربط واختر السورة وملف الصوت.",
                  "على الآية الطويلة اضغط «تقسيم» إلى نصفين أو ثلاثة — التقسيم الذكي يضع الحدّ عند الوقف/النَفَس.",
                  "راجع التناوب: معلّم (١) ← طفل (١) ← معلّم (٢) … ثم احفظ ليُطبَّق في المصحف.",
                ].map((line, i) => (
                  <li key={i} className="flex items-start gap-2 text-[11px] leading-relaxed text-muted-foreground">
                    <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-violet-500/15 text-[9px] font-black text-violet-600 dark:text-violet-300">
                      {i + 1}
                    </span>
                    <span>{line}</span>
                  </li>
                ))}
              </ol>
              <button
                type="button"
                onClick={() => navigate("/sync-audio")}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-violet-500/30 bg-violet-500/10 px-3 py-2.5 text-[11px] font-extrabold text-violet-700 transition-all active:scale-[0.98] dark:text-violet-300"
              >
                <Link2 className="h-3.5 w-3.5" /> افتح استوديو تقسيم وربط الآيات
              </button>
            </div>

            {/* أدوات سريعة: الجوال عمودان، الحاسوب أربعة */}
            <div className="relative grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[
                { to: "/calibrate", title: "معايرة التظليل", Icon: Pencil },
                { to: "/timings", title: "توقيت الآيات", Icon: Timer },
                { to: "/shading-settings", title: "ألوان التظليل", Icon: Palette },
                { to: "/recitation-methods", title: "تقسيم الصوت", Icon: Scissors },
              ].map((t) => (
                <button
                  key={t.to}
                  type="button"
                  onClick={() => navigate(t.to)}
                  className="flex flex-col items-center gap-1.5 rounded-xl border border-border/70 bg-card/80 p-3 text-center transition-all hover:border-amber-400/60 hover:shadow-soft active:scale-95"
                >
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-secondary text-accent">
                    <t.Icon className="h-4 w-4" />
                  </span>
                  <span className="text-[11px] font-extrabold text-foreground">{t.title}</span>
                </button>
              ))}
            </div>
          </div>
        </Section>

        {/* ===== أدوات المالك (تظهر فقط في وضع المالك) ===== */}
        {owner && (
          <Section id="sec-owner" label="أدوات المالك (قيد التطوير)" className="order-11 lg:col-span-3" icon={<Wrench className="w-4 h-4" />}>
            <Item icon={<Wrench className="w-5 h-5" />} title="أدمن الألعاب" desc="إدارة ألعاب السيرفر: الرابط، الإخفاء، والتحميل للأجهزة" onClick={() => setShowAdmin(true)} />
            <Item icon={<Lock className="w-5 h-5" />} title="إيقاف وضع المالك" desc="إظهار رسالة التطوير للمستخدمين" onClick={disableOwner} />
          </Section>
        )}



        <p className="pt-1 text-center text-[11px] leading-relaxed text-muted-foreground lg:col-span-3">العمل الكامل دون إنترنت قيد التوسعة تدريجياً.</p>
      </div>

      {pinFlow === "verifyOld" && (
        <PinModal mode="verify" title="أدخل كلمة المرور الحالية" onSuccess={() => setPinFlow("setNew")} onCancel={() => setPinFlow(null)} />
      )}
      {pinFlow === "setNew" && (
        <PinModal mode="set" title="اختر كلمة مرور جديدة (٤ أرقام)" onSuccess={() => { 
          setHasPin(true); 
          setPinFlow(null); 
          toast({ title: "تم حفظ كلمة المرور" });
          if (pendingMode === "kids") {
             setMode("kids"); setAppMode("kids");
             setKidsLocked(true);
             if (getProfiles().length === 0) addProfile({ name: "طفلي" });
             setPendingMode(null);
             toast({ title: "وضع الأطفال" });
          }
        }} onCancel={() => { setPinFlow(null); setPendingMode(null); }} />
      )}

      {showAdmin && <AdminGamesModal onClose={() => setShowAdmin(false)} />}
      <TermsPrivacyModal isOpen={showTerms} onClose={() => setShowTerms(false)} />
      {showIntroPreview && <Intro3DCarousel forceShow onFinish={() => setShowIntroPreview(false)} />}
      <AppFooter />
    </div>
  );
}
