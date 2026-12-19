import { useEffect, useState } from "react";
import {
  Check,
  Baby,
  Plus,
  Trash2,
  Minus,
  KeyRound,
  Shield,
  BookOpen,
  Headphones,
  Settings,
  Star,
  Gamepad2,
  Trophy,
  Sparkles,
  BookmarkCheck,
  ArrowLeftRight,
  Youtube,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  Crown,
  Volume2,
  Lock,
  Award,
  Clock,
  Bell,
  Timer,
  Target,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Frame,
  CopyCheck
} from "lucide-react";

import {
  setAppMode,
  addProfile,
  setActiveProfile,
  kidsHidden,
  setKidsHidden,
  setPureMode,
  isPureMode,
  isPureModePermanent,
  lockPureModePermanently,
  KID_AVATARS_BOY,
  KID_AVATARS_GIRL,
  SHOP_AVATARS_BOY,
  SHOP_AVATARS_GIRL,
  SHOP_FRAMES,
  KID_COLORS,
  type AppMode
} from "../data/kidsProfile";
import { setKidsPin, setKidsLocked } from "../data/kidsLock";
import { saveReminderSettings, requestNotificationPermission } from "../utils/notifications";
import { captureEvent } from "../utils/posthog";
import Avatar from "./Avatar";
import TermsPrivacyModal from "./TermsPrivacyModal";
import { openExternalUrl } from "../utils/tauriUtils";
import { markOnboarded, markTermsAccepted, hasAcceptedTerms } from "../utils/onboarding";
import OnboardingDownloadStep from "./OnboardingDownloadStep";

interface NewKid {
  name: string;
  age: number;
  gender: "boy" | "girl";
  avatar: string;
  frame: string;
  color: string;
  dailyGoal: number;
  playLimit: number;
  autoOpenGames: boolean;
  reminderEnabled: boolean;
  reminderTime: string;
}

const UNLOCKED_BOY_AVATARS = Array.from(
  new Map(
    [
      { value: KID_AVATARS_BOY[0], label: "الحافظ الصغير" },
      ...SHOP_AVATARS_BOY.filter((a) => a.cost === 0).map((a) => ({ value: a.value, label: a.label })),
    ].map((item) => [item.value, item])
  ).values()
);

const UNLOCKED_GIRL_AVATARS = Array.from(
  new Map(
    [
      { value: KID_AVATARS_GIRL[0], label: "الحافظة الصغيرة" },
      ...SHOP_AVATARS_GIRL.filter((a) => a.cost === 0).map((a) => ({ value: a.value, label: a.label })),
    ].map((item) => [item.value, item])
  ).values()
);

const UNLOCKED_FRAMES = [
  ...SHOP_FRAMES.filter((f) => f.cost === 0).map((f) => ({ value: f.value, label: f.label })),
  { value: "frame-none", label: "بدون إطار" },
];

const DEFAULT_FRAME = UNLOCKED_FRAMES[0]?.value || "frame-starter-stars";

const makeDefaultKid = (index = 0): NewKid => ({
  name: "",
  age: 6,
  gender: "boy",
  avatar: UNLOCKED_BOY_AVATARS[0]?.value || KID_AVATARS_BOY[0],
  frame: DEFAULT_FRAME,
  color: KID_COLORS[index % KID_COLORS.length],
  dailyGoal: 10,
  playLimit: 30,
  autoOpenGames: true,
  reminderEnabled: true,
  reminderTime: "17:00",
});

export default function WelcomeOverlay({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState(0);
  const [mode, setMode] = useState<AppMode>("parent");
  const [parentStyle, setParentStyle] = useState<"pure" | "flexible">("pure");
  const [kids, setKids] = useState<NewKid[]>(() => [makeDefaultKid(0)]);
  const [activePrefIdx, setActivePrefIdx] = useState(0);
  const [pin, setPin] = useState("");
  const [pin2, setPin2] = useState("");
  const [pureConfirmOpen, setPureConfirmOpen] = useState(false);
  const [pureLocked, setPureLocked] = useState(() => isPureModePermanent());
  const [acceptedTerms, setAcceptedTerms] = useState(() => hasAcceptedTerms());
  const [termsOpen, setTermsOpen] = useState(false);

  useEffect(() => {
    captureEvent("onboarding_started");
  }, []);

  // إبقاء مؤشر الطفل المختار ضمن الحدود عند حذف طفل
  useEffect(() => {
    if (activePrefIdx >= kids.length) {
      setActivePrefIdx(Math.max(0, kids.length - 1));
    }
  }, [kids.length, activePrefIdx]);

  const kidsOff = kidsHidden() || isPureMode();
  const effMode: AppMode = kidsOff ? "parent" : mode;

  const stepKeys = kidsOff
    ? ["welcome", "download"]
    : mode === "parent"
      ? ["welcome", "who", "parent_style", "download"]
      : ["welcome", "who", "kids", "prefs", "pin", "download"];

  const cur = stepKeys[step] || stepKeys[0];
  const lastIdx = stepKeys.length - 1;
  const pinValid = /^\d{4}$/.test(pin) && pin === pin2;
  const pinOk = pinValid;

  const finalize = () => {
    const finalMode = effMode;
    const namedKids = kids.filter((k) => k.name.trim()).length;
    setAppMode(finalMode);
    if (finalMode === "parent") {
      setPureMode(parentStyle === "pure");
      setKidsHidden(parentStyle === "pure");
      setKidsLocked(false);
      if (parentStyle === "pure") lockPureModePermanently();
    } else {
      setPureMode(false);
      setKidsHidden(false);
      if (pinValid) setKidsPin(pin);
      setKidsLocked(true);
      const valid = kids.filter((k) => k.name.trim());
      const list = valid.length ? valid : [{ ...makeDefaultKid(0), name: "طفلي" }];
      let firstId = "";
      list.forEach((k, i) => {
        const p = addProfile({
          name: k.name.trim() || `البطل ${i + 1}`,
          age: k.age,
          gender: k.gender,
          avatar: k.avatar,
          frame: k.frame,
          color: k.color || KID_COLORS[i % KID_COLORS.length],
          goalMinutes: k.dailyGoal,
          playMinutes: k.playLimit,
          autoOpenGames: k.autoOpenGames,
          lessonTime: k.reminderEnabled ? k.reminderTime : "",
        });
        if (i === 0) firstId = p.id;
      });
      if (firstId) setActiveProfile(firstId);
      const firstReminder = list.find((k) => k.reminderEnabled) || list[0];
      saveReminderSettings({
        dailyLessonEnabled: firstReminder.reminderEnabled,
        dailyLessonTime: firstReminder.reminderTime,
      });
      if (firstReminder.reminderEnabled) void requestNotificationPermission();
    }
    markTermsAccepted();
    markOnboarded();

    captureEvent("onboarding_completed", {
      app_mode: finalMode,
      ui_style: finalMode === "parent" ? parentStyle : "kids",
      kids_count: finalMode === "parent" ? 0 : namedKids,
    });
  };

  const finish = () => {
    finalize();
    onDone();
  };

  const handlePickMode = (m: AppMode) => {
    setMode(m);
  };

  const addKid = () => setKids((k) => [...k, makeDefaultKid(k.length)]);
  const delKid = (i: number) => setKids((k) => (k.length > 1 ? k.filter((_, j) => j !== i) : k));
  const setKid = (i: number, patch: Partial<NewKid>) =>
    setKids((k) => k.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  const applyPrefsToAllKids = (sourceIdx: number) => {
    const src = kids[sourceIdx];
    if (!src) return;
    setKids((prev) =>
      prev.map((k) => ({
        ...k,
        dailyGoal: src.dailyGoal,
        playLimit: src.playLimit,
        autoOpenGames: src.autoOpenGames,
        reminderEnabled: src.reminderEnabled,
        reminderTime: src.reminderTime,
      }))
    );
  };

  const kidsValid = kids.some((k) => k.name.trim());

  const stepTitles: Record<string, { title: string; subtitle: string }> = {
    welcome: { title: "مرحباً بك", subtitle: "إشراقة المصحف المرتل" },
    who: { title: "اختيار المسار", subtitle: "تخصيص التجربة لأسرتك" },
    parent_style: { title: "نمط الواجهة", subtitle: "تخصيص مسار الاستماع" },
    kids: { title: "أبطال القرآن", subtitle: "إعداد ملفات الأطفال والصور والإطارات" },
    prefs: { title: "أوقات البطل", subtitle: "تحديد وقت الورد واللعب لكل طفل" },
    pin: { title: "حماية الوالدين", subtitle: "رمز قفل الأمان" },
    download: { title: "تحميل السور", subtitle: "ضغطة واحدة لكل سورة أو تحميل الكل" }
  };

  const activePrefKid = kids[activePrefIdx] || kids[0];

  return (
    <div
      className="fixed inset-0 z-[100] page-nour text-foreground overflow-y-auto selection:bg-amber-500/25"
      dir="rtl"
    >
      {/* خلفية هادئة ومنظمة */}
      <div aria-hidden className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-36 left-1/2 -translate-x-1/2 w-[34rem] h-[34rem] rounded-full bg-gradient-to-b from-amber-400/15 via-emerald-500/10 to-transparent blur-[110px]" />
        <div className="absolute bottom-0 -left-24 w-80 h-80 rounded-full bg-emerald-500/10 blur-[100px]" />
      </div>

      <div className="relative mx-auto max-w-xl px-4 sm:px-6 py-4 sm:py-6 min-h-full flex flex-col gap-4">
        {/* ===================== المنطقة 1: شريط البسملة ومؤشر الخطوات ===================== */}
        <header className="rounded-2xl bg-card/75 backdrop-blur-md border border-border/60 p-3.5 shadow-sm space-y-2.5 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/25 text-amber-700 dark:text-amber-300 text-[11px] sm:text-xs font-quran font-bold">
              <Sparkles className="w-3.5 h-3.5 text-amber-500" />
              <span>بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ</span>
            </div>
            <span className="text-[11px] font-black text-amber-700 dark:text-amber-300 bg-amber-500/10 px-2.5 py-1 rounded-full border border-amber-500/20">
              {step + 1} من {stepKeys.length}
            </span>
          </div>

          <div className="flex items-center justify-between px-0.5 text-xs">
            <div className="flex items-center gap-2">
              <span className="w-5 h-5 rounded-full bg-amber-500 text-stone-950 font-black text-[11px] flex items-center justify-center shadow-xs">
                {step + 1}
              </span>
              <span className="font-extrabold text-foreground">{stepTitles[cur]?.title}</span>
              <span className="text-muted-foreground text-[11px] hidden sm:inline">• {stepTitles[cur]?.subtitle}</span>
            </div>
          </div>

          <div
            className="grid gap-1.5 items-center"
            style={{ gridTemplateColumns: `repeat(${stepKeys.length}, minmax(0, 1fr))` }}
          >
            {stepKeys.map((k, i) => {
              const isActive = i === step;
              const isPast = i < step;
              return (
                <div
                  key={k}
                  className={`h-2 rounded-full transition-all duration-300 ${
                    isActive
                      ? "bg-amber-500 shadow-[0_0_8px_rgba(245,158,11,0.45)]"
                      : isPast
                      ? "bg-emerald-500"
                      : "bg-border/60"
                  }`}
                />
              );
            })}
          </div>
        </header>

        {/* ===================== المنطقة 2: محتوى الخطوة الحالية ===================== */}
        <main className="flex-1 flex flex-col justify-center">
          {/* الخطوة 0: الترحيب بالشيخ والمصحف */}
          {cur === "welcome" && (
            <div className="text-center space-y-5 animate-fade-up">
              <div className="relative mx-auto w-32 h-32 sm:w-40 sm:h-40 group">
                <div className="relative w-full h-full rounded-full p-1 bg-gradient-to-b from-amber-300 via-amber-500 to-emerald-700 shadow-lg ring-2 ring-white/20">
                  <div className="w-full h-full rounded-full overflow-hidden bg-stone-950 flex items-center justify-center">
                    <img
                      src="/my-photo.png"
                      alt="القارئ الشيخ حاج أيوب أمين"
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                      style={{ objectPosition: "center top" }}
                      loading="eager"
                      onError={(e) => {
                        e.currentTarget.src = "/pwa-512x512.png";
                      }}
                    />
                  </div>
                </div>

                <div className="absolute -bottom-3 left-1/2 -translate-x-1/2 bg-gradient-to-r from-amber-500 to-amber-400 text-stone-950 px-3.5 py-1 rounded-full shadow-md ring-2 ring-white/40 text-xs font-black whitespace-nowrap flex items-center gap-1.5">
                  <Crown className="w-3.5 h-3.5 fill-current" />
                  <span>القارئ الشيخ: حاج أيوب أمين</span>
                </div>
              </div>

              <div className="space-y-2 pt-2">
                <h1 className="text-3xl sm:text-4xl font-extrabold text-gradient-gold leading-tight font-quran">
                  المصحف المرتل الشريف
                </h1>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-card border border-amber-500/25 shadow-xs text-xs font-bold">
                    <span className="text-accent">برواية ورش عن نافع</span>
                    <span className="text-muted-foreground font-normal">• من طريق الأزرق</span>
                  </div>
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs font-bold text-foreground">
                    <Check className="w-3.5 h-3.5 text-emerald-500 stroke-[3]" />
                    <span>بصوت الشيخ حاج أيوب أمين</span>
                  </div>
                </div>
              </div>

              {/* منطقة المزايا المنظمة */}
              <div className="w-full space-y-3 p-4 sm:p-5 rounded-3xl bg-card/90 backdrop-blur-md border border-amber-500/25 shadow-lg">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <p className="text-foreground font-black text-sm sm:text-base flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-amber-500" />
                    <span>تطبيق قرآني متكامل ومجاني للأسرة</span>
                  </p>
                  <span className="text-[10px] bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold px-2.5 py-0.5 rounded-full border border-emerald-500/20">
                    يعمل بدون إنترنت
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="flex items-center gap-2.5 p-3 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-right">
                    <div className="w-9 h-9 rounded-xl bg-amber-500 text-stone-950 flex items-center justify-center shrink-0">
                      <Headphones className="w-4 h-4 stroke-[2.5]" />
                    </div>
                    <div className="min-w-0">
                      <span className="block font-black text-foreground truncate">تلاوات خاشعة</span>
                      <span className="text-[10px] text-muted-foreground truncate block">بصوت الشيخ حاج أيوب</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 p-3 rounded-2xl bg-sky-500/10 border border-sky-500/20 text-right">
                    <div className="w-9 h-9 rounded-xl bg-sky-500 text-white flex items-center justify-center shrink-0">
                      <Gamepad2 className="w-4 h-4 stroke-[2.5]" />
                    </div>
                    <div className="min-w-0">
                      <span className="block font-black text-foreground truncate">ألعاب تفاعلية</span>
                      <span className="text-[10px] text-muted-foreground truncate block">تثبيت الحفظ بالمتعة</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-right">
                    <div className="w-9 h-9 rounded-xl bg-emerald-500 text-white flex items-center justify-center shrink-0">
                      <Trophy className="w-4 h-4 stroke-[2.5]" />
                    </div>
                    <div className="min-w-0">
                      <span className="block font-black text-foreground truncate">جوائز وأوسمة</span>
                      <span className="text-[10px] text-muted-foreground truncate block">نجوم ومكافآت يومية</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 p-3 rounded-2xl bg-purple-500/10 border border-purple-500/20 text-right">
                    <div className="w-9 h-9 rounded-xl bg-purple-500 text-white flex items-center justify-center shrink-0">
                      <BookmarkCheck className="w-4 h-4 stroke-[2.5]" />
                    </div>
                    <div className="min-w-0">
                      <span className="block font-black text-foreground truncate">تتبع الإنجاز</span>
                      <span className="text-[10px] text-muted-foreground truncate block">تكرار الآيات والتحفيظ</span>
                    </div>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => void openExternalUrl("https://www.youtube.com/@aminehadjyoub?sub_confirmation=1")}
                className="w-full flex items-center justify-center gap-2.5 px-5 py-3 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white font-black text-xs sm:text-sm shadow-md active:scale-[0.99] transition-all"
              >
                <Youtube className="w-5 h-5 shrink-0" />
                <span>قناة الشيخ حاج أيوب أمين الرسمية على يوتيوب</span>
              </button>

              {/* بنود الموافقة والاستخدام وحماية الطفل (إلزامية عند الدخول الأول) */}
              <div
                className={`w-full rounded-2xl border p-3.5 sm:p-4 text-right space-y-2.5 transition-colors ${
                  acceptedTerms
                    ? "bg-emerald-500/10 border-emerald-500/40"
                    : "bg-card/90 border-amber-500/40"
                }`}
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="inline-flex items-center gap-1.5 text-xs font-black text-foreground">
                    <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>بنود الموافقة والاستخدام وحماية الخصوصية</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setTermsOpen(true)}
                    className="text-[11px] font-black text-amber-700 dark:text-amber-300 underline underline-offset-4 hover:opacity-80"
                  >
                    عرض الشروط الكاملة
                  </button>
                </div>

                <ul className="space-y-1 text-[11px] font-bold text-muted-foreground leading-relaxed pr-1">
                  <li className="flex items-start gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                    <span>لا نشارك حسابك لأي جهة ثالثة إطلاقاً، وتُحفظ بياناتك فقط في جهازك وسيرفر التطبيق الخاص بحساب المستخدم.</span>
                  </li>
                  <li className="flex items-start gap-1.5">
                    <Shield className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                    <span>عند رفع صور في قسم الأطفال تبقى محلياً على جهازك فقط ولا تُرفع إلى أي سيرفر لحماية الطفل.</span>
                  </li>
                </ul>

                <label className="flex items-center gap-2.5 pt-1 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={acceptedTerms}
                    onChange={(e) => setAcceptedTerms(e.target.checked)}
                    className="w-4 h-4 accent-emerald-600 rounded cursor-pointer shrink-0"
                  />
                  <span className="text-xs font-black text-foreground">
                    قرأت وأوافق على شروط الاستخدام وسياسة الخصوصية
                  </span>
                </label>
              </div>
            </div>
          )}

          {/* الخطوة 1: اختيار المسار */}
          {cur === "who" && (
            <div className="space-y-4 animate-fade-up">
              <div className="text-center space-y-1.5">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-500/30 text-accent text-xs font-bold">
                  <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                  <span>تخصيص الواجهة</span>
                </div>
                <h2 className="text-2xl sm:text-3xl font-black text-gradient-gold font-quran">
                  لِمَن هذا التطبيق المبارك؟
                </h2>
                <p className="text-muted-foreground text-xs sm:text-sm leading-relaxed max-w-sm mx-auto">
                  اختر المسار المناسب لتجهيز تجربة القراءة والتربية فوراً.
                </p>
              </div>

              <div className="space-y-3">
                {/* 1) لي أنا */}
                <div
                  onClick={() => handlePickMode("parent")}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      handlePickMode("parent");
                    }
                  }}
                  aria-pressed={mode === "parent"}
                  className={`cursor-pointer select-none rounded-3xl border-2 p-4 text-right transition-all ${
                    mode === "parent"
                      ? "border-amber-500 bg-amber-500/10 shadow-lg ring-2 ring-amber-400/25"
                      : "border-border/80 bg-card hover:border-amber-500/40"
                  }`}
                >
                  <div className="flex items-center gap-3.5">
                    <div className="relative shrink-0">
                      <div className={`h-14 w-14 rounded-2xl p-[2px] ${mode === "parent" ? "bg-amber-500" : "bg-border"}`}>
                        <img
                          src="/my-photo.png"
                          alt="القارئ الشيخ حاج أيوب أمين"
                          className="h-full w-full rounded-[14px] object-cover"
                          style={{ objectPosition: "center top" }}
                          onError={(e) => {
                            e.currentTarget.src = "/pwa-512x512.png";
                          }}
                        />
                      </div>
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="text-base sm:text-lg font-black text-foreground">لي أنا</h3>
                        <span className="rounded-md border border-amber-500/25 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                          للكبار
                        </span>
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                        تلاوات الشيخ حاج أيوب أمين برواية ورش، مع التحفيظ والتظليل — واجهة هادئة.
                      </p>
                    </div>

                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full transition-all ${
                        mode === "parent" ? "bg-amber-500 text-stone-950" : "border-2 border-border"
                      }`}
                    >
                      {mode === "parent" && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                    </span>
                  </div>

                  <div className="mt-3 pt-2.5 border-t border-border/50 flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded-lg bg-secondary px-2.5 py-1 text-[11px] font-bold text-secondary-foreground">
                      <Headphones className="h-3.5 w-3.5 text-amber-500" /> تلاوة ورش
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-lg bg-secondary px-2.5 py-1 text-[11px] font-bold text-secondary-foreground">
                      <BookmarkCheck className="h-3.5 w-3.5 text-emerald-500" /> تكرار وتحفيظ
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-lg bg-secondary px-2.5 py-1 text-[11px] font-bold text-secondary-foreground">
                      <Volume2 className="h-3.5 w-3.5 text-sky-500" /> تظليل الآيات
                    </span>
                  </div>
                </div>

                {/* 2) لأطفالي */}
                <div
                  onClick={() => handlePickMode("kids")}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      handlePickMode("kids");
                    }
                  }}
                  aria-pressed={mode === "kids"}
                  className={`cursor-pointer select-none rounded-3xl border-2 p-4 text-right transition-all ${
                    mode === "kids"
                      ? "border-orange-500 bg-orange-500/10 shadow-lg ring-2 ring-orange-400/25"
                      : "border-border/80 bg-card hover:border-orange-500/40"
                  }`}
                >
                  <div className="flex items-center gap-3.5">
                    <div
                      className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl text-white shadow-sm ${
                        mode === "kids" ? "bg-gradient-to-br from-orange-500 to-amber-500" : "bg-orange-400/80"
                      }`}
                    >
                      <Baby className="h-7 w-7 stroke-[2.2]" />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="text-base sm:text-lg font-black text-foreground">لأطفالي</h3>
                        <span className="rounded-md border border-orange-500/25 bg-orange-500/15 px-2 py-0.5 text-[10px] font-bold text-orange-700 dark:text-orange-300">
                          ألعاب ونجوم
                        </span>
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                        ألعاب قرآنية تثبّت الحفظ، نجوم ومكافآت، وملفات مخصصة لكل طفل برمز حماية الوالدين.
                      </p>
                    </div>

                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full transition-all ${
                        mode === "kids" ? "bg-orange-500 text-white" : "border-2 border-border"
                      }`}
                    >
                      {mode === "kids" && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                    </span>
                  </div>

                  <div className="mt-3 pt-2.5 border-t border-border/50 flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 rounded-lg bg-orange-500/10 px-2.5 py-1 text-[11px] font-bold text-orange-700 dark:text-orange-300">
                      <Trophy className="h-3.5 w-3.5" /> مكافآت يومية
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-lg bg-secondary px-2.5 py-1 text-[11px] font-bold text-foreground/85">
                      <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" /> شخصيات وإطارات
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-lg bg-secondary px-2.5 py-1 text-[11px] font-bold text-foreground/85">
                      <Shield className="h-3.5 w-3.5 text-emerald-500" /> قفل PIN
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* الخطوة 2 (للكبار): تخصيص الواجهة */}
          {cur === "parent_style" && (
            <div className="space-y-4 animate-fade-up">
              <div className="text-center space-y-1.5">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-500/30 text-accent text-xs font-bold">
                  <Headphones className="w-3.5 h-3.5" />
                  <span>تخصيص تجربة الاستماع</span>
                </div>
                <h2 className="text-2xl sm:text-3xl font-black text-gradient-gold font-quran">
                  كيف تفضّل شكل الواجهة؟
                </h2>
                <p className="text-muted-foreground text-xs sm:text-sm leading-relaxed max-w-sm mx-auto">
                  وضع «التنقل المرن» قابل للتغيير لاحقاً، أمّا «تلاوات فقط» فقرار نهائي.
                </p>
              </div>

              <div className="flex items-start gap-2 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-right text-[11px] font-bold leading-relaxed text-amber-800 dark:text-amber-300">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  تنبيه: اختيار «تلاوات فقط» يُخفي ركن الأطفال والألعاب نهائياً دون رجوع من أي شاشة.
                </span>
              </div>

              <div className="space-y-3">
                <button
                  type="button"
                  onClick={() => {
                    if (pureLocked) { setParentStyle("pure"); return; }
                    setPureConfirmOpen(true);
                  }}
                  className={`w-full text-right p-4 rounded-3xl border-2 transition-all flex flex-col gap-3 ${
                    parentStyle === "pure"
                      ? "border-amber-500 bg-amber-500/10 shadow-lg ring-2 ring-amber-400/25"
                      : "border-border/80 bg-card hover:border-amber-500/40"
                  }`}
                >
                  <div className="flex items-center gap-3.5">
                    <span className="w-12 h-12 rounded-2xl bg-amber-500 text-stone-950 flex items-center justify-center shrink-0">
                      <Headphones className="w-6 h-6" />
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-black text-foreground text-sm sm:text-base">
                          وضع عادي (تلاوات الشيخ فقط)
                        </span>
                        {pureLocked && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-destructive/15 px-1.5 py-0.5 text-[10px] font-black text-destructive">
                            <Lock className="h-3 w-3" /> نهائي
                          </span>
                        )}
                        {parentStyle === "pure" && (
                          <span className="w-6 h-6 rounded-full bg-amber-500 text-stone-950 flex items-center justify-center shrink-0">
                            <Check className="w-3.5 h-3.5 stroke-[3]" />
                          </span>
                        )}
                      </div>
                      <span className="block text-xs text-muted-foreground leading-relaxed mt-1">
                        واجهة صافية للاستماع لتلاوات الشيخ حاج أيوب أمين برواية ورش بدون ركن الأطفال.
                      </span>
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => { if (!pureLocked) setParentStyle("flexible"); }}
                  disabled={pureLocked}
                  className={`w-full text-right p-4 rounded-3xl border-2 transition-all flex flex-col gap-3 ${
                    parentStyle === "flexible"
                      ? "border-sky-500 bg-sky-500/10 shadow-lg ring-2 ring-sky-400/25"
                      : "border-border/80 bg-card hover:border-sky-500/40"
                  }`}
                >
                  <div className="flex items-center gap-3.5">
                    <span className="w-12 h-12 rounded-2xl bg-sky-500 text-white flex items-center justify-center shrink-0">
                      <ArrowLeftRight className="w-6 h-6" />
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-black text-foreground text-sm sm:text-base">
                          وضع التنقل المرن
                        </span>
                        {parentStyle === "flexible" && (
                          <span className="w-6 h-6 rounded-full bg-sky-500 text-white flex items-center justify-center shrink-0">
                            <Check className="w-3.5 h-3.5 stroke-[3]" />
                          </span>
                        )}
                      </div>
                      <span className="block text-xs text-muted-foreground leading-relaxed mt-1">
                        تصفح التلاوات بحرية مع إبقاء زر ركن الأطفال متاحاً عند الحاجة.
                      </span>
                      {pureLocked && (
                        <span className="mt-1 flex items-center gap-1 text-[10px] font-bold text-destructive">
                          <Lock className="h-3 w-3" /> مقفل بعد تأكيد وضع «تلاوات فقط»
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              </div>
            </div>
          )}

          {/* الخطوة 2 (للأطفال): ملفات أبطال القرآن — مع عرض جميع الصور المفتوحة والإطارات المفتوحة */}
          {cur === "kids" && (
            <div className="space-y-3.5 animate-fade-up">
              <div className="text-center space-y-1">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-orange-500/15 border border-orange-500/30 text-orange-600 dark:text-orange-400 text-xs font-bold">
                  <Baby className="w-3.5 h-3.5" />
                  <span>تجهيز أبطال القرآن</span>
                </div>
                <h2 className="text-2xl sm:text-3xl font-black text-gradient-gold font-quran">
                  ملفّات أبطال القرآن
                </h2>
                <p className="text-muted-foreground text-xs leading-relaxed max-w-sm mx-auto">
                  أضف كل طفل واختر صورته وإطاره المفتوح من الخيارات المتاحة مجاناً.
                </p>
              </div>

              <div className="space-y-4 max-h-[58vh] overflow-y-auto px-1 pb-1 custom-scrollbar">
                {kids.map((k, i) => {
                  const avatarChoices = k.gender === "girl" ? UNLOCKED_GIRL_AVATARS : UNLOCKED_BOY_AVATARS;
                  return (
                    <div
                      key={i}
                      className="p-4 sm:p-5 rounded-3xl bg-card border-2 border-amber-500/25 shadow-md space-y-4"
                    >
                      {/* منطقة 1: المعاينة والاسم */}
                      <div className="flex items-center gap-3.5">
                        <div className={`w-16 h-16 rounded-2xl bg-gradient-to-br ${k.color} flex items-center justify-center shadow-md shrink-0 p-1`}>
                          <Avatar name={k.avatar} frame={k.frame} className="w-full h-full" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <span className="text-[11px] font-extrabold text-accent flex items-center gap-1">
                            <Award className="w-3.5 h-3.5 text-amber-500" /> البطل {i + 1}
                          </span>
                          <input
                            value={k.name}
                            onChange={(e) => setKid(i, { name: e.target.value })}
                            placeholder={`اكتب اسم البطل ${i + 1}...`}
                            className="w-full mt-1 rounded-xl bg-background border border-border px-3 py-2 text-foreground font-bold placeholder-muted-foreground focus:border-accent outline-none transition-colors text-sm"
                          />
                        </div>
                        {kids.length > 1 && (
                          <button
                            type="button"
                            onClick={() => delKid(i)}
                            className="w-9 h-9 rounded-xl bg-destructive/10 hover:bg-destructive/20 text-destructive flex items-center justify-center active:scale-95 shrink-0 transition-colors"
                            title="حذف هذا الطفل"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>

                      {/* منطقة 2: العمر والجنس */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2.5 border-t border-border/50">
                        <div className="flex items-center justify-between gap-2 bg-secondary/40 rounded-2xl px-3 py-2 border border-border/50">
                          <span className="text-xs font-bold text-muted-foreground">العمر</span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setKid(i, { age: Math.max(3, k.age - 1) })}
                              className="w-7 h-7 rounded-lg bg-card border border-border text-foreground flex items-center justify-center font-black active:scale-95"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="w-8 text-center font-black text-base text-accent">{k.age}</span>
                            <button
                              type="button"
                              onClick={() => setKid(i, { age: Math.min(15, k.age + 1) })}
                              className="w-7 h-7 rounded-lg bg-card border border-border text-foreground flex items-center justify-center font-black active:scale-95"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => setKid(i, { gender: "boy", avatar: UNLOCKED_BOY_AVATARS[0].value })}
                            className={`flex-1 py-2 rounded-xl text-xs font-black transition-all border flex items-center justify-center ${
                              k.gender === "boy"
                                ? "bg-accent/20 border-accent text-accent shadow-xs"
                                : "bg-background text-muted-foreground hover:bg-secondary border-border"
                            }`}
                          >
                            ولد
                          </button>
                          <button
                            type="button"
                            onClick={() => setKid(i, { gender: "girl", avatar: UNLOCKED_GIRL_AVATARS[0].value })}
                            className={`flex-1 py-2 rounded-xl text-xs font-black transition-all border flex items-center justify-center ${
                              k.gender === "girl"
                                ? "bg-pink-500/20 border-pink-500 text-pink-600 dark:text-pink-400 shadow-xs"
                                : "bg-background text-muted-foreground hover:bg-secondary border-border"
                            }`}
                          >
                            بنت
                          </button>
                        </div>
                      </div>

                      {/* منطقة 3: الصور المفتوحة المختارة مجاناً */}
                      <div className="p-3 rounded-2xl bg-secondary/35 border border-border/60 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-black text-foreground flex items-center gap-1.5">
                            <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                            <span>الصور المفتوحة المتاحة:</span>
                          </span>
                          <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                            {avatarChoices.length} صور مفتوحة
                          </span>
                        </div>
                        <div className="grid grid-cols-4 gap-2">
                          {avatarChoices.map((av) => {
                            const selected = k.avatar === av.value;
                            return (
                              <button
                                key={av.value}
                                type="button"
                                onClick={() => setKid(i, { avatar: av.value })}
                                className={`relative flex flex-col items-center gap-1 p-2 rounded-2xl border-2 transition-all active:scale-95 cursor-pointer ${
                                  selected
                                    ? "bg-amber-500/15 border-amber-500 shadow-sm ring-1 ring-amber-400/50"
                                    : "bg-card border-border/70 hover:border-amber-400/50"
                                }`}
                              >
                                <div className="w-11 h-11 rounded-full overflow-hidden">
                                  <Avatar name={av.value} className="w-full h-full" />
                                </div>
                                <span className="text-[10px] font-bold text-foreground truncate w-full text-center">
                                  {av.label}
                                </span>
                                {selected && (
                                  <span className="absolute -top-1.5 -left-1.5 w-5 h-5 rounded-full bg-amber-500 text-stone-950 flex items-center justify-center shadow-xs">
                                    <Check className="w-3 h-3 stroke-[3]" />
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* منطقة 4: الإطارات المفتوحة (إطاراتي) */}
                      <div className="p-3 rounded-2xl bg-secondary/35 border border-border/60 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-black text-foreground flex items-center gap-1.5">
                            <Frame className="w-3.5 h-3.5 text-sky-500" />
                            <span>إطاراتي المفتوحة:</span>
                          </span>
                          <span className="text-[10px] font-bold text-sky-600 dark:text-sky-300 bg-sky-500/10 px-2 py-0.5 rounded-full border border-sky-500/20">
                            {UNLOCKED_FRAMES.filter((f) => f.value !== "frame-none").length} إطارات مجانية
                          </span>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          {UNLOCKED_FRAMES.map((fr) => {
                            const selected = k.frame === fr.value;
                            return (
                              <button
                                key={fr.value}
                                type="button"
                                onClick={() => setKid(i, { frame: fr.value })}
                                className={`relative flex flex-col items-center gap-1.5 p-2 rounded-2xl border-2 transition-all active:scale-95 cursor-pointer ${
                                  selected
                                    ? "bg-sky-500/15 border-sky-500 shadow-sm ring-1 ring-sky-400/50"
                                    : "bg-card border-border/70 hover:border-sky-400/50"
                                }`}
                              >
                                <div className="w-12 h-12 flex items-center justify-center">
                                  <Avatar name={k.avatar} frame={fr.value} className="w-11 h-11" />
                                </div>
                                <span className="text-[10px] font-bold text-foreground line-clamp-1 text-center w-full">
                                  {fr.label}
                                </span>
                                {selected && (
                                  <span className="absolute -top-1.5 -left-1.5 w-5 h-5 rounded-full bg-sky-500 text-white flex items-center justify-center shadow-xs">
                                    <Check className="w-3 h-3 stroke-[3]" />
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* منطقة 5: اختيار اللون المفضل */}
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="text-[11px] text-muted-foreground font-bold">اختر اللون المفضل:</span>
                        <div className="flex flex-wrap gap-2">
                          {KID_COLORS.map((c) => (
                            <button
                              key={c}
                              type="button"
                              onClick={() => setKid(i, { color: c })}
                              className={`w-7 h-7 rounded-lg bg-gradient-to-br ${c} transition-all cursor-pointer ${
                                k.color === c ? "ring-2 ring-foreground scale-110 shadow-sm" : "opacity-80 hover:opacity-100"
                              }`}
                            />
                          ))}
                        </div>
                      </div>
                    </div>
                  );
                })}

                <button
                  type="button"
                  onClick={addKid}
                  className="w-full flex items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-amber-500/40 bg-amber-500/5 py-3.5 font-black text-accent hover:bg-amber-500/10 transition-colors active:scale-[0.99]"
                >
                  <Plus className="w-5 h-5" />
                  <span>إضافة بطل آخر</span>
                </button>
              </div>
            </div>
          )}

          {/* الخطوة 3 (للأطفال): تعيين الوقت لكل طفل بوضوح */}
          {cur === "prefs" && activePrefKid && (
            <div className="space-y-3.5 animate-fade-up">
              <div className="text-center space-y-1">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-violet-500/15 border border-violet-500/30 text-violet-600 dark:text-violet-300 text-xs font-bold">
                  <Clock className="w-3.5 h-3.5" />
                  <span>أوقات البطل والتذكير</span>
                </div>
                <h2 className="text-2xl sm:text-3xl font-black text-gradient-gold font-quran">
                  تعيين أوقات كل بطل
                </h2>
                <p className="text-muted-foreground text-xs leading-relaxed max-w-sm mx-auto">
                  {kids.length > 1
                    ? "اختر الطفل من القائمة أدناه لتحديد وقت الورد واللعب الخاص به بدقة."
                    : "حدد وقت الورد اليومي واللعب لطفلك — ويمكنك تعديله لاحقاً من لوحة وليّ الأمر."}
                </p>
              </div>

              {/* منطقة اختيار الطفل المعني بتعيين الوقت */}
              <div className="p-3 rounded-2xl bg-card border-2 border-amber-500/30 shadow-sm space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs font-black text-foreground flex items-center gap-1.5">
                    <Baby className="w-4 h-4 text-amber-500" />
                    <span>
                      {kids.length > 1 ? "اختر البطل لتعيين وقته:" : "الإعدادات التالية تخص:"}
                    </span>
                  </span>
                  {kids.length > 1 && (
                    <button
                      type="button"
                      onClick={() => applyPrefsToAllKids(activePrefIdx)}
                      className="inline-flex items-center gap-1 text-[11px] font-black px-2.5 py-1 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/25 active:scale-95 transition-all cursor-pointer"
                    >
                      <CopyCheck className="w-3.5 h-3.5" />
                      <span>تطبيق نفس الوقت على الجميع</span>
                    </button>
                  )}
                </div>

                <div className="flex items-stretch gap-2 overflow-x-auto pb-1 custom-scrollbar">
                  {kids.map((k, idx) => {
                    const isSelected = idx === activePrefIdx;
                    const displayName = k.name.trim() || `البطل ${idx + 1}`;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setActivePrefIdx(idx)}
                        className={`flex items-center gap-2 px-3 py-2 rounded-2xl border-2 transition-all shrink-0 text-right cursor-pointer ${
                          isSelected
                            ? "border-amber-500 bg-amber-500/15 shadow-sm ring-1 ring-amber-400/50"
                            : "border-border bg-secondary/40 hover:border-amber-400/50"
                        }`}
                      >
                        <div className={`w-9 h-9 rounded-full bg-gradient-to-br ${k.color} p-0.5 shrink-0`}>
                          <Avatar name={k.avatar} frame={k.frame} className="w-full h-full" />
                        </div>
                        <div className="min-w-0">
                          <span className="block text-xs font-black text-foreground truncate max-w-[110px]">
                            {idx + 1}. {displayName}
                          </span>
                          <span className="block text-[10px] font-bold text-muted-foreground">
                            ورد {k.dailyGoal}د • لعب {k.playLimit === 0 ? "مفتوح" : `${k.playLimit}د`}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="px-3 py-1.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs font-black text-amber-800 dark:text-amber-200 flex items-center gap-2">
                  <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  <span>
                    تعديل أوقات:{" "}
                    <b className="underline underline-offset-4">
                      البطل {activePrefIdx + 1} ({activePrefKid.name.trim() || `بدون اسم`})
                    </b>
                  </span>
                </div>
              </div>

              <div className="space-y-3 max-h-[44vh] overflow-y-auto px-1 pb-1 custom-scrollbar">
                {/* ١. فتح الألعاب تلقائياً */}
                <button
                  type="button"
                  onClick={() => setKid(activePrefIdx, { autoOpenGames: !activePrefKid.autoOpenGames })}
                  className={`w-full text-right p-3.5 rounded-2xl border-2 transition-all active:scale-[0.99] flex items-center gap-3 ${
                    activePrefKid.autoOpenGames
                      ? "border-emerald-500 bg-emerald-500/10 shadow-sm"
                      : "border-border/80 bg-card"
                  }`}
                >
                  <span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${activePrefKid.autoOpenGames ? "bg-emerald-500 text-white" : "bg-secondary text-muted-foreground"}`}>
                    <Gamepad2 className="w-5 h-5" />
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block font-black text-sm text-foreground">فتح الألعاب تلقائياً</span>
                    <span className="block text-[11px] text-muted-foreground font-semibold">
                      بعد إتمام الورد ينتقل {activePrefKid.name.trim() || "البطل"} للألعاب مباشرة
                    </span>
                  </span>
                  {activePrefKid.autoOpenGames ? <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" /> : <XCircle className="w-5 h-5 text-muted-foreground shrink-0" />}
                </button>

                {/* ٢. هدف الورد اليومي */}
                <div className="p-3.5 rounded-2xl border-2 border-sky-500/35 bg-sky-500/5 space-y-2">
                  <div className="flex items-center gap-2">
                    <span className="w-8 h-8 rounded-xl bg-sky-500 text-white flex items-center justify-center shrink-0">
                      <Target className="w-4 h-4" />
                    </span>
                    <div>
                      <p className="font-black text-sm text-foreground">هدف الورد القرآني اليومي</p>
                      <p className="text-[11px] text-muted-foreground font-semibold">دقائق الاستماع المطلوبة قبل فتح الألعاب</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {[5, 10, 15, 20, 30].map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setKid(activePrefIdx, { dailyGoal: m })}
                        className={`px-3 py-1.5 rounded-full text-xs font-black border transition-all active:scale-95 ${
                          activePrefKid.dailyGoal === m
                            ? "bg-sky-500 text-white border-sky-600 shadow-xs"
                            : "bg-card text-muted-foreground border-border hover:border-sky-400"
                        }`}
                      >
                        {m} دقيقة
                      </button>
                    ))}
                  </div>
                </div>

                {/* ٣. سقف وقت اللعب */}
                <div className="p-3.5 rounded-2xl border-2 border-amber-500/35 bg-amber-500/5 space-y-2">
                  <div className="flex items-center gap-2">
                    <span className="w-8 h-8 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
                      <Clock className="w-4 h-4" />
                    </span>
                    <div>
                      <p className="font-black text-sm text-foreground">سقف وقت اللعب اليومي</p>
                      <p className="text-[11px] text-muted-foreground font-semibold">حدّ أقصى للعب بعد إتمام الورد</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {[0, 15, 30, 45, 60].map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setKid(activePrefIdx, { playLimit: m })}
                        className={`px-3 py-1.5 rounded-full text-xs font-black border transition-all active:scale-95 ${
                          activePrefKid.playLimit === m
                            ? "bg-amber-500 text-white border-amber-600 shadow-xs"
                            : "bg-card text-muted-foreground border-border hover:border-amber-400"
                        }`}
                      >
                        {m === 0 ? "بلا حد" : `${m} دقيقة`}
                      </button>
                    ))}
                  </div>
                </div>

                {/* ٤. التذكير اليومي بالورد */}
                <div className={`p-3.5 rounded-2xl border-2 transition-all ${activePrefKid.reminderEnabled ? "border-violet-500/40 bg-violet-500/5" : "border-border/80 bg-card"}`}>
                  <div className="flex items-center gap-2">
                    <span className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${activePrefKid.reminderEnabled ? "bg-violet-500 text-white" : "bg-secondary text-muted-foreground"}`}>
                      <Bell className="w-4 h-4" />
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="font-black text-sm text-foreground">تذكير يومي بالورد</p>
                      <p className="text-[11px] text-muted-foreground font-semibold">إشعار لطيف في وقت تحدّده</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setKid(activePrefIdx, { reminderEnabled: !activePrefKid.reminderEnabled })}
                      className={`px-3 py-1.5 rounded-full text-xs font-black transition-all active:scale-95 ${activePrefKid.reminderEnabled ? "bg-violet-500 text-white shadow-xs" : "bg-secondary text-muted-foreground"}`}
                    >
                      {activePrefKid.reminderEnabled ? "مفعّل" : "معطّل"}
                    </button>
                  </div>
                  {activePrefKid.reminderEnabled && (
                    <div className="mt-2.5 flex items-center gap-2">
                      <Timer className="w-4 h-4 text-violet-500 shrink-0" />
                      <input
                        type="time"
                        value={activePrefKid.reminderTime}
                        onChange={(e) => setKid(activePrefIdx, { reminderTime: e.target.value })}
                        className="flex-1 rounded-xl bg-background border border-border px-3 py-1.5 text-xs font-bold text-foreground outline-none focus:border-violet-400"
                        aria-label="وقت تذكير الورد"
                      />
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* الخطوة الأخيرة: تحميل السور بضغطة واحدة */}
          {cur === "download" && <OnboardingDownloadStep />}

          {/* الخطوة 4 (للأطفال): رمز قفل الأمان */}
          {cur === "pin" && (
            <div className="space-y-4 text-center animate-fade-up">
              <div className="mx-auto w-16 h-16 rounded-2xl bg-card border-2 border-emerald-500/40 text-emerald-500 flex items-center justify-center shadow-md">
                <ShieldCheck className="w-9 h-9" />
              </div>

              <div className="space-y-1">
                <h2 className="text-2xl sm:text-3xl font-black text-gradient-gold font-quran">
                  رمز قفل وليّ الأمر
                </h2>
                <p className="text-muted-foreground text-xs leading-relaxed max-w-sm mx-auto">
                  رمز من ٤ أرقام يحمي إعدادات الوالدين والخروج من ركن الأطفال.
                </p>
              </div>

              <div className="p-5 rounded-3xl bg-card border border-amber-500/30 max-w-xs mx-auto space-y-3 shadow-sm">
                <div className="flex items-center justify-center gap-2 mb-1">
                  <Lock className="w-4 h-4 text-amber-500" />
                  <span className="text-xs font-bold text-foreground">الحماية العائلية (٤ أرقام)</span>
                </div>

                <div className="space-y-2.5">
                  <input
                    value={pin}
                    onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                    inputMode="numeric"
                    type="password"
                    placeholder="••••"
                    className="w-full text-center tracking-[0.6em] text-2xl font-black rounded-2xl bg-background border border-border px-3 py-3 text-foreground focus:border-accent outline-none transition-colors shadow-inner"
                  />
                  <input
                    value={pin2}
                    onChange={(e) => setPin2(e.target.value.replace(/\D/g, "").slice(0, 4))}
                    inputMode="numeric"
                    type="password"
                    placeholder="تأكيد الرمز"
                    className="w-full text-center tracking-[0.6em] text-2xl font-black rounded-2xl bg-background border border-border px-3 py-3 text-foreground focus:border-accent outline-none transition-colors shadow-inner"
                  />
                </div>

                {pin && pin2 && pin !== pin2 && (
                  <p className="text-xs text-destructive font-bold pt-1">الرمزان غير متطابقين</p>
                )}
                {pinValid && (
                  <p className="text-xs text-emerald-500 font-bold flex items-center justify-center gap-1 pt-1">
                    <KeyRound className="w-4 h-4" /> تم تأكيد الرمز بنجاح
                  </p>
                )}
              </div>
            </div>
          )}
        </main>

        {/* ===================== المنطقة 3: أزرار التنقّل السفلية ===================== */}
        <footer className="flex items-center gap-3 pt-3 border-t border-border/50 shrink-0">
          {step > 0 && (
            <button
              type="button"
              onClick={() => setStep((s) => s - 1)}
              className="px-5 py-3.5 rounded-2xl bg-secondary hover:bg-secondary/80 text-secondary-foreground font-bold transition-all active:scale-95 shadow-sm text-sm flex items-center gap-1.5"
            >
              <ChevronRight className="w-4 h-4" />
              <span>السابق</span>
            </button>
          )}

          {step < lastIdx ? (
            <button
              type="button"
              onClick={() => setStep((s) => s + 1)}
              disabled={(cur === "welcome" && !acceptedTerms) || (cur === "kids" && !kidsValid) || (cur === "pin" && !pinOk)}
              className="welcome-start-button btn-gold flex-1 px-5 py-3.5 rounded-2xl font-black text-sm sm:text-base flex items-center justify-center gap-2 shadow-lg disabled:opacity-40 transition-all active:scale-[0.98]"
            >
              {cur === "who" ? (
                <>
                  <span>المتابعة كـ "{mode === "parent" ? "لي أنا" : "لأطفالي"}"</span>
                  <ChevronLeft className="w-4 h-4" />
                </>
              ) : (
                <>
                  <span>التالي</span>
                  <ChevronLeft className="w-4 h-4" />
                </>
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={finish}
              disabled={(cur === "welcome" && !acceptedTerms) || (cur === "pin" && !pinOk)}
              className="welcome-start-button btn-gold flex-1 px-5 py-3.5 rounded-2xl font-black text-sm sm:text-base flex items-center justify-center gap-2 shadow-lg disabled:opacity-40 transition-all active:scale-[0.98]"
            >
              <Check className="w-5 h-5 stroke-[3]" />
              <span>
                {cur === "download"
                  ? "ابدأ استخدام التطبيق"
                  : cur === "parent_style"
                  ? "ابدأ التلاوة المباركة"
                  : cur === "pin"
                  ? "ابدأ رحلة الأبطال"
                  : "ابدأ الاستخدام"}
              </span>
            </button>
          )}
        </footer>
      </div>

      {/* تحذير القرار النهائي: وضع التلاوات فقط */}
      {pureConfirmOpen && (
        <div
          className="fixed inset-0 z-[130] flex items-center justify-center bg-stone-950/70 backdrop-blur-sm px-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pure-lock-title"
        >
          <div className="w-full max-w-sm rounded-3xl border-2 border-amber-500/40 bg-card p-5 text-right shadow-2xl animate-fade-up">
            <div className="mb-3 flex items-center gap-2.5">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
                <AlertTriangle className="h-6 w-6" />
              </span>
              <div className="min-w-0">
                <h3 id="pure-lock-title" className="text-base font-black text-foreground">
                  تحذير: قرار لا رجوع فيه
                </h3>
                <p className="text-[11px] font-bold text-muted-foreground">وضع «تلاوات فقط»</p>
              </div>
            </div>

            <p className="text-xs leading-relaxed text-muted-foreground">
              باختيارك هذا الوضع يُخفى ركن الأطفال والألعاب من التطبيق بالكامل، ولن تتمكّن من الرجوع عنه
              أبداً بعد التأكيد — لا من الإعدادات ولا من أي شاشة أخرى.
            </p>

            <div className="mt-4 flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setParentStyle("pure");
                  setPureLocked(true);
                  setPureConfirmOpen(false);
                }}
                className="flex-1 rounded-2xl bg-destructive px-3 py-3 text-xs font-black text-destructive-foreground shadow-sm transition-all active:scale-[0.98]"
              >
                نعم، أؤكّد نهائياً
              </button>
              <button
                type="button"
                onClick={() => setPureConfirmOpen(false)}
                className="flex-1 rounded-2xl border border-border bg-secondary px-3 py-3 text-xs font-black text-secondary-foreground transition-all active:scale-[0.98]"
              >
                تراجع
              </button>
            </div>
          </div>
        </div>
      )}
      <TermsPrivacyModal
        isOpen={termsOpen}
        onClose={() => setTermsOpen(false)}
        showAcceptButton
        onAccept={() => setAcceptedTerms(true)}
      />
    </div>
  );
}
