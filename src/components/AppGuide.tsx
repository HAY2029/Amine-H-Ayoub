import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { X, ChevronLeft, ChevronRight, Check, Sparkles, MousePointerClick } from "lucide-react";
import { markAppGuideSeen, setAppGuideActive } from "../utils/onboarding";

/**
 * جولة تعريفية داخل التطبيق نفسه:
 * تظهر واجهة التطبيق كما هي، ويُحاط العنصر المعني بدائرة مع شرح بجانبه.
 * الخطوات تُبنى من العناصر الظاهرة فعلاً في شريط التنقّل (وضع الأطفال/التلاوات فقط يغيّر العناصر).
 * أثناء الجولة تُفتح كل الأقسام للعرض (الألعاب والمتجر والإعدادات...) ثم تعود البوابات بعد إغلاقها.
 */

interface TourStep {
  /** العنصر المطلوب إضاءته (data-tour) — بدونه تظهر البطاقة في المنتصف فقط */
  target?: string;
  /** الصفحة التي تفتح قبل شرح هذه الخطوة */
  route?: string;
  title: string;
  body: string;
}

const INTRO_STEP: TourStep = {
  route: "/",
  title: "أهلاً بك في تطبيق القرآن للأطفال",
  body: "تطبيق واحد يجمع: المصحف كاملاً برواية ورش عن نافع بصوت الشيخ حاج أيوب أمين، والتظليل الذي يتحرّك مع الصوت آية بآية، وملفّ مستقل لكل طفل فيه ورده اليومي ونجومه وألعابه.\nسنمرّ معاً على كل أقسام التطبيق: التلاوات، المصحف، الألعاب، المتجر، لوحة الوالدين، والإعدادات. تقدر تتنقّل بزرّي «التالي» و«السابق»، وتتخطّى الجولة في أي وقت.",
};

// خطوات الشاشة الأولى
const HOME_STEPS: TourStep[] = [
  {
    route: "/",
    target: "home-search",
    title: "ابحث عن السورة",
    body: "اكتب اسم السورة أو جزءاً منه ليظهر لك فوراً، بدل التنزيل في القائمة الطويلة. البحث يشمل الأسماء كما نعرفها: «الكهف»، «يس»، «الملك»…",
  },
  {
    route: "/",
    target: "home-shuffle",
    title: "ترتيب عشوائي",
    body: "زر واحد يخلط ترتيب السور لتسمع سوراً مختلفة كل مرة، واضغطه مرة أخرى للرجوع إلى ترتيب المصحف. مناسب للجلسات القصيرة وللتشويق.",
  },
  {
    route: "/",
    target: "home-list",
    title: "قائمة السور",
    body: "اضغط أي سورة ليبدأ تشغيلها، والمشغّل يبقى معك أثناء التنقّل. التطبيق يتذكّر موضعك في كل سورة، فلو رجعت لها بعد يوم تُكمل من حيث توقّفت — وتقدر تبدأ من الأول بالضغط مطوّلاً أو من زر إعادة التشغيل.",
  },
  {
    route: "/",
    title: "أزرار التشغيل",
    body: "زر ▶ الكبير يشغّل التلاوة أو يوقفها. زر ⏭ التالي للسورة التالية و⏮ السابق للسورة السابقة. شريط الصوت يتحكّم بالصوت، وزر التكرار يعيد الآية أو السورة لتثبيت الحفظ.",
  },
  {
    route: "/",
    title: "تحميل السور بدون إنترنت",
    body: "لكل سورة زر «تحميل» بضغطة واحدة، وزر «تحميل الكل» يحمّل كل السور من الفاتحة إلى الناس. بعد التحميل تعمل التلاوة بدون إنترنت.",
  },
];

// خطوات الأقسام: كل خطوة تفتح صفحتها وتعرض شرحها
const SECTION_STEPS: TourStep[] = [
  {
    route: "/audio",
    title: "التلاوات",
    body: "المصحف كامل برواية ورش عن نافع بصوت الشيخ حاج أيوب أمين. اختر السورة ثم شغّل، والمشغّل يبقى معك أثناء التنقّل بين الصفحات.",
  },
  {
    route: "/mushaf",
    title: "المصحف والتظليل",
    body: "صفحات المصحف كاملة، والتظليل يتحرّك تلقائياً مع الصوت آية بآية. تقدر تكبّر الصفحة وتتنقّل بالسحب، وتغيّر لون التظليل أو شفافيته من الإعدادات.",
  },
  {
    route: "/games",
    title: "تحديات والألعاب",
    body: "ألعاب قرآنية تُثبّت الحفظ وتُفتح بعد إنجاز الورد اليومي. اجمع النجوم من الألعاب والقراءة لتفتح الشخصيات والإطارات.",
  },
  {
    route: "/shop",
    title: "المتجر",
    body: "من هنا تفتح الشخصيات والإطارات لطفلك بالنجوم التي جمعها من الورد والاختبارات — كل شيء داخل المتجر بالنجوم فقط.",
  },
  {
    route: "/parent",
    title: "لوحة الوالدين",
    body: "من هنا تتابع كل طفل على حدة: الورد اليومي، دقائق الاستماع، التقدّم في الحفظ، والنجوم، وتحدّد وقت الورد ووقت اللعب.",
  },
  {
    route: "/settings",
    title: "الإعدادات والحماية",
    body: "المظهر الليلي، رمز PIN لحماية وضع الأطفال، التظليل، النسخ الاحتياطي، والعمل بدون إنترنت — كل شيء تتحكّم فيه من هنا.",
  },
  {
    route: "/settings",
    title: "الودجت على الهاتف",
    body: "على الهاتف فقط: اختر شكل الودجت من 6 أشكال وحجمه من 3×3 أو 4×3 وغيرها، ثم أضفه من الشاشة الرئيسية كما يظهر في نافذة «طريقة إضافة الودجت».",
  },
  {
    route: "/settings",
    title: "زر شرح التطبيق",
    body: "من أعلى صفحة الإعدادات تقدر تعيد هذه الجولة في أي وقت بالضغط على زر «شرح التطبيق».",
  },
];

// جولة خاصة بساحة الألعاب: كل زر له شرحه
const GAME_TOUR_STEPS: TourStep[] = [
  {
    route: "/games",
    title: "أهلاً بك في ساحة ألعاب الأبطال 🎮",
    body: "هذه الساحة فيها ألعاب قرآنية ممتعة تُثبّت الحفظ وتُربح منها النجوم. كل زر هنا له شرح واضح، وهذا شرح لكل زر بالترتيب.",
  },
  {
    route: "/games",
    target: "games-guide",
    title: "زر دليل الألعاب ❓",
    body: "يضغط الطفل عليه في أي وقت ليجد الشرح الكامل: كيف يلعب خطوة بخطوة، شرح كل لعبة، وشرح كل زر في الساحة. الدليل مقسّم لتبويبات ملوّنة ومحمّسة.",
  },
  {
    route: "/games",
    target: "games-random",
    title: "زر تحدٍّ عشوائي الآن 🎲",
    body: "يختار لعبة متاحة عشوائياً ويبدأها فوراً مع مؤثرات الحماس — مفيد عندما يحب الطفل التنويع وعدم الاختيار الطويل.",
  },
  {
    route: "/games",
    target: "games-sound",
    title: "زر صوت الألعاب 🔊",
    body: "يفتح لوحة الصوت: تشغيل أو إيقاف المؤثرات، صوت التشجيع، مستوى الصوت، وتجربة كل مؤثر بضغطة — حتى يختار الطفل الصوت الذي يحبه.",
  },
  {
    route: "/games",
    target: "games-wheel",
    title: "زر عجلة البركة 🎡",
    body: "عجلة يومية تمنح الطفل مكافأة (نجوم أو أكثر).\nتظهر عليها كلمة «جاهزة» عندما يحين وقت الدوران، وتدور مرة واحدة كل يوم.",
  },
  {
    route: "/games",
    target: "games-badges",
    title: "زر الأوسمة والإنجازات 🏅",
    body: "يعرض الأوسمة التي جمعها الطفل من قراءته وألعابه ومداومته اليومية.",
  },
  {
    route: "/games",
    target: "games-certificate",
    title: "زر شهادة التقدم 🏆",
    body: "يعرض شهادة حماسية باسم الطفل وصورته الحقيقية ونجومه، ويمكن تصديرها صورة أو مشاركتها مع الأهل.",
  },
  {
    route: "/games",
    target: "games-parent",
    title: "زر إعدادات ولي الأمر ⚙️",
    body: "يفتح إعدادات ولي الأمر بعد رمز PIN: وقت الورد، وقت اللعب، السورة الحالية، والألعاب المسموحة.",
  },
  {
    route: "/games",
    title: "بطاقات الألعاب وفئاتها 🎴",
    body: "كل بطاقة لعبة: اضغطها لبدء اللعبة.\nإن كانت مقفلة يظهر سبب القفل، وإن كانت مدفوعة تُفتح بالنجوم. التبويبات أعلاه تصفّي الألعاب حسب الفئة، وزر «سورة التحدي» يغيّر السورة التي تُبنى عليها الأسئلة.",
  },
  {
    route: "/games",
    target: "games-exit",
    title: "زر إلى تلاوات القرآن 🎧",
    body: "ينقل الطفل إلى التلاوات للاستماع والقراءة — وهي الطريق الأفضل لربح النجوم الحقيقية.",
  },
];

const OUTRO_STEP: TourStep = {
  route: "/",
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

const MARGIN = 12;
const GAP = 14;

export default function AppGuide({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [steps, setSteps] = useState<TourStep[] | null>(null);
  const [step, setStep] = useState(0);
  const [rect, setRect] = useState<Box | null>(null);
  const [locating, setLocating] = useState(false);
  const [vp, setVp] = useState(() => ({
    w: typeof window !== "undefined" ? window.innerWidth : 1024,
    h: typeof window !== "undefined" ? window.innerHeight : 800,
  }));
  const cardRef = useRef<HTMLDivElement>(null);
  const [cardH, setCardH] = useState(200);

  const total = steps?.length ?? 0;
  const cur = steps?.[step];

  // أثناء الجولة: يُفتح كل قسم للعرض فقط، وتعود البوابات فور إغلاق الجولة
  useEffect(() => {
    setAppGuideActive(true);
    return () => setAppGuideActive(false);
  }, []);

  // متابعة مقاس الشاشة (الهاتف: شريط العنوان والدوران)
  useEffect(() => {
    const onResize = () => setVp({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener("resize", onResize);
    window.addEventListener("orientationchange", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("orientationchange", onResize);
    };
  }, []);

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

  // الجولة كاملة دائماً: الشاشة الأولى + كل الأقسام
  useEffect(() => {
    setSteps([INTRO_STEP, ...HOME_STEPS, ...SECTION_STEPS, ...GAME_TOUR_STEPS, OUTRO_STEP]);
  }, []);

  // فتح صفحة الخطوة الحالية تلقائياً قبل عرضها
  useEffect(() => {
    if (cur?.route && location.pathname !== cur.route) {
      navigate(cur.route);
    }
  }, [cur, location.pathname, navigate]);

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
      if (Date.now() - started < 5000) {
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
  }, [cur, vp.w, vp.h]);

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

  // قياس الارتفاع الطبيعي للبطاقة حتى لا تخرج عن الشاشة على الهاتف
  useLayoutEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    const h = Math.ceil(el.scrollHeight) + 8;
    if (h > 0 && Math.abs(h - cardH) > 2) setCardH(h);
  });

  const vw = vp.w;
  const vh = vp.h;
  const cardW = Math.max(220, Math.min(360, vw - MARGIN * 2));
  const fullH = Math.min(cardH, vh - MARGIN * 2);

  // المساحة المتاحة تحت العنصر المضاء وفوقه
  const spaceBelow = rect ? vh - (rect.top + rect.height) - GAP - MARGIN : 0;
  const spaceAbove = rect ? rect.top - GAP - MARGIN : 0;
  let placeBelow = true;
  if (rect) {
    if (spaceBelow >= fullH) placeBelow = true;
    else if (spaceAbove >= fullH) placeBelow = false;
    else placeBelow = spaceBelow >= spaceAbove;
  }
  const avail = rect ? (placeBelow ? spaceBelow : spaceAbove) : vh - MARGIN * 2;
  // البطاقة تبقى داخل الشاشة دائماً؛ إن ضاقت المساحة تمرّر محتواها داخلياً
  const maxCardH = Math.max(140, Math.min(vh - MARGIN * 2, avail));
  const usedH = Math.min(cardH, maxCardH);

  let cardTop = Math.round((vh - usedH) / 2);
  if (rect) {
    cardTop = placeBelow ? rect.top + rect.height + GAP : rect.top - GAP - usedH;
    cardTop = Math.min(Math.max(MARGIN, cardTop), Math.max(MARGIN, vh - MARGIN - usedH));
  }
  const cardLeft = rect
    ? Math.round(Math.min(Math.max(MARGIN, rect.left + rect.width / 2 - cardW / 2), Math.max(MARGIN, vw - cardW - MARGIN)))
    : Math.round((vw - cardW) / 2);

  const cardStyle: CSSProperties = {
    width: cardW,
    left: cardLeft,
    top: cardTop,
  };

  // السهم يشير إلى منتصف العنصر لا إلى منتصف البطاقة
  const arrowLeft = rect
    ? Math.round(Math.min(Math.max(18, rect.left + rect.width / 2 - cardLeft), cardW - 18))
    : cardW / 2;
  // العناصر الكبيرة (مثل قائمة السور) تُحاط بزوايا مستديرة لا بشكل بيضاوي
  const bigTarget = rect ? rect.width > 300 || rect.height > 120 : false;

  return (
    <div className="fixed inset-0 z-[120] text-foreground" dir="rtl" role="dialog" aria-modal="true" aria-label="جولة تعريفية في التطبيق">
      {/* طبقة تمنع اللمس والتمرير في الصفحة أثناء الجولة */}
      <div
        className="absolute inset-0"
        style={{ touchAction: "none" }}
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
      />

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
          <div
            ref={cardRef}
            className="relative overflow-y-auto overscroll-contain rounded-2xl border-2 border-amber-300/70 bg-card p-3.5 shadow-[0_18px_50px_-16px_rgba(0,0,0,0.55)] sm:p-4"
            style={{ maxHeight: maxCardH }}
          >
            <span aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-1.5 bg-gradient-to-l from-amber-400 via-rose-500 to-violet-500" />
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-gradient-to-l from-amber-500/15 to-rose-500/10 px-2.5 py-1 text-[10.5px] font-black text-amber-700 dark:text-amber-300">
                <Sparkles className="h-3 w-3 text-amber-500 arena-twinkle" />
                جولة التطبيق الحماسية
                <span className="font-bold text-muted-foreground">
                  {step + 1}/{total}
                </span>
              </span>
              <button
                type="button"
                onClick={finish}
                className="inline-flex min-h-[32px] touch-manipulation items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold text-muted-foreground transition-colors hover:text-foreground active:scale-95"
                aria-label="إغلاق الجولة"
              >
                <X className="h-3.5 w-3.5" />
                تخطّي
              </button>
            </div>

            <h2 className="text-[15px] font-black leading-snug text-foreground sm:text-lg">{cur.title}</h2>
            <p className="mt-1 text-[12px] font-bold leading-relaxed text-muted-foreground sm:text-[12.5px]">{cur.body}</p>
            <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-secondary" aria-hidden>
              <div
                className="h-full rounded-full bg-gradient-to-l from-amber-400 via-rose-500 to-violet-500 transition-all duration-500"
                style={{ width: `${Math.round(((step + 1) / Math.max(1, total)) * 100)}%` }}
              />
            </div>

            <div className="mt-3 flex items-center gap-2">
              <button
                type="button"
                onClick={prev}
                disabled={step === 0}
                className="inline-flex min-h-[42px] flex-1 touch-manipulation items-center justify-center gap-1 rounded-xl border border-border/70 bg-secondary/60 px-2.5 py-2 text-xs font-black text-foreground transition-all hover:border-accent/40 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40 sm:text-[11.5px]"
              >
                <ChevronRight className="h-3.5 w-3.5" />
                السابق
              </button>
              <button
                type="button"
                onClick={next}
                className="inline-flex min-h-[42px] flex-1 touch-manipulation items-center justify-center gap-1 rounded-xl bg-gradient-to-l from-amber-500 to-amber-400 px-2.5 py-2 text-xs font-black text-stone-950 shadow-sm transition-all hover:brightness-105 active:scale-[0.99] sm:text-[11.5px]"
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
