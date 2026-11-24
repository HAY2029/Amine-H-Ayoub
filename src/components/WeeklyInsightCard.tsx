import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, BookOpenCheck, CalendarPlus, CheckCircle2, Sparkles, Target } from "lucide-react";
import {
  addAyahsToTomorrowPlan,
  diagnoseStruggle,
  dueAyahs,
  masteredCount,
  masterySummary,
  reviewedThisWeek,
  surahName,
  type Struggle,
} from "@/data/mastery";
import { toast } from "@/hooks/use-toast";

/**
 * تقرير الوالد الأسبوعي — قراءة تشخيصية لا إحصاء فقط:
 * كم آية أتقنها الطفل فعلاً، وآية واحدة يوصي التطبيق بتكرارها معه،
 * مع زرّ يضعها في خطة الغد فيراها الطفل في «تعلّم اليوم».
 */
export default function WeeklyInsightCard({
  profileId,
  childName,
}: {
  profileId?: string;
  childName?: string;
}) {
  const [summary, setSummary] = useState(() => masterySummary(profileId));
  const [mastered, setMastered] = useState(() => masteredCount(profileId));
  const [reviewed, setReviewed] = useState(() => reviewedThisWeek(profileId));
  const [due, setDue] = useState(() => dueAyahs(profileId, 50).length);
  const [struggle, setStruggle] = useState<Struggle | null>(() => diagnoseStruggle(profileId));
  const [added, setAdded] = useState(false);

  const refresh = useCallback(() => {
    setSummary(masterySummary(profileId));
    setMastered(masteredCount(profileId));
    setReviewed(reviewedThisWeek(profileId));
    setDue(dueAyahs(profileId, 50).length);
    setStruggle(diagnoseStruggle(profileId));
    setAdded(false);
  }, [profileId]);

  useEffect(() => {
    refresh();
    const events = ["mushaf:mastery", "mushaf:activeprofile", "mushaf:plan", "focus"];
    events.forEach((name) => window.addEventListener(name, refresh));
    return () => events.forEach((name) => window.removeEventListener(name, refresh));
  }, [refresh]);

  const addToPlan = () => {
    if (!struggle) return;
    const count = addAyahsToTomorrowPlan(struggle.ayahs, profileId);
    setAdded(true);
    toast({
      title: count > 0 ? "أُضيفت إلى خطة الغد" : "موجودة في خطة الغد",
      description:
        count > 0
          ? `ستظهر للطفل في «تعلّم اليوم» غداً: سورة ${surahName(struggle.surah)} — ${struggle.from}–${struggle.to}`
          : "هذه الآيات مضافة مسبقاً إلى خطة الغد.",
    });
  };

  const percent = summary.total > 0 ? Math.min(100, Math.round((mastered / summary.total) * 100)) : 0;

  return (
    <section className="rounded-3xl border-2 border-violet-500/25 bg-gradient-to-br from-violet-500/5 via-card to-card p-4 sm:p-5 space-y-3.5 shadow-md">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm sm:text-base font-extrabold text-foreground">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-violet-500/25 bg-violet-500/10 text-violet-600 dark:text-violet-400">
            <Target className="h-4 w-4" />
          </span>
          قراءة في إتقان{childName ? ` ${childName}` : ""}
        </h2>
        <span className="rounded-full border border-violet-500/25 bg-violet-500/10 px-2.5 py-1 text-[10px] font-black text-violet-700 dark:text-violet-300">
          جزء عمّ
        </span>
      </div>

      <div className="grid grid-cols-4 gap-2 text-center">
        {[
          { v: mastered, l: "آية متقنة", c: "text-emerald-600 dark:text-emerald-400" },
          { v: summary.recalled, l: "قاربت الإتقان", c: "text-sky-600 dark:text-sky-400" },
          { v: reviewed, l: "راجعها هذا الأسبوع", c: "text-amber-600 dark:text-amber-400" },
          { v: due, l: "تحتاج مراجعة", c: "text-rose-600 dark:text-rose-400" },
        ].map((s) => (
          <div key={s.l} className="rounded-xl border border-border/70 bg-background/60 py-2">
            <div className={`text-lg font-black ${s.c}`}>{s.v}</div>
            <div className="text-[9px] font-bold leading-tight text-muted-foreground">{s.l}</div>
          </div>
        ))}
      </div>

      <div className="space-y-1">
        <div className="flex items-center justify-between text-[10px] font-black text-muted-foreground">
          <span className="flex items-center gap-1">
            <Sparkles className="h-3 w-3 text-violet-500" /> التقدّم في الجزء
          </span>
          <span>{mastered} / {summary.total} · {percent}%</span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-secondary">
          <div
            className="h-full rounded-full bg-gradient-to-r from-violet-500 via-sky-500 to-emerald-500 transition-[width] duration-500"
            style={{ width: `${percent}%` }}
          />
        </div>
      </div>

      {struggle ? (
        <div className="space-y-2.5 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3">
          <p className="flex items-start gap-2 text-[11px] font-bold leading-relaxed text-foreground">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>{struggle.text}</span>
          </p>
          <button
            type="button"
            onClick={addToPlan}
            disabled={added}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-amber-500 px-3 py-2.5 text-[11px] font-black text-white shadow-sm transition-all active:scale-[0.99] disabled:opacity-60"
          >
            {added ? <CheckCircle2 className="h-4 w-4" /> : <CalendarPlus className="h-4 w-4" />}
            {added ? "أُضيفت إلى خطة الغد" : "أضفها إلى خطة الغد"}
          </button>
        </div>
      ) : (
        <p className="flex items-start gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-[11px] font-bold leading-relaxed text-foreground">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>
            لا يوجد تعثّر مسجّل حتى الآن. تظهر هنا الآية التي يخطئ فيها الطفل أكثر من مرة، ليوصي التطبيق
            بمراجعتها.{due > 0 ? ` لديه ${due} آية حان وقت مراجعتها.` : ""}
          </span>
        </p>
      )}

      <p className="flex items-start gap-1.5 text-[10px] leading-relaxed text-muted-foreground">
        <BookOpenCheck className="mt-0.5 h-3 w-3 shrink-0 text-violet-500" />
        يُبنى هذا التقرير من نتائج الألعاب والاستماع على هذا الجهاز، ويُزامَن مع النسخة الاحتياطية.
      </p>
    </section>
  );
}
