import { useCallback, useState, type ComponentType } from "react";
import { BookOpen, Download, Ear, Sparkles, Star } from "lucide-react";
import { APP_VERSION_LABEL } from "../data/appVersion";

export type OnboardingChoice = "accepted" | "skipped";

export interface OnboardingRecord {
  choice: OnboardingChoice;
  savedAt: string;
}

/** مفتاح تخزين قرار المستخدم في أول تشغيل. */
export const ONBOARDING_STORAGE_KEY = "learnqurankids:onboarding:v1";

/** يعيد true إذا أنهى المستخدم شاشة الترحيب سابقاً (قبول أو تخطي). */
export function hasCompletedOnboarding(): boolean {
  try {
    const raw = localStorage.getItem(ONBOARDING_STORAGE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as Partial<OnboardingRecord> | null;
    return parsed?.choice === "accepted" || parsed?.choice === "skipped";
  } catch {
    return false;
  }
}

/** يحفظ القرار حتى لا تتكرر شاشة الترحيب داخل التطبيق. */
export function saveOnboardingChoice(choice: OnboardingChoice): void {
  try {
    const record: OnboardingRecord = { choice, savedAt: new Date().toISOString() };
    localStorage.setItem(ONBOARDING_STORAGE_KEY, JSON.stringify(record));
  } catch {
    /* إذا كان التخزين معطلاً نكمل بدون حفظ */
  }
}

/** لإعادة عرض شاشة الترحيب عند الحاجة. */
export function resetOnboarding(): void {
  try {
    localStorage.removeItem(ONBOARDING_STORAGE_KEY);
  } catch {
    /* تجاهل */
  }
}

interface OnboardingStep {
  id: string;
  icon: ComponentType<{ className?: string }>;
  title: string;
  body: string;
  accentClass: string;
}

const STEPS: OnboardingStep[] = [
  {
    id: "welcome",
    icon: BookOpen,
    title: "أهلاً بك في حاج أيوب أمين",
    body: "اقرأ القرآن الكريم واستمع إليه بهدوء وبساطة، مع متابعة الآيات أثناء التلاوة.",
    accentClass: "from-emerald-500 to-teal-600",
  },
  {
    id: "listen",
    icon: Ear,
    title: "استمع واقرأ في نفس الوقت",
    body: "تشغيل الصوت يظلل الآية الحالية حتى تعرف مكانك دائماً.",
    accentClass: "from-amber-500 to-orange-600",
  },
  {
    id: "offline",
    icon: Download,
    title: "حمّل السور للاستماع بدون إنترنت",
    body: "اختر أي سورة وحمّلها مرة واحدة، ثم استمع إليها بدون اتصال. ويرافقك «سِراج» أوفلاين، و«وِئام» يزامن تقدّمك عند عودة الإنترنت، و«حَكيم» يصلح الأعطال.",
    accentClass: "from-sky-500 to-blue-600",
  },
  {
    id: "progress",
    icon: Star,
    title: "تابع تقدمك",
    body: "كل آية وكل سورة تقرؤها تزيد رصيدك، وتفتح لك شارات جديدة.",
    accentClass: "from-violet-500 to-purple-600",
  },
  {
    id: "start",
    icon: Sparkles,
    title: "جاهز للبدء",
    body: "يمكنك تغيير أي إعداد لاحقاً من داخل التطبيق. الشخصيات الثلاث تظهر في الزاوية عند الحاجة فقط ولا تقاطع المصحف.",
    accentClass: "from-emerald-500 to-amber-500",
  },
];

export interface OnboardingFlowProps {
  /** يُستدعى بعد حفظ القرار، ليعرض التطبيق الشاشة الرئيسية. */
  onFinish?: (choice: OnboardingChoice) => void;
}

/**
 * شاشة ترحيب بأسلوب تطبيقات التعلم: خطوة واحدة في كل مرة،
 * بزر أساسي «قبول / متابعة» وزر ثانوي «لاحقاً».
 * لا تستخدم blur ولا ظلالاً كبيرة حتى تعمل جيداً على الهواتف القديمة.
 */
export default function OnboardingFlow({ onFinish }: OnboardingFlowProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const step = STEPS[stepIndex];
  const isLast = stepIndex === STEPS.length - 1;
  const Icon = step.icon;

  const finish = useCallback(
    (choice: OnboardingChoice) => {
      saveOnboardingChoice(choice);
      onFinish?.(choice);
    },
    [onFinish],
  );

  const handleNext = useCallback(() => {
    if (isLast) {
      finish("accepted");
    } else {
      setStepIndex((index) => Math.min(index + 1, STEPS.length - 1));
    }
  }, [finish, isLast]);

  const handleSkip = useCallback(() => {
    finish("skipped");
  }, [finish]);

  return (
    <div
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-label="شاشة الترحيب"
      className="fixed inset-0 z-[200] flex items-center justify-center overflow-y-auto bg-stone-950/85 p-4"
    >
      <div className="my-auto w-full max-w-md overflow-hidden rounded-3xl border border-border bg-card p-6 text-card-foreground shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <span className="text-xs font-semibold text-muted-foreground">
            الخطوة {stepIndex + 1} من {STEPS.length}
          </span>
          <button
            type="button"
            onClick={handleSkip}
            aria-label="تخطي شاشة الترحيب"
            className="rounded-lg px-2 py-1 text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground"
          >
            تخطي
          </button>
        </div>

        <div className="mb-6 flex gap-1.5" aria-hidden="true">
          {STEPS.map((item, index) => (
            <span
              key={item.id}
              className={`h-1.5 flex-1 rounded-full ${
                index <= stepIndex ? "bg-emerald-500" : "bg-stone-200 dark:bg-stone-800"
              }`}
            />
          ))}
        </div>

        <div
          className={`mx-auto mb-5 flex h-24 w-24 items-center justify-center rounded-full bg-gradient-to-br ${step.accentClass} text-white shadow-md`}
        >
          <Icon className="h-11 w-11" />
        </div>

        <h2 className="mb-2 text-center text-xl font-black sm:text-2xl">{step.title}</h2>
        <p className="mb-6 text-center text-sm leading-relaxed text-muted-foreground">{step.body}</p>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleNext}
            className="flex-1 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white transition-colors hover:bg-emerald-700 active:scale-[0.99]"
          >
            {isLast ? "ابدأ الآن" : "قبول / متابعة"}
          </button>
          <button
            type="button"
            onClick={handleSkip}
            className="rounded-xl border border-border px-4 py-3 text-sm font-semibold text-muted-foreground transition-colors hover:bg-stone-100 dark:hover:bg-stone-800"
          >
            لاحقاً
          </button>
        </div>

        <p className="mt-3 text-center text-[10px] font-bold text-muted-foreground">{APP_VERSION_LABEL}</p>
      </div>
    </div>
  );
}
