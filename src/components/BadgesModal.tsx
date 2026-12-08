import { useState, useEffect, type CSSProperties } from "react";
import {
  X,
  Trophy,
  Flame,
  Award,
  Crown,
  ShieldCheck,
  Star,
  BookOpen,
  Sparkles,
  Gamepad2,
  Zap,
  Headphones,
  CheckCircle2,
  Lock,
  Download,
  CalendarCheck,
  Library,
  Share2,
  Check,
} from "lucide-react";
import {
  getBadgesList,
  calculateStreak,
  checkAndUnlockBadges,
  countCompleteSurahs,
  Badge,
} from "@/data/kidsBadges";
import { getProfile, getCoins, getActiveId } from "@/data/kidsProfile";
import { summarizeWeek } from "@/data/activityLog";
import { getAvatarSrc } from "@/components/Avatar";
import { toast } from "@/hooks/use-toast";
import ModalLayer from "@/components/ui/ModalLayer";

interface Props {
  onClose: () => void;
}

const ICON_COMPONENTS: Record<string, React.ComponentType<{ className?: string }>> = {
  Flame,
  Trophy,
  ShieldCheck,
  Award,
  Crown,
  BookOpen,
  Sparkles,
  Gamepad2,
  Star,
  Zap,
  Headphones,
  CalendarCheck,
  Library,
};

/** يحذف «ال» التعريف من اسم اليوم لعرضه مختصراً (السبت ← سبت). */
const shortDayName = (name: string): string => (name || "").replace(/^ال/, "");

function formatDaysCount(count: number): string {
  if (count <= 0) return "0 يوم";
  if (count === 1) return "يوم واحد";
  if (count === 2) return "يومان";
  if (count >= 3 && count <= 10) return `${count} أيام`;
  return `${count} يوماً`;
}

export default function BadgesModal({ onClose }: Props) {
  const [badges, setBadges] = useState<Badge[]>([]);
  const [filter, setFilter] = useState<"all" | "unlocked" | "streak">("all");
  const [streakInfo, setStreakInfo] = useState({
    currentStreak: 0,
    longestStreak: 0,
    thisWeekDays: [false, false, false, false, false, false, false],
    dayNamesArr: ["", "", "", "", "", "", ""],
    monthActiveCount: 0,
  });
  const [isDownloading, setIsDownloading] = useState(false);
  const [isWeeklyBusy, setIsWeeklyBusy] = useState(false);

  const profile = getProfile();

  // الأسبوع المثالي: ٧ أيام نشطة من أصل ٧
  const weekActiveCount = streakInfo.thisWeekDays.filter(Boolean).length;
  const isPerfectWeek = streakInfo.thisWeekDays.length === 7 && weekActiveCount === 7;

  /** يجهّز بيانات بطاقة تهنئة الأسبوع من السجل الفعلي */
  const buildWeeklyData = () => {
    const week = summarizeWeek(new Date(), getActiveId() || "default");
    return {
      studentName: profile.name,
      avatarName:
        getAvatarSrc(profile.avatar || "img-boy-1")
          .split("/")
          .pop()
          ?.replace(/\.jpg$/i, "") || "img-boy-1",
      days: streakInfo.thisWeekDays.map((active, idx) => ({
        label: streakInfo.dayNamesArr[idx] || "",
        active,
        minutes: week.days[idx]?.minutes || 0,
      })),
      activeDays: weekActiveCount,
      minutes: week.totals.minutes,
      ayahs: week.totals.ayahs,
      coins: getCoins() || 0,
      memorizedSurahs: countCompleteSurahs(),
      frameName: profile.frame,
    };
  };

  const handleShareAchievementCard = async () => {
    if (isWeeklyBusy) return;
    setIsWeeklyBusy(true);
    try {
      const { shareWeeklyCertificate } = await import("@/utils/certificateGenerator");
      const result = await shareWeeklyCertificate(buildWeeklyData());
      toast(
        result === "shared"
          ? { title: "تمت مشاركة بطاقة الإنجاز", description: "بارك الله في همته القرآنية" }
          : { title: "تم حفظ البطاقة للمشاركة", description: "أرسلها لأهلك وأصدقائك من مجلد التنزيلات" },
      );
    } catch {
      toast({ title: "تعذر مشاركة البطاقة حالياً", variant: "destructive" });
    } finally {
      setIsWeeklyBusy(false);
    }
  };

  const refresh = () => {
    checkAndUnlockBadges();
    setBadges(getBadgesList());
    setStreakInfo(calculateStreak());
  };

  const handleDownloadAchievementCertificate = async () => {
    if (isDownloading) return;
    setIsDownloading(true);
    try {
      const { downloadLegendaryCertificate } = await import("../utils/certificateGenerator");

      let totalAyahs = 0;
      let surahsCompleted = 0;
      const statsHistory = (profile as unknown as { stats?: { history?: Record<string, { ayahs?: string[] }> } }).stats?.history;
      if (statsHistory) {
        const uniqueAyahs = new Set<string>();
        const surahCounts: Record<number, number> = {};
        Object.values(statsHistory).forEach((day) => {
          day.ayahs?.forEach((a) => {
            uniqueAyahs.add(a);
            const surahNum = parseInt(a.split(":")[0], 10);
            surahCounts[surahNum] = (surahCounts[surahNum] || 0) + 1;
          });
        });
        totalAyahs = uniqueAyahs.size;
        surahsCompleted = Object.values(surahCounts).filter((count) => count >= 3).length;
      }

      await downloadLegendaryCertificate({
        studentName: profile.name,
        avatarName: profile.avatar,
        totalAyahs,
        surahsCompleted,
        coins: profile.coins || 0,
        streakDays: Math.max(streakInfo.currentStreak, 1),
        frameName: profile.frame,
      });
      toast({
        title: "تم تحميل الشهادة بنجاح!",
        description: "تجدها في مجلد التنزيلات بجهازك",
      });
    } catch {
      toast({
        title: "تعذر إنشاء الشهادة حالياً",
        description: "يرجى المحاولة مرة أخرى لاحقاً",
        variant: "destructive",
      });
    } finally {
      setIsDownloading(false);
    }
  };

  useEffect(() => {
    refresh();
    const handleUnlock = () => refresh();
    window.addEventListener("mushaf:badge_unlocked", handleUnlock);
    window.addEventListener("mushaf:coins", handleUnlock);
    return () => {
      window.removeEventListener("mushaf:badge_unlocked", handleUnlock);
      window.removeEventListener("mushaf:coins", handleUnlock);
    };
  }, []);

  const unlockedCount = badges.filter((b) => b.unlocked).length;

  const filteredBadges = badges.filter((b) => {
    if (filter === "unlocked") return b.unlocked;
    if (filter === "streak") return b.category === "streak";
    return true;
  });

  return (
    <ModalLayer>
    <div
      className="fixed inset-0 z-[250] flex items-start justify-center overflow-y-auto overscroll-contain bg-black/75 backdrop-blur-md p-4 sm:items-center animate-in fade-in duration-200"
      dir="rtl"
    >
      <div className="relative my-auto w-full max-w-lg rounded-3xl bg-card border border-border shadow-2xl p-5 pb-safe space-y-4 max-h-[calc(100dvh-2rem)] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
        {/* زر الإغلاق */}
        <button
          onClick={onClose}
          className="absolute top-4 left-4 p-2 rounded-full text-muted-foreground hover:bg-muted transition-colors z-20"
          aria-label="إغلاق"
        >
          <X className="w-5 h-5" />
        </button>

        {/* رأس النافذة */}
        <div className="flex items-center gap-3 pr-1">
          <div className="w-12 h-12 rounded-2xl bg-amber-500/15 text-amber-500 flex items-center justify-center ring-2 ring-amber-500/25 shadow-inner">
            <Trophy className="w-7 h-7" />
          </div>
          <div>
            <h3 className="font-extrabold text-xl text-foreground flex items-center gap-2">
              لوحة الأوسمة والإنجازات
            </h3>
            <p className="text-xs text-muted-foreground">
              {profile.name ? (
                <>
                  أوسمة البطل{" "}
                  <span className="magical-kid-name font-black">{profile.name}</span>
                </>
              ) : (
                "أوسمتك القرآنية والتحديات"
              )}{" "}
              ({unlockedCount} / {badges.length})
            </p>
          </div>
        </div>

        {/* بركان الحماس (Volcano Streak) — تصميم بركاني متوهج بصهارة وحمم متصاعدة */}
        <div className="streak-glow relative shrink-0 mt-2 space-y-3 overflow-hidden rounded-[2rem] border border-orange-300/70 bg-gradient-to-b from-orange-500 via-orange-600 to-amber-600 p-4 sm:p-5">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 opacity-20"
            style={{ backgroundImage: "radial-gradient(circle, rgba(255,255,255,0.9) 1.4px, transparent 1.5px)", backgroundSize: "24px 24px" }}
          />
          <div aria-hidden className="pointer-events-none absolute -left-10 -top-16 h-40 w-40 rounded-full bg-yellow-300/30 blur-3xl" />
          <div aria-hidden className="pointer-events-none absolute -bottom-16 -right-8 h-44 w-44 rounded-full bg-red-500/25 blur-3xl" />
          {/* شرارات صاعدة — أشكال جديدة خفيفة (CSS فقط) */}
          {[0, 1, 2, 3, 4, 5, 6].map((i) => (
            <span
              key={i}
              aria-hidden
              className="streak-ember"
              style={{
                left: `${10 + i * 12}%`,
                "--delay": `${i * 0.42}s`,
                "--dur": `${3 + (i % 3) * 0.8}s`,
                "--ex": `${i % 2 === 0 ? -13 : 15}px`,
              } as CSSProperties}
            />
          ))}

          <div className="relative z-10 flex flex-col items-center">
            <div className="relative flex h-40 w-full items-end justify-center">
              <span className="pointer-events-none absolute top-0 select-none text-[7.5rem] font-black leading-none tabular-nums text-amber-100/40 sm:text-[9rem]">
                {streakInfo.currentStreak}
              </span>
              <div className="streak-mascot relative z-10 -mb-1">
                {/* هالة منقّطة بطيئة حول التميمة */}
                <span
                  aria-hidden
                  className="streak-halo pointer-events-none absolute left-1/2 top-6 h-24 w-24 -translate-x-1/2 rounded-full border-2 border-dashed border-white/35 sm:h-28 sm:w-28"
                />
                <svg viewBox="0 0 120 150" className="h-32 w-24 drop-shadow-[0_10px_18px_rgba(120,53,15,0.45)] sm:h-36 sm:w-28" aria-hidden>
                  <defs>
                    <linearGradient id="streakFlame" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#FEF08A" />
                      <stop offset="45%" stopColor="#FB923C" />
                      <stop offset="100%" stopColor="#EA580C" />
                    </linearGradient>
                    <linearGradient id="streakBody" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0%" stopColor="#FDE68A" />
                      <stop offset="100%" stopColor="#F59E0B" />
                    </linearGradient>
                  </defs>
                  <ellipse cx="45" cy="134" rx="12" ry="6" fill="#92400E" opacity="0.5" />
                  <ellipse cx="75" cy="134" rx="12" ry="6" fill="#92400E" opacity="0.5" />
                  <rect x="31" y="70" width="58" height="62" rx="22" fill="url(#streakBody)" stroke="#B45309" strokeWidth="2" />
                  <circle cx="27" cy="102" r="10" fill="#FDE68A" stroke="#B45309" strokeWidth="2" />
                  <circle cx="93" cy="102" r="10" fill="#FDE68A" stroke="#B45309" strokeWidth="2" />
                  <circle cx="46" cy="96" r="8" fill="#FFFFFF" />
                  <circle cx="74" cy="96" r="8" fill="#FFFFFF" />
                  <circle cx="47" cy="97" r="3.4" fill="#1C1917" />
                  <circle cx="75" cy="97" r="3.4" fill="#1C1917" />
                  <ellipse cx="60" cy="114" rx="6" ry="7.5" fill="#7C2D12" />
                  <g className="streak-flame">
                    <path d="M60 6 C74 28 84 33 78 49 C74 59 64 60 60 54 C56 60 46 59 42 49 C36 33 46 28 60 6 Z" fill="url(#streakFlame)" />
                    <path d="M60 24 C66 36 70 41 66 49 C63 55 57 55 54 49 C50 41 54 36 60 24 Z" fill="#FEF3C7" opacity="0.9" />
                  </g>
                </svg>
              </div>
            </div>
            <h3 className="mt-1 text-center text-2xl font-black text-white drop-shadow-[0_2px_6px_rgba(124,45,18,0.55)]">
              سلسلة الحماس!
            </h3>
            <p className="text-center text-[11px] font-bold text-orange-50/90">
              {streakInfo.thisWeekDays[6]
                ? "أحسنت! بركانك مشتعل النهاردة — واصل التلاوة"
                : "اقرأ أو استمع لآية النهاردة عشان تشعل السلسلة"}
            </p>
          </div>

          {/* أيام الأسبوع — مربّعات تأكيد مثل بطاقة السلسلة الأسطورية */}
          <div className="relative z-10 grid grid-cols-7 gap-1.5" dir="rtl">
            {[0, 1, 2, 3, 4, 5, 6].map((idx) => {
              const active = streakInfo.thisWeekDays[idx];
              const isToday = idx === 6;
              return (
                <div key={idx} className="flex flex-col items-center gap-1">
                  <div
                    className={`flex h-9 w-9 items-center justify-center rounded-xl text-[13px] font-black transition-all sm:h-10 sm:w-10 ${!active && isToday ? "streak-today " : ""}${
                      active
                        ? "bg-[#FDF3E3] text-orange-600 shadow-[0_3px_10px_rgba(124,45,18,0.35)]"
                        : isToday
                          ? "border-2 border-dashed border-white/85 bg-white/15 text-white"
                          : "bg-white/15 text-white/60"
                    }`}
                  >
                    {active ? <Check className="h-4 w-4" strokeWidth={4} /> : (shortDayName(streakInfo.dayNamesArr[idx]).slice(0, 1) || "•")}
                  </div>
                  <span className={`text-[9px] font-black ${isToday ? "text-white" : "text-orange-50/85"}`}>
                    {isToday ? "اليوم" : shortDayName(streakInfo.dayNamesArr[idx])}
                  </span>
                </div>
              );
            })}
          </div>

          {/* أهداف السلسلة — صفوف تقدّم زي البطاقة الأسطورية */}
          <div className="relative z-10 space-y-2 rounded-2xl bg-[#FDF3E3] p-3 shadow-inner">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-[12px] font-black text-stone-800">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-orange-500 text-white">
                  <Flame className="h-4 w-4" />
                </span>
                <span>هدف 30 يوماً متتالية</span>
              </span>
              <span className="shrink-0 rounded-full bg-orange-500/15 px-2 py-0.5 text-[10px] font-black text-orange-700">+100 نجمة</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-stone-300/70">
                <div
                  className="relative h-full overflow-hidden rounded-full bg-gradient-to-l from-orange-500 to-amber-400 transition-all"
                  style={{ width: `${Math.min(100, (streakInfo.currentStreak / 30) * 100)}%` }}
                >
                  <span aria-hidden className="streak-bar-shine" />
                </div>
              </div>
              <span className="shrink-0 text-[10px] font-bold text-stone-600">
                {streakInfo.currentStreak >= 30 ? "تم بنجاح!" : `باقي ${30 - streakInfo.currentStreak} يوم`}
              </span>
            </div>

            <div className="h-px bg-stone-300/70" />

            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-[12px] font-black text-stone-800">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500 text-white">
                  <ShieldCheck className="h-4 w-4" />
                </span>
                <span>درع حماية السلسلة (7 أيام)</span>
              </span>
              <span
                className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-black ${
                  streakInfo.currentStreak >= 7 ? "bg-emerald-500/15 text-emerald-700" : "bg-stone-500/15 text-stone-600"
                }`}
              >
                {streakInfo.currentStreak >= 7 ? "مفعّل" : "مقفول"}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-stone-300/70">
                <div
                  className="relative h-full overflow-hidden rounded-full bg-gradient-to-l from-emerald-500 to-lime-400 transition-all"
                  style={{ width: `${Math.min(100, (streakInfo.currentStreak / 7) * 100)}%` }}
                >
                  <span aria-hidden className="streak-bar-shine" />
                </div>
              </div>
              <span className="shrink-0 text-[10px] font-bold text-stone-600">
                {streakInfo.currentStreak >= 7 ? "محفوظ" : `باقي ${7 - streakInfo.currentStreak} يوم`}
              </span>
            </div>
          </div>

          {/* إحصاءات أسفل البطاقة */}
          <div className="relative z-10 flex items-center justify-between gap-2 text-[10px] font-black text-orange-50">
            <span>أعلى سلسلة: {formatDaysCount(streakInfo.longestStreak)}</span>
            <span>{weekActiveCount} / 7 هذا الأسبوع</span>
            <span>هذا الشهر: {formatDaysCount(Math.max(streakInfo.monthActiveCount, streakInfo.currentStreak, 1))}</span>
          </div>

          <button
            onClick={onClose}
            className="relative z-10 w-full rounded-2xl bg-[#FDF3E3] py-3 text-sm font-black text-orange-700 shadow-md transition hover:brightness-105 active:scale-[0.98]"
          >
            متابعة
          </button>
        </div>

        {/* بطاقة موحّدة: نموذج واحد للتحميل وآخر للمشاركة */}
        <div className="shrink-0 rounded-2xl border border-amber-500/30 bg-gradient-to-l from-amber-500/10 via-card to-emerald-500/10 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 text-white flex items-center justify-center shadow-sm shrink-0">
                <Award className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-foreground truncate">
                  شهادة التميز وبطاقة المشاركة
                </p>
                <p className="text-[10px] text-muted-foreground font-medium">
                  حفظ شهادة البطل أو مشاركة بطاقة إنجازه مباشرة
                </p>
              </div>
            </div>
            {isPerfectWeek && (
              <span className="text-[10px] font-black px-2.5 py-1 rounded-full shrink-0 border bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 inline-flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3" /> أسبوع كامل
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={handleDownloadAchievementCertificate}
              disabled={isDownloading}
              className="py-2.5 px-3 rounded-xl bg-gradient-to-r from-amber-400 via-amber-500 to-orange-500 hover:brightness-105 text-stone-950 font-black text-xs flex items-center justify-center gap-1.5 shadow-md active:scale-95 transition-all disabled:opacity-50"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>{isDownloading ? "جاري التجهيز..." : "تحميل الشهادة"}</span>
            </button>
            <button
              onClick={handleShareAchievementCard}
              disabled={isWeeklyBusy}
              className="py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs flex items-center justify-center gap-1.5 shadow-md active:scale-95 transition-all disabled:opacity-50"
            >
              <Share2 className="w-4 h-4 shrink-0" />
              <span>{isWeeklyBusy ? "جاري التحضير..." : "مشاركة البطاقة"}</span>
            </button>
          </div>
        </div>

        {/* فلاتر الأوسمة */}
        <div className="flex items-center gap-1.5 p-1 bg-muted/60 rounded-xl">
          <button
            onClick={() => setFilter("all")}
            className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-all ${
              filter === "all"
                ? "bg-card text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            الكل ({badges.length})
          </button>
          <button
            onClick={() => setFilter("unlocked")}
            className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-all ${
              filter === "unlocked"
                ? "bg-card text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            المكتسبة ({unlockedCount})
          </button>
          <button
            onClick={() => setFilter("streak")}
            className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-all ${
              filter === "streak"
                ? "bg-card text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            سلسلة الأيام
          </button>
        </div>

        {/* قائمة الأوسمة */}
        <div className="flex-1 overflow-y-auto space-y-2.5 pr-1 -mr-1">
          {filteredBadges.map((badge) => {
            const IconComponent = ICON_COMPONENTS[badge.icon] || Award;
            return (
              <div
                key={badge.id}
                className={`p-3 rounded-2xl border transition-all flex items-center gap-3 ${
                  badge.unlocked
                    ? "bg-card border-amber-500/40 shadow-sm ring-1 ring-amber-500/20"
                    : "bg-muted/40 border-border opacity-75"
                }`}
              >
                {/* الأيقونة */}
                <div
                  className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 shadow-inner ${
                    badge.unlocked
                      ? "bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-amber-500/30"
                      : "bg-secondary text-muted-foreground"
                  }`}
                >
                  <IconComponent className="w-6 h-6" />
                </div>

                {/* التفاصيل */}
                <div className="flex-1 min-w-0 text-right">
                  <div className="flex items-center justify-between gap-1 mb-0.5">
                    <span className="font-extrabold text-sm text-foreground truncate">
                      {badge.title}
                    </span>
                    <span className="text-[11px] font-extrabold text-amber-500 flex items-center gap-0.5 shrink-0">
                      <Star className="w-3 h-3 fill-current" /> +{badge.rewardCoins}
                    </span>
                  </div>
                  <p className="text-[11px] text-muted-foreground leading-relaxed line-clamp-1 mb-1.5">
                    {badge.description}
                  </p>

                  {/* شريط التقدم */}
                  {badge.unlocked ? (
                    <div className="flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>تم تحقيقه بنجاح</span>
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <div className="h-1.5 rounded-full bg-secondary overflow-hidden">
                        <div
                          className="h-full bg-amber-500 transition-all duration-300"
                          style={{ width: `${badge.progress}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[10px] text-muted-foreground font-medium">
                        <span className="flex items-center gap-0.5">
                          <Lock className="w-2.5 h-2.5" /> مقفل
                        </span>
                        <span>{badge.progressLabel}</span>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
    </ModalLayer>
  );
}
