import { useState, useEffect } from "react";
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
  Calendar,
  CalendarCheck,
  Library,
  Share2,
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
        <div className="volcano-streak-card shrink-0 rounded-3xl p-4 sm:p-5 border border-orange-500/35 space-y-3.5 relative mt-2 overflow-hidden">
          <div className="volcano-lava-glow absolute -top-12 right-1/4 w-44 h-44 bg-orange-500/20 blur-[48px] rounded-full pointer-events-none" />
          <div className="volcano-lava-glow absolute -bottom-12 left-1/4 w-48 h-48 bg-red-600/20 blur-[48px] rounded-full pointer-events-none" />
          <span className="volcano-ember w-1.5 h-1.5 bg-amber-300 right-[18%]" style={{ ["--ember-dur" as string]: "2.8s", ["--ember-delay" as string]: "0s" }} aria-hidden />
          <span className="volcano-ember w-2 h-2 bg-orange-400 right-[34%]" style={{ ["--ember-dur" as string]: "3.5s", ["--ember-delay" as string]: "0.9s" }} aria-hidden />
          <span className="volcano-ember w-1.5 h-1.5 bg-yellow-300 right-[58%]" style={{ ["--ember-dur" as string]: "3.1s", ["--ember-delay" as string]: "1.5s" }} aria-hidden />
          <span className="volcano-ember w-2 h-2 bg-red-400 right-[76%]" style={{ ["--ember-dur" as string]: "3.8s", ["--ember-delay" as string]: "0.5s" }} aria-hidden />

          <div className="relative z-10 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {/* أيقونة فوهة البركان المتوهجة (SVG مخصص بدون إيموجي) */}
              <div className="relative shrink-0 w-14 h-14 rounded-2xl bg-gradient-to-b from-orange-950/90 to-stone-950 border border-orange-500/40 flex items-center justify-center shadow-[0_0_24px_rgba(249,115,22,0.45)]">
                <svg viewBox="0 0 64 64" className="w-11 h-11" aria-hidden>
                  <defs>
                    <linearGradient id="volcanoRock" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#572617" />
                      <stop offset="100%" stopColor="#1c0b07" />
                    </linearGradient>
                    <linearGradient id="volcanoLava" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#fde047" />
                      <stop offset="50%" stopColor="#f97316" />
                      <stop offset="100%" stopColor="#dc2626" />
                    </linearGradient>
                  </defs>
                  <ellipse cx="32" cy="18" rx="11" ry="5" fill="#fb923c" opacity="0.45" />
                  <path d="M8 56 L23 22 Q32 25 41 22 L56 56 Z" fill="url(#volcanoRock)" stroke="#9a3412" strokeWidth="1.5" />
                  <path d="M23 22 Q32 26 41 22 L38 29 Q35 27 33 41 Q31 31 28 36 Q26 27 23 22 Z" fill="url(#volcanoLava)" />
                  <path d="M28 16 Q30 10 32 15 Q35 8 37 16" fill="none" stroke="#fde047" strokeWidth="2.5" strokeLinecap="round" />
                  <circle cx="26" cy="12" r="2" fill="#fde047" />
                  <circle cx="38" cy="10" r="1.6" fill="#fb923c" />
                </svg>
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-extrabold text-orange-300">بركان الحماس</span>
                  <span className="text-[9px] font-black px-2 py-0.5 rounded-full bg-orange-500/20 text-amber-200 border border-orange-400/30">
                    {streakInfo.currentStreak >= 7
                      ? "ثوران أسطوري"
                      : streakInfo.currentStreak >= 3
                        ? "بركان ملتهب"
                        : streakInfo.currentStreak >= 1
                          ? "حمم متوهجة"
                          : "جاهز للانطلاق"}
                  </span>
                </div>
                <span className="block font-black text-2xl text-white leading-tight mt-0.5">
                  {formatDaysCount(streakInfo.currentStreak)}
                </span>
                <span className="block text-[11px] text-orange-200/70 font-medium">
                  أعلى ثوران: {formatDaysCount(streakInfo.longestStreak)}
                </span>
              </div>
            </div>
            <span className="text-[11px] font-black text-stone-950 bg-gradient-to-r from-amber-300 via-orange-400 to-red-500 px-3 py-1.5 rounded-full shadow-[0_0_18px_rgba(249,115,22,0.5)] shrink-0 flex items-center gap-1">
              {streakInfo.thisWeekDays[6] ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5 inline" />
                  <span>البركان مشتعل</span>
                </>
              ) : (
                "أشعل اليوم"
              )}
            </span>
          </div>

          {/* شريط أيام الأسبوع: فوهات بركانية متوهجة بالحمم */}
          <div className="relative z-10 grid grid-cols-7 gap-1.5 pt-1" dir="rtl">
            {[0, 1, 2, 3, 4, 5, 6].map((idx) => {
              const active = streakInfo.thisWeekDays[idx];
              const isToday = idx === 6;
              return (
                <div key={idx} className="flex flex-col items-center gap-1.5">
                  <div
                    className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center font-black text-[13px] transition-all duration-300 ${
                      active
                        ? "bg-gradient-to-b from-amber-300 via-orange-500 to-red-600 text-white ring-4 ring-orange-500/25 shadow-[0_0_16px_rgba(239,68,68,0.6)]"
                        : isToday
                          ? "bg-stone-950 text-orange-300 ring-2 ring-orange-500/70"
                          : "bg-stone-950/90 text-stone-500 ring-2 ring-stone-800"
                    }`}
                  >
                    {active ? <Flame className="w-5 h-5 fill-white text-white" /> : (streakInfo.dayNamesArr[idx] || "").slice(0, 1)}
                  </div>
                  <span
                    className={`text-[10px] font-bold truncate w-full text-center ${
                      isToday ? "text-orange-300" : active ? "text-amber-200/85" : "text-stone-500"
                    }`}
                  >
                    {isToday ? "اليوم" : (streakInfo.dayNamesArr[idx] || "").replace("ال", "")}
                  </span>
                </div>
              );
            })}
          </div>

          {/* درع حماية البركان وإحصائية الشهر */}
          <div className="relative z-10 flex items-center justify-between gap-2 rounded-2xl bg-orange-950/45 border border-orange-500/25 px-3 py-2">
            <span className="flex items-center gap-2 text-[11px] font-bold text-orange-100">
              <ShieldCheck className="w-4 h-4 text-amber-400" /> درع حماية البركان
            </span>
            <span className="text-[10px] font-black text-amber-200/90">
              {streakInfo.currentStreak >= 7 ? "مفعّل (لا ينطفئ)" : `يُفتح عند 7 أيام (باقٍ ${Math.max(0, 7 - streakInfo.currentStreak)})`}
            </span>
          </div>

          <div className="pt-2.5 border-t border-orange-500/20 flex items-center justify-between gap-2.5 relative z-10">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 rounded-xl bg-orange-500/20 text-orange-300 flex items-center justify-center font-black text-sm border border-orange-500/35">
                <Calendar className="w-4 h-4 text-orange-300" />
              </span>
              <div>
                <span className="text-xs font-black text-white block">
                  أيام توهج البركان هذا الشهر: <span className="text-orange-300">{formatDaysCount(Math.max(streakInfo.monthActiveCount, streakInfo.currentStreak, 1))}</span>
                </span>
                <span className="text-[10px] text-orange-100/70 font-medium">
                  {streakInfo.thisWeekDays[6] ? "أحسنت! واصل تغذية البركان بالتلاوة يومياً" : "اقرأ أو استمع لآية اليوم ليبقى البركان مشتعلاً"}
                </span>
              </div>
            </div>
            <span className="text-[10px] font-black px-2.5 py-1 rounded-full shrink-0 border bg-stone-950/80 border-orange-500/35 text-orange-200">
              {weekActiveCount} / 7 هذا الأسبوع
            </span>
          </div>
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
