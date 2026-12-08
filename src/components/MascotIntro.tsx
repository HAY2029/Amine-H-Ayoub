import { Headphones, Highlighter, BookOpenCheck, Star, Sparkles, ArrowLeft } from "lucide-react";

/**
 * شاشة أول فتح: ترسم للطفل «طريق التطبيق» في أربع محطات،
 * ثم زر واحد يفتح له الطريق إلى بقية التهيئة.
 */
const STOPS = [
  {
    icon: Headphones,
    title: "استمع بتدبّر",
    text: "المصحف كامل برواية ورش عن نافع بصوت الشيخ حاج أيوب أمين.",
    tint: "from-amber-400 to-orange-500",
  },
  {
    icon: Highlighter,
    title: "ظلّل الآية",
    text: "التظليل يمشي مع الصوت آية بآية — وتقدر تغيّر لونه وشفافيته.",
    tint: "from-emerald-400 to-teal-500",
  },
  {
    icon: BookOpenCheck,
    title: "احفظ وردك",
    text: "ورد يومي قصير، والتطبيق يفتكر موضعك في كل سورة.",
    tint: "from-sky-400 to-indigo-500",
  },
  {
    icon: Star,
    title: "اجمع النجوم",
    text: "نجوم من الاستماع تفتح لك ألعاباً وشخصيات في المملكة.",
    tint: "from-fuchsia-400 to-purple-500",
  },
];

export default function MascotIntro({ onDone }: { onDone: () => void }) {
  return (
    <div
      className="fixed inset-0 z-[110] overflow-y-auto text-stone-900"
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-label="تعريف بخطوات التطبيق"
      style={{ background: "linear-gradient(180deg,#F9AE2B 0%,#F39B1C 55%,#E8830F 100%)" }}
    >
      {/* خلفية ناعمة */}
      <div aria-hidden className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-24 -right-16 h-72 w-72 rounded-full bg-white/20 blur-3xl" />
        <div className="absolute top-1/3 -left-20 h-64 w-64 rounded-full bg-amber-200/30 blur-3xl" />
        <div className="absolute bottom-0 right-1/4 h-56 w-56 rounded-full bg-orange-600/20 blur-3xl" />
      </div>

      <div className="relative mx-auto flex min-h-full w-full max-w-md flex-col items-center justify-center px-5 pb-8 pt-10">
        <div className="text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/25 px-3 py-1 text-[11px] font-black text-stone-900 ring-1 ring-white/40 backdrop-blur-sm">
            <Sparkles className="h-3.5 w-3.5" />
            أهلاً بك يا بطل
          </span>
          <h1 className="mt-2.5 text-[26px] font-black leading-tight text-white drop-shadow-[0_2px_6px_rgba(120,53,15,0.35)]">
            هذا طريقك في التطبيق
          </h1>
          <p className="mt-1.5 text-[12.5px] font-bold leading-relaxed text-amber-50">
            أربع خطوات صغيرة تفتح لك التطبيق كلّه.
          </p>
        </div>

        {/* الطريق */}
        <div className="mt-5 w-full rounded-[26px] bg-white/95 p-4 shadow-[0_18px_45px_-18px_rgba(120,53,15,0.55)] ring-1 ring-white/60">
          <div className="relative space-y-3.5">
            <span
              aria-hidden
              className="absolute bottom-6 right-[19px] top-6 w-0 border-r-2 border-dashed border-amber-300"
            />
            {STOPS.map((s, i) => {
              const Icon = s.icon;
              return (
                <div key={s.title} className="relative flex items-start gap-3">
                  <span
                    className={`relative z-[1] flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br ${s.tint} text-white shadow-md ring-2 ring-white`}
                  >
                    <Icon className="h-[18px] w-[18px] stroke-[2.4]" />
                  </span>
                  <div className="min-w-0 pt-0.5">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] font-black text-amber-600">المحطة {i + 1}</span>
                      <h2 className="text-[13.5px] font-black leading-tight text-stone-900">{s.title}</h2>
                    </div>
                    <p className="mt-0.5 text-[11.5px] font-bold leading-relaxed text-stone-600">{s.text}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          onClick={onDone}
          className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-700 px-5 py-3.5 text-sm font-black text-white shadow-lg shadow-emerald-900/25 transition-all hover:bg-emerald-800 active:scale-[0.99]"
        >
          يلا نبدأ الطريق
          <ArrowLeft className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={onDone}
          className="mt-2.5 text-[11.5px] font-bold text-amber-50/90 underline underline-offset-4 hover:text-white"
        >
          تخطّى التعريف
        </button>
      </div>
    </div>
  );
}
