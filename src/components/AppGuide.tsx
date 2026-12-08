import { useCallback, useEffect, useState, type CSSProperties } from "react";
import { X, ChevronLeft, ChevronRight, Check, Sparkles, MousePointerClick } from "lucide-react";
import { markAppGuideSeen } from "../utils/onboarding";

/**
 * جولة تعريفية داخل التطبيق نفسه:
 * تظهر واجهة التطبيق كما هي، ويُحاط العنصر المعني بدائرة مع شرح بجانبه.
 * الخطوات تُبنى من العناصر الظاهرة فعلاً في شريط التنقّل (وضع الأطفال/التلاوات فقط يغيّر العناصر).
 */

interface TourStep {
  /** العنصر المطلوب إضاءته (data-tour) — بدونه تظهر البطاقة في المنتصف فقط */
  target?: string;
  title: string;
  body: string;
}

const INTRO_STEP: TourStep = {
  title: "أهلاً بك في تطبيق القرآن للأطفال",
  body: "تطبيق واحد يجمع: المصحف كاملاً برواية ورش عن نافع بصوت الشيخ حاج أيوب أمين، والتظليل الذي يتحرّك مع الصوت آية بآية، وملفّ مستقل لكل طفل فيه ورده اليومي ونجومه وألعابه. سنمرّ معاً على الشاشة الأولى ثم على أقسام الشريط واحداً واحداً، ونحيط كل عنصر بدائرة ونشرحه بجانبه. تقدر تتنقّل بزرّي «التالي» و«السابق»، وتتخطّى الجولة في أي وقت.",
};

// خطوات الشاشة الأولى (تظهر فقط إن كان العنصر موجوداً فعلاً)
const HOME_STEPS: TourStep[] = [
  {
    target: "home-search",
    title: "ابحث عن السورة",
    body: "اكتب اسم السورة أو جزءاً منه ليظهر لك فوراً، بدل التنزيل في القائمة الطويلة. البحث يشمل الأسماء كما نعرفها: «الكهف»، «يس»، «الملك»…",
  },
  {
    target: "home-shuffle",
    title: "ترتيب عشوائي",
    body: "زر واحد يخلط ترتيب السور لتسمع سوراً مختلفة كل مرة، واضغطه مرة أخرى للرجوع إلى ترتيب المصحف. مناسب للجلسات القصيرة وللتشويق.",
  },
  {
    target: "home-list",
    title: "قائمة السور",
    body: "اضغط أي سورة ليبدأ تشغيلها، والمشغّل يبقى معك أثناء التنقّل. التطبيق يتذكّر موضعك في كل سورة، فلو رجعت لها بعد يوم تُكمل من حيث توقّفت — وتقدر تبدأ من الأول بالضغط مطوّلاً أو من زر إعادة التشغيل.",
  },
];

const SECTION_STEPS: TourStep[] = [
  {
    target: "nav-audio",
    title: "التلاوات",
    body: "المصحف كامل برواية ورش عن نافع بصوت الشيخ حاج أيوب أمين. اختر السورة ثم شغّل، والمشغّل يبقى معك أثناء التنقّل بين الصفحات.",
  },
  {
    target: "nav-mushaf",
    title: "المصحف والتظليل",
    body: "صفحات المصحف كاملة، والتظليل يتحرّك تلقائياً مع الصوت آية بآية. تقدر تكبّر الصفحة وتتنقّل بالسحب، وتغيّر لون التظليل أو شفافيته من الإعدادات.",
  },
  {
    target: "nav-games",
    title: "المملكة والألعاب",
    body: "ألعاب قرآنية تُثبّت الحفظ وتُفتح بعد إنجاز الورد اليومي. ومن المتجر تفتح الشخصيات والإطارات بالنجوم التي تجمعها من إنجازاتك.",
  },
  {
    target: "nav-shop",
    title: "المتجر",
    body: "من هنا تفتح الشخصيات والإطارات لطفلك بالنجوم التي جمعها من الورد والاختبارات — كل شيء داخل المتجر بالنجوم فقط.",
  },
  {
    target: "nav-parent",
    title: "لوحة الوالدين",
    body: "من هنا تتابع كل طفل على حدة: الورد اليومي، دقائق الاستماع، التقدّم في الحفظ، وتحدّد وقت الورد ووقت اللعب.",
  },
  {
    target: "nav-settings",
    title: "الإعدادات والحماية",
    body: "المظهر الليلي، رمز PIN لحماية وضع الأطفال، التظليل، النسخ الاحتياطي، والعمل بدون إنترنت — كل شيء تتحكّم فيه من هنا.",
  },
];

const OUTRO_STEP: TourStep = {
  title: "بقيت أدوات المعلّم",
  body: "داخل الإعدادات ستجد أدوات المعلّم: ربط التظليل بالصوت، تقسيم الآية الطويلة بين المعلّم والطفل، ومعايرة الصفحات والتوقيت. استخدمها وقت ما تحتاجها — ويمكنك إعادة هذه الجولة من الإعدادات في أي وقت.",
};

interface Box {
  top: number;
  left: number;
  width: number;
  height: number;
}

// لا نقبل عنصراً مقطوعاً بحافة الشاشة: لازم يبان منه ٦٠٪ على الأقل،
// وإلا نعتبره غير ظاهر ونوقف رسم الدائرة على موضع خاطئ
const insideViewport = (r: DOMRect): boolean => {
  if (r.width < 2 || r.height < 2) return false;
  const visibleW = Math.min(r.right, window.innerWidth) - Math.max(r.left, 0);
  const visibleH = Math.min(r.bottom, window.innerHeight) - Math.max(r.top, 0);
  if (visibleW <= 0 || visibleH <= 0) return false;
  return (visibleW * visibleH) / (r.width * r.height) >= 0.6;
};

// عناصر الشريط لها نسختان (جانبية وسفلية) وقد تكون إحداهما مخفيّة أو خارج الشاشة،
// فنختار النسخة المرئية فعلاً بدل أول عنصر في المستند
const pickElement = (target?: string): HTMLElement | null => {
  if (!target) return null;
  const all = Array.from(document.querySelectorAll<HTMLElement>(`[data-tour="${target}"]`));
  const candidates = all.filter((el) => {
    if (!el.isConnected || el.getClientRects().length === 0) return false;
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden") return false;
    if (Number(cs.opacity) < 0.2) return false;
    const r = el.getBoundingClientRect();
    return r.width > 2 && r.height > 2;
  });
  return candidates.find((el) => insideViewport(el.getBoundingClientRect())) ?? candidates[0] ?? null;
};

const exists = (target?: string): boolean => {
  if (!target) return true;
  const el = pickElement(target);
  return !!el && insideViewport(el.getBoundingClientRect());
};

export default function AppGuide({ onClose }: { onClose: () => void }) {
  const [steps, setSteps] = useState<TourStep[] | null>(null);
  const [step, setStep] = useState(0);
  const [rect, setRect] = useState<Box | null>(null);
  const [locating, setLocating] = useState(false);

  const total = steps?.length ?? 0;
  const cur = steps?.[step];

  const finish = useCallback(() => {
    markAppGuideSeen();
    onClose();
  }, [onClose]);

  const next = useCallback(() => {
    // لا نستدعي onClose داخل مُحدِّث setState (React يعتبره تحديثًا أثناء الرسم)
    if (total > 0 && step >= total - 1) {
      finish();
      return;
    }
    setStep(step + 1);
  }, [finish, step, total]);

  const prev = () => setStep((s) => Math.max(0, s - 1));

  // بناء الخطوات من الأقسام الظاهرة فعلاً (تنتظر ظهور شريط التنقّل لحظة)
  useEffect(() => {
    let cancelled = false;
    let timer = 0;
    const started = Date.now();

    const build = (): boolean => {
      const navReady = exists("nav-audio") || exists("nav-settings");
      if (!navReady && Date.now() - started < 2500) return false;
      const home = HOME_STEPS.filter((s) => exists(s.target));
      const sections = SECTION_STEPS.filter((s) => exists(s.target));
      setSteps([INTRO_STEP, ...home, ...sections, OUTRO_STEP]);
      return true;
    };

    const tick = () => {
      if (cancelled) return;
      if (!build()) timer = window.setTimeout(tick, 120);
    };
    tick();

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, []);

  // تحديد موضع الدائرة على العنصر الحالي
  useEffect(() => {
    if (!cur) return;
    let cancelled = false;
    let timer = 0;
    setRect(null);
    setLocating(!!cur.target);

    const target = cur.target;
    if (!target) return;

    const measure = (): boolean => {
      const el = pickElement(target);
      if (!el) return false;
      if (!insideViewport(el.getBoundingClientRect())) {
        el.scrollIntoView({ block: "center", behavior: "auto" });
      }
      const r = el.getBoundingClientRect();
      // لا نرسم دائرة على موضع غير ظاهر فعلاً (كانت تظهر على فراغ أعلى الشاشة)
      if (!insideViewport(r)) return false;
      setRect({ top: r.top, left: r.left, width: r.width, height: r.height });
      return true;
    };

    const started = Date.now();
    const tick = () => {
      if (cancelled) return;
      if (measure()) {
        setLocating(false);
        return;
      }
      if (Date.now() - started < 3000) {
        timer = window.setTimeout(tick, 120);
      } else {
        setLocating(false);
      }
    };
    tick();

    const relayout = () => {
      if (!cancelled) measure();
    };
    window.addEventListener("resize", relayout);
    window.addEventListener("scroll", relayout, true);

    // الصفحة قد تكتمل بعد لحظات (تحميل كسول) فيتحرّك العنصر: نعيد القياس مرتين قصيرتين
    const settle1 = window.setTimeout(relayout, 350);
    const settle2 = window.setTimeout(relayout, 900);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      window.clearTimeout(settle1);
      window.clearTimeout(settle2);
      window.removeEventListener("resize", relayout);
      window.removeEventListener("scroll", relayout, true);
    };
  }, [cur]);

  // لوحة المفاتيح
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") finish();
      else if (e.key === "ArrowLeft") next();
      else if (e.key === "ArrowRight") prev();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [finish, next]);

  const vw = typeof window !== "undefined" ? window.innerWidth : 1024;
  const vh = typeof window !== "undefined" ? window.innerHeight : 800;
  const cardW = Math.min(360, vw - 24);
  const GAP = 14;
  // البطاقة تُوضع ملاصقة للعنصر نفسه: تحته إن كان في النصف العلوي، وفوقه إن كان في السفلي
  const room = rect
    ? {
        below: vh - (rect.top + rect.height) - GAP,
        above: rect.top - GAP,
      }
    : { below: 0, above: 0 };
  // نفضّل الأسفل إلا لو مفيش مساحة كافية له وكان فوق أوسع
  const placeBelow = rect ? room.below >= 190 || room.below >= room.above : false;
  const cardLeft = rect
    ? Math.min(Math.max(12, rect.left + rect.width / 2 - cardW / 2), Math.max(12, vw - cardW - 12))
    : 12;

  const cardStyle: CSSProperties = rect
    ? {
        width: cardW,
        left: cardLeft,
        ...(placeBelow
          ? { top: Math.min(rect.top + rect.height + GAP, Math.max(12, vh - 12 - 190)) }
          : { bottom: Math.min(Math.max(12, vh - rect.top + GAP), Math.max(12, vh - 12 - 190)) }),
      }
    : { width: cardW, left: "50%", top: "50%", transform: "translate(-50%, -50%)" };

  // السهم يشير إلى منتصف العنصر لا إلى منتصف البطاقة
  const arrowLeft = rect ? Math.min(Math.max(18, rect.left + rect.width / 2 - cardLeft), cardW - 18) : cardW / 2;
  // العناصر الكبيرة (مثل قائمة السور) تُحاط بزوايا مستديرة لا بشكل بيضاوي
  const bigTarget = rect ? rect.width > 300 || rect.height > 120 : false;

  return (
    <div className="fixed inset-0 z-[120] page-nour text-foreground" dir="rtl" role="dialog" aria-modal="true" aria-label="جولة تعريفية في التطبيق">
      {/* طبقة تمنع اللمس في الصفحة أثناء الجولة */}
      <div className="absolute inset-0" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()} />

      {/* تعتيم مع ثقب عند موضع العنصر */}
      {rect ? (
        <div
          aria-hidden
          className={`pointer-events-none absolute border-2 border-amber-300/80 ${bigTarget ? "rounded-2xl" : "rounded-full"}`}
          style={{
            top: rect.top - 8,
            left: rect.left - 8,
            width: rect.width + 16,
            height: rect.height + 16,
            boxShadow: "0 0 0 9999px rgba(12, 10, 9, 0.66), 0 0 22px rgba(245, 158, 11, 0.45)",
          }}
        >
          <span className={`absolute inset-0 animate-ping border-2 border-amber-300/70 ${bigTarget ? "rounded-2xl" : "rounded-full"}`} />
        </div>
      ) : (
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-stone-950/65 backdrop-blur-[1.5px]" />
      )}

      {cur && (
        <div className="absolute z-10" style={cardStyle}>
          {rect && (
            <span
              aria-hidden
              style={{ left: arrowLeft }}
              className={`absolute h-3 w-3 -translate-x-1/2 rotate-45 border-amber-200/60 bg-card ${
                placeBelow ? "-top-1.5 border-r border-t" : "-bottom-1.5 border-b border-l"
              }`}
            />
          )}
          <div className="relative overflow-hidden rounded-2xl border border-amber-300/50 bg-card p-3.5 shadow-[0_18px_50px_-16px_rgba(0,0,0,0.55)] sm:p-4">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/25 bg-amber-500/10 px-2.5 py-0.5 text-[10.5px] font-black text-amber-700 dark:text-amber-300">
                <Sparkles className="h-3 w-3 text-amber-500" />
                جولة التطبيق
                <span className="font-bold text-muted-foreground">
                  {step + 1}/{total}
                </span>
              </span>
              <button
                type="button"
                onClick={finish}
                className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10.5px] font-bold text-muted-foreground transition-colors hover:text-foreground active:scale-95"
                aria-label="إغلاق الجولة"
              >
                <X className="h-3 w-3" />
                تخطّي
              </button>
            </div>

            <h2 className="text-base font-black leading-snug text-foreground sm:text-lg">{cur.title}</h2>
            <p className="mt-1 text-[12px] font-bold leading-relaxed text-muted-foreground sm:text-[12.5px]">{cur.body}</p>

            <div className="mt-3 flex items-center gap-2">
              <button
                type="button"
                onClick={prev}
                disabled={step === 0}
                className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl border border-border/70 bg-secondary/60 px-2.5 py-2 text-[11.5px] font-black text-foreground transition-all hover:border-accent/40 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronRight className="h-3.5 w-3.5" />
                السابق
              </button>

              <div className="flex items-center gap-1" aria-hidden>
                {steps?.map((s, i) => (
                  <span
                    key={s.title}
                    className={`rounded-full transition-all duration-300 ${
                      i === step ? "h-1.5 w-4 bg-amber-500" : "h-1.5 w-1.5 bg-border"
                    }`}
                  />
                ))}
              </div>

              <button
                type="button"
                onClick={next}
                className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl bg-gradient-to-l from-amber-500 to-amber-400 px-2.5 py-2 text-[11.5px] font-black text-stone-950 shadow-sm transition-all hover:brightness-105 active:scale-[0.99]"
              >
                {step === total - 1 ? (
                  <>
                    <Check className="h-3.5 w-3.5 stroke-[3]" />
                    ابدأ
                  </>
                ) : (
                  <>
                    التالي
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </>
                )}
              </button>
            </div>

            {!rect && step > 0 && step < total - 1 && (
              <p className="mt-2 flex items-center justify-center gap-1 text-[10px] font-bold text-muted-foreground">
                <MousePointerClick className="h-3 w-3" />
                {locating ? "جارٍ تحديد العنصر…" : "هذا العنصر غير ظاهر في هذه الشاشة"}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
