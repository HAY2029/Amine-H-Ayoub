import { memo } from "react";
import { Award, BookOpen, CheckCircle2, Crown, Flame, Sparkles } from "lucide-react";
import Avatar from "./Avatar";
import { sanitizeChildName } from "../utils/certificateGenerator";

export type CertificateKind = "enthusiasm" | "diligence" | "legendary" | "level" | "weekly";

export interface CertificateStatItem {
  label: string;
  value: string;
}

export interface UnifiedCertificateCardProps {
  kind: CertificateKind;
  childName: string;
  avatar?: string;
  frame?: string;
  subtitle?: string;
  message?: string;
  stats?: CertificateStatItem[];
  dateText?: string;
  className?: string;
}

const KIND_META: Record<
  CertificateKind,
  {
    title: string;
    badge: string;
    message: string;
    accentBorder: string;
    accentBg: string;
    accentText: string;
    badgeBg: string;
    Icon: typeof Award;
  }
> = {
  enthusiasm: {
    title: "شهادة الحماس والمثابرة",
    badge: "الحماس",
    message: "تُمنح تقديراً للمواظبة اليومية والهمة العالية في تعلم كتاب الله.",
    accentBorder: "border-amber-500/45",
    accentBg: "from-amber-50 via-white to-orange-50/70 dark:from-stone-900 dark:via-stone-900 dark:to-amber-950/30",
    accentText: "text-amber-700 dark:text-amber-300",
    badgeBg: "bg-amber-500 text-white",
    Icon: Flame,
  },
  diligence: {
    title: "شهادة الاجتهاد والتميّز",
    badge: "الاجتهاد",
    message: "تُمنح تقديراً لحسن الاستماع والاجتهاد المستمر في حفظ وتلاوة القرآن الكريم.",
    accentBorder: "border-emerald-500/45",
    accentBg: "from-emerald-50 via-white to-teal-50/70 dark:from-stone-900 dark:via-stone-900 dark:to-emerald-950/30",
    accentText: "text-emerald-700 dark:text-emerald-300",
    badgeBg: "bg-emerald-600 text-white",
    Icon: BookOpen,
  },
  legendary: {
    title: "شهادة الإتقان والتفوّق",
    badge: "الإتقان",
    message: "تُمنح اعترافاً بإتمام الورد القرآني والتفوّق المبارك في التلاوة والحفظ.",
    accentBorder: "border-amber-500/50",
    accentBg: "from-amber-50/90 via-white to-emerald-50/70 dark:from-stone-900 dark:via-stone-900 dark:to-emerald-950/30",
    accentText: "text-amber-700 dark:text-amber-300",
    badgeBg: "bg-gradient-to-l from-amber-500 to-emerald-600 text-white",
    Icon: Crown,
  },
  level: {
    title: "شهادة الارتقاء القرآني",
    badge: "الارتقاء",
    message: "تُمنح احتفاءً بالارتقاء إلى مستوى قرآني جديد بفضل الجد والمثابرة.",
    accentBorder: "border-teal-500/45",
    accentBg: "from-teal-50 via-white to-emerald-50/60 dark:from-stone-900 dark:via-stone-900 dark:to-teal-950/30",
    accentText: "text-teal-700 dark:text-teal-300",
    badgeBg: "bg-teal-600 text-white",
    Icon: Sparkles,
  },
  weekly: {
    title: "شهادة الإنجاز الأسبوعي",
    badge: "الأسبوعية",
    message: "تُمنح تقديراً للالتزام المثمر طوال الأسبوع في الاستماع والمراجعة.",
    accentBorder: "border-amber-500/40",
    accentBg: "from-stone-50 via-white to-amber-50/60 dark:from-stone-900 dark:via-stone-900 dark:to-stone-800/70",
    accentText: "text-amber-700 dark:text-amber-300",
    badgeBg: "bg-amber-600 text-white",
    Icon: Award,
  },
};

const UnifiedCertificateCard = memo(function UnifiedCertificateCard({
  kind,
  childName,
  avatar,
  frame,
  subtitle,
  message,
  stats,
  dateText,
  className = "",
}: UnifiedCertificateCardProps) {
  const meta = KIND_META[kind];
  const Icon = meta.Icon;
  const safeName = sanitizeChildName(childName);
  const formattedDate =
    dateText ||
    new Date().toLocaleDateString("ar-DZ", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });

  return (
    <div
      dir="rtl"
      className={`w-full max-w-md mx-auto rounded-2xl border-2 ${meta.accentBorder} bg-gradient-to-b ${meta.accentBg} p-4 sm:p-5 shadow-md text-center space-y-3 ${className}`}
    >
      {/* الرأس الموحّد */}
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-amber-500/20">
        <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-black shadow-xs ${meta.badgeBg}`}>
          <Icon className="w-3.5 h-3.5 shrink-0" />
          <span>{meta.badge}</span>
        </span>
        <span className="font-amiri text-xs sm:text-sm font-bold text-amber-800 dark:text-amber-200">
          بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ
        </span>
      </div>

      {/* العنوان واسم الطفل */}
      <div className="space-y-1.5">
        {avatar && (
          <div className="mx-auto w-14 h-14 sm:w-16 sm:h-16 flex items-center justify-center">
            <Avatar name={avatar} frame={frame} className="w-full h-full drop-shadow" />
          </div>
        )}
        <h3 className={`font-amiri text-lg sm:text-xl font-black leading-snug ${meta.accentText}`}>
          {meta.title}
        </h3>
        <p className="text-[11px] font-bold text-muted-foreground">تُمنح بكل فخر وتقدير إلى</p>
        <p className="font-amiri text-xl sm:text-2xl font-black text-foreground leading-tight break-words">
          {safeName}
        </p>
        {subtitle && (
          <p className={`text-[11px] font-bold ${meta.accentText}`}>{subtitle}</p>
        )}
        <p className="text-[11px] sm:text-xs text-muted-foreground leading-relaxed max-w-sm mx-auto">
          {message || meta.message}
        </p>
      </div>

      {/* إحصائيات مختصرة موحّدة */}
      {stats && stats.length > 0 && (
        <div className={`grid gap-1.5 pt-1 ${stats.length >= 4 ? "grid-cols-2 sm:grid-cols-4" : stats.length === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
          {stats.slice(0, 4).map((st) => (
            <div
              key={st.label}
              className="rounded-xl border border-border/60 bg-background/80 px-2 py-1.5 text-center min-w-0"
            >
              <p className="text-[10px] font-bold text-muted-foreground truncate">{st.label}</p>
              <p className="text-xs sm:text-sm font-black text-foreground truncate">{st.value}</p>
            </div>
          ))}
        </div>
      )}

      {/* التذييل والتاريخ والاعتماد */}
      <div className="flex items-center justify-between gap-2 pt-2 border-t border-amber-500/20 text-[10px] sm:text-[11px] text-muted-foreground font-bold">
        <span>التاريخ: {formattedDate}</span>
        <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-extrabold">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          معتمدة
        </span>
      </div>
    </div>
  );
});

export default UnifiedCertificateCard;
