import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  BookOpenCheck,
  Check,
  Clock,
  Gamepad2,
  Headphones,
  Lock,
  Mic,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trophy,
} from "lucide-react";
import {
  clearTaskDone,
  getDailyPlan,
  isTaskDone,
  markTaskDone,
  planProgress,
  regenerateDailyPlan,
  type DailyPlan,
  type PlanTask,
} from "@/data/dailyPlan";
import { getProfile, isGamesLocked } from "@/data/kidsProfile";
import { toast } from "@/hooks/use-toast";

/**
 * بطاقة «تعلّم اليوم» في الرئيسية: خطة قصيرة (٢–٤ مهام · ٥–٨ دقائق)
 * تُبنى من عمر الطفل ووقت لعبه وسورته الحالية وآيات المراجعة المستحقّة.
 * كل سطر ينقل الطفل إلى المكان الصحيح مباشرة، والدائرة ✓ لتأكيد الإنجاز.
 */
const KIND_ICON = {
  listen: Headphones,
  review: RotateCcw,
  game: Gamepad2,
  record: Mic,
} as const;

const KIND_LABEL = {
  listen: "استماع",
  review: "مراجعة",
  game: "لعبة",
  record: "تسجيل",
} as const;

export default function TodayPlanCard() {
  const navigate = useNavigate();
  const [plan, setPlan] = useState<DailyPlan>(() => getDailyPlan());
  const [doneIds, setDoneIds] = useState<string[]>(() => {
    const p = getDailyPlan();
    return p.tasks.filter((t) => isTaskDone(t.id, p.profileId)).map((t) => t.id);
  });
  const [childName, setChildName] = useState(() => getProfile().name);

  const refresh = useCallback(() => {
    const next = getDailyPlan();
    setPlan(next);
    setDoneIds(next.tasks.filter((t) => isTaskDone(t.id, next.profileId)).map((t) => t.id));
    setChildName(getProfile().name);
  }, []);

  useEffect(() => {
    refresh();
    const events = ["mushaf:mastery", "mushaf:activeprofile", "mushaf:plan", "focus"];
    events.forEach((name) => window.addEventListener(name, refresh));
    return () => events.forEach((name) => window.removeEventListener(name, refresh));
  }, [refresh]);

  const start = (task: PlanTask) => {
    if (task.kind === "game") {
      if (isGamesLocked()) {
        toast({
          title: "الألعاب مقفلة 🔒",
          description: "أكمل ورد تلاوتك ودراستك أولاً لتفتح مهمة الألعاب يا بطل!",
          variant: "destructive",
        });
        return;
      }
      navigate("/games");
      return;
    }
    navigate(`/audio?surah=${task.surah}`);
  };

  const toggle = (task: PlanTask) => {
    const already = doneIds.includes(task.id);
    if (already) clearTaskDone(task.id, plan.profileId);
    else markTaskDone(task.id, plan.profileId);

    const nextIds = already ? doneIds.filter((x) => x !== task.id) : [...doneIds, task.id];
    setDoneIds(nextIds);
    if (!already && plan.tasks.length > 0 && nextIds.length === plan.tasks.length) {
      toast({ title: "أكملت خطة اليوم", description: "أحسنت! خطة جديدة غداً بإذن الله." });
    }
  };

  const progress = planProgress(plan);
  const percent = plan.totalAyahs > 0 ? Math.min(100, Math.round((plan.mastered / plan.totalAyahs) * 100)) : 0;

  return (
    <section className="rounded-3xl border-2 border-amber-400/40 bg-gradient-to-br from-amber-50/95 via-white/90 to-sky-50/90 dark:from-stone-900/90 dark:via-stone-900/85 dark:to-stone-800/80 p-3.5 sm:p-4 shadow-md space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-amber-500 text-white shadow-md shadow-amber-500/30">
            <BookOpenCheck className="h-5 w-5" />
          </span>
          <div>
            <h3 className="text-sm sm:text-base font-black text-foreground">
              تعلّم اليوم{childName ? ` — ${childName}` : ""}
            </h3>
            <p className="flex items-center gap-1 text-[10px] font-bold text-muted-foreground">
              <Clock className="h-3 w-3" /> {plan.totalMinutes} دقائق · {plan.tasks.length} مهام · سورة {plan.surahName}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            const next = regenerateDailyPlan();
            setPlan(next);
            setDoneIds([]);
          }}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-amber-400/50 bg-white/80 text-amber-700 active:scale-95 dark:bg-stone-800/80 dark:text-amber-300"
          title="خطة بديلة"
          aria-label="خطة بديلة"
        >
          <RefreshCw className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="space-y-1">
        <div className="flex items-center justify-between text-[10px] font-black text-foreground/80">
          <span className="flex items-center gap-1 text-amber-700 dark:text-amber-300">
            <Sparkles className="h-3 w-3" /> أتقنت {plan.mastered} من {plan.totalAyahs} آية في جزء عمّ
          </span>
          <span>{percent}%</span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-amber-200/60 dark:bg-stone-700/60">
          <div
            className="h-full rounded-full bg-gradient-to-r from-amber-400 via-orange-400 to-emerald-400 transition-[width] duration-500"
            style={{ width: `${percent}%` }}
          />
        </div>
      </div>

      {plan.scheduleNote && (
        <p className="flex items-start gap-1.5 rounded-xl border border-border bg-secondary/60 p-2 text-[10px] font-bold text-muted-foreground">
          <Lock className="mt-0.5 h-3 w-3 shrink-0" /> {plan.scheduleNote} — يمكنك التعلّم الآن، والألعاب تبقى حسب الجدول.
        </p>
      )}

      <ul className="space-y-1.5">
        {plan.tasks.map((task) => {
          const Icon = KIND_ICON[task.kind];
          const isDone = doneIds.includes(task.id);
          return (
            <li
              key={task.id}
              className={`flex items-center gap-2 rounded-2xl border p-2 ${
                isDone
                  ? "border-emerald-500/40 bg-emerald-500/10"
                  : "border-border/70 bg-white/70 dark:bg-stone-800/60"
              }`}
            >
              <button
                type="button"
                onClick={() => toggle(task)}
                aria-pressed={isDone}
                aria-label={isDone ? "إلغاء الإنجاز" : "تم الإنجاز"}
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 transition-all active:scale-90 ${
                  isDone
                    ? "border-emerald-500 bg-emerald-500 text-white"
                    : "border-muted-foreground/40 text-transparent hover:border-emerald-500"
                }`}
              >
                <Check className="h-4 w-4" />
              </button>

              <span
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                  isDone
                    ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                    : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                }`}
              >
                <Icon className="h-4 w-4" />
              </span>

              <button type="button" onClick={() => start(task)} className="min-w-0 flex-1 text-right">
                <span
                  className={`block truncate text-xs font-black ${
                    isDone ? "text-muted-foreground line-through" : "text-foreground"
                  }`}
                >
                  {task.title}
                </span>
                <span className="block truncate text-[10px] font-bold text-muted-foreground">{task.hint}</span>
              </button>

              <span className="shrink-0 rounded-full bg-secondary px-2 py-0.5 text-[9px] font-black text-muted-foreground">
                {KIND_LABEL[task.kind]} · {task.minutes}د
              </span>
            </li>
          );
        })}
      </ul>

      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1 text-[10px] font-black text-muted-foreground">
          {progress.complete ? (
            <>
              <Trophy className="h-3.5 w-3.5 text-amber-500" /> أكملت خطة اليوم — أحسنت!
            </>
          ) : (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-500" /> أنجزت {doneIds.length} من {plan.tasks.length}
            </>
          )}
        </span>
        <button
          type="button"
          onClick={() => {
            if (isGamesLocked()) {
              toast({
                title: "الألعاب مقفلة 🔒",
                description: "أكمل ورد دراستك وتلاوتك أولاً لتفتح الألعاب يا بطل!",
                variant: "destructive",
              });
              return;
            }
            navigate("/games");
          }}
          className="rounded-full bg-amber-500 px-3 py-1.5 text-[10px] font-black text-white shadow-sm active:scale-95"
        >
          ركن الألعاب
        </button>
      </div>
    </section>
  );
}
