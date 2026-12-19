import { useMemo, useState } from "react";
import { X, Sparkles, Gamepad2, PlayCircle, MousePointerClick, Trophy } from "lucide-react";
import { getGameCatalog, type GameEngine } from "../data/gameCatalog";

/** شرح كل محرّك لعبة: كيف تُلعب وما هدفها. */
const ENGINE_HOWTO: Record<GameEngine, { emoji: string; how: string }> = {
  order: { emoji: "📜", how: "رتّب آيات السورة بالترتيب الصحيح. اضغط الآية التي تلي الآية المطلوبة لتكمل العقد." },
  memory: { emoji: "🃏", how: "اقلب بطاقتين وابحث عن التطابق بين السور أو الآيات. كل تطابق صحيح يمنحك نقاطاً." },
  memory_meaning: { emoji: "💡", how: "طابق بين الكلمة أو الآية ومعناها الصحيح." },
  which: { emoji: "❓", how: "اقرأ السؤال واختر الإجابة الصحيحة من الخيارات." },
  quiz: { emoji: "🧠", how: "أجب عن أسئلة قرآنية متنوعة واجمع النقاط." },
  server_quiz: { emoji: "🏅", how: "أسئلة قرآنية من بنك الأسئلة: اختر الإجابة الصحيحة واجمع النجوم." },
  count: { emoji: "🔢", how: "عدّ الآيات أو العناصر المطلوبة واختر الرقم الصحيح." },
  nextayah: { emoji: "➡️", how: "اقرأ الآية ثم اختر الآية التي تليها مباشرة في السورة." },
  prevayah: { emoji: "⬅️", how: "اقرأ الآية ثم اختر الآية التي تسبقها مباشرة في السورة." },
  whichsurah: { emoji: "📖", how: "اقرأ الآية واختر السورة التي تنتمي إليها." },
  missingword: { emoji: "🧩", how: "اقرأ الآية الناقصة واختر الكلمة الصحيحة لإكمالها." },
  surahaudio: { emoji: "🎧", how: "استمع إلى التلاوة ثم اختر السورة أو الآية التي سمعتها." },
  ayahsurah: { emoji: "🔎", how: "حدّد السورة التي تحتوي الآية المعروضة." },
  ayahorder: { emoji: "🗂️", how: "رتّب الآيات المعطاة حسب ترتيبها في السورة." },
  ayahlonger: { emoji: "⚖️", how: "قارن بين آيتين واختر الأطول." },
  surahorder: { emoji: "🪜", how: "رتّب السور حسب ترتيبها في المصحف من الفاتحة إلى الناس." },
  surahnum: { emoji: "#️⃣", how: "اختر رقم السورة الصحيح." },
  remote: { emoji: "🌐", how: "لعبة خارجية تُفتح داخل إطار التطبيق: اتبع تعليمات اللعبة الظاهرة وارجع بزر الرجوع." },
  detective: { emoji: "🕵️", how: "اقرأ الأدلة والأسئلة واكتشف الإجابة الصحيحة قبل انتهاء الوقت." },
  wordbuilder: { emoji: "🔤", how: "رتّب الكلمات أو الحروف لتكوين الآية الصحيحة." },
  ayahmath: { emoji: "🧮", how: "أجب عن أسئلة حسابية متعلقة بأرقام الآيات والسور." },
  listenkids: { emoji: "👂", how: "استمع جيداً للآية ثم اختر الكلمة أو الإجابة التي سمعتها." },
  makkimadani: { emoji: "🕌", how: "صنّف السورة أو الآية: مكية أم مدنية؟" },
  oddword: { emoji: "🔍", how: "ابحث عن الكلمة المختلفة أو الدخيلة بين الكلمات المعروضة." },
  orchard: { emoji: "🌳", how: "اسقِ شجرة القرآن بإجاباتك الصحيحة لتنمو وتثمر." },
  values: { emoji: "💎", how: "اختر القيمة أو الخلق القرآني الصحيح من بين الخيارات." },
  heartvalues: { emoji: "❤️", how: "أجب عن مواقف تربوية واختر التصرف الصحيح بأسلوب قرآني." },
  surahopen: { emoji: "🔑", how: "اكتشف السورة أو الآية من أولها أو من مفتاحها." },
  ayahfinal: { emoji: "🪶", how: "اختر خاتمة الآية الصحيحة من الخيارات." },
};

const STEPS = [
  { emoji: "📚", title: "١. اقرأ واسمع أولاً", text: "أكمل وردك اليومي من التلاوات والمصحف. القراءة والاستماع يفتحان الألعاب ويمنحانك نجوماً أكثر." },
  { emoji: "📖", title: "٢. اختر سورتك", text: "اضغط زر السورة أعلى الساحة لتغيير السورة التي تُبنى عليها أسئلة الألعاب." },
  { emoji: "🎮", title: "٣. اختر لعبتك", text: "اختر فئة التحدي ثم اضغط بطاقة اللعبة، أو اضغط «تحدٍّ عشوائي الآن» ليختار لك التطبيق لعبة ممتعة." },
  { emoji: "⚡", title: "٤. أجب بحماس", text: "لكل إجابة صحيحة مؤثر صوتي وعبارة تشجيع فورية، والإجابة الخاطئة تتبعها عبارة لطيفة تحفّزك على المحاولة." },
  { emoji: "⭐", title: "٥. اجمع النجوم", text: "كل لعبة تربح فيها نجوماً. النجوم تُفتح بها الألعاب المدفوعة من ساحة الألعاب، وتشتري بها الشخصيات من المتجر." },
  { emoji: "🔊", title: "٦. تحكّم بالصوت", text: "زر السماعة أعلى الساحة يفتح لوحة صوت الألعاب: تشغيل/إيقاف المؤثرات، صوت التشجيع، ومستوى الصوت." },
  { emoji: "🏆", title: "٧. احتفل بإنجازك", text: "بعد كل لعبة اجمع النجوم، وافتح «شهادة التقدم» لتصدّر شهادة حماسية باسمك وصورتك ونجومك." },
  { emoji: "⏳", title: "٨. وقت اللعب والدراسة", text: "التطبيق يحسب وقت دراستك ووقت لعبك حسب ما حدّده ولي الأمر، وتظهر لك النافذة المتبقية أعلى الساحة." },
];

const BUTTONS: { emoji: string; title: string; text: string }[] = [
  { emoji: "↩️", title: "الرجوع / الخروج", text: "يرجعك من اللعبة إلى قائمة الألعاب، أو يخرج بك من ساحة الألعاب إلى التلاوات." },
  { emoji: "❓", title: "دليل الألعاب", text: "يفتح هذه الشاشة: طريقة اللعب، شرح كل لعبة، وشرح كل زر." },
  { emoji: "🔊", title: "صوت الألعاب", text: "يفتح لوحة التحكم بالصوت: المؤثرات، صوت التشجيع، مستوى الصوت، وتجربة كل مؤثر." },
  { emoji: "🎡", title: "عجلة البركة", text: "عجلة يومية تمنحك نجومًا أو مكافآت. تظهر شارة «جاهزة» عندما يحين وقت دورانها." },
  { emoji: "👤", title: "تبديل الحساب", text: "ينقلك لاختيار حساب طفل آخر حتى يلعب كل طفل بنجومه وورده الخاص." },
  { emoji: "🏅", title: "الأوسمة والإنجازات", text: "يعرض الأوسمة التي حصل عليها الطفل وإنجازاته في الحفظ والمداومة." },
  { emoji: "⚙️", title: "إعدادات ولي الأمر", text: "يفتح إعدادات ولي الأمر بعد رمز PIN: وقت الورد، وقت اللعب، السورة، والمحتوى." },
  { emoji: "🏆", title: "شهادة التقدم", text: "يعرض معاينة شهادة حماسية باسم الطفل وصورته ونجومه، وتصدّرها صورة PNG أو تشاركها." },
  { emoji: "⭐", title: "رصيد النجوم", text: "يعرض عدد النجوم التي جمعها الطفل من القراءة والألعاب." },
  { emoji: "🎲", title: "تحدٍّ عشوائي الآن", text: "يختار لك لعبة عشوائية متاحة ويبدأها فوراً مع مؤثرات الحماس." },
  { emoji: "🗂️", title: "فئات التحدي", text: "تصفية الألعاب حسب النوع: ترتيب، حفظ، سور، معاني، وغيرها، مع عدد الألعاب في كل فئة." },
  { emoji: "📖", title: "سورة التحدي", text: "يغيّر السورة التي تُؤخذ منها أسئلة الألعاب." },
  { emoji: "🎴", title: "بطاقة اللعبة", text: "اضغط البطاقة لفتح اللعبة. إن كانت مقفلة يظهر سبب القفل، وإن كانت مدفوعة تظهر نافذة فتحها بالنجوم." },
  { emoji: "🎧", title: "إلى تلاوات القرآن", text: "زر أسفل الساحة ينقلك إلى التلاوات للاستماع والقراءة وربح المزيد من النجوم." },
];

/** دليل شامل ومحمّس لساحة الألعاب: طريقة اللعب + شرح كل لعبة + شرح كل زر. */
export default function GamesGuideModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [tab, setTab] = useState<"steps" | "games" | "buttons">("steps");
  const games = useMemo(() => (open ? getGameCatalog() : []), [open]);
  if (!open) return null;

  const tabs = [
    { id: "steps" as const, label: "كيف تلعب؟", icon: PlayCircle },
    { id: "games" as const, label: `الألعاب (${games.length})`, icon: Gamepad2 },
    { id: "buttons" as const, label: "شرح الأزرار", icon: MousePointerClick },
  ];

  return (
    <div
      className="fixed inset-0 z-[140] flex items-end sm:items-center justify-center bg-background/75 backdrop-blur-sm p-3 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="دليل الألعاب"
    >
      <div
        className="arena-sound-panel card-nour relative w-full max-w-lg max-h-[90vh] overflow-hidden rounded-[2rem] border-2 border-amber-400/45 bg-card shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* رأس حماسي متدرّج */}
        <div className="relative overflow-hidden bg-gradient-to-l from-amber-500 via-rose-500 to-violet-600 px-4 py-4 text-white shrink-0">
          <span aria-hidden className="pointer-events-none absolute -top-12 -left-10 h-36 w-36 rounded-full bg-amber-200/30 blur-2xl" />
          <span aria-hidden className="pointer-events-none absolute -bottom-14 right-4 h-32 w-32 rounded-full bg-sky-300/25 blur-2xl" />
          <Sprites />
          <div className="relative flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="arena-hype-pulse w-11 h-11 rounded-2xl bg-white/20 border border-white/35 flex items-center justify-center shadow-lg text-2xl">
                🎮
              </span>
              <div>
                <h2 className="font-black text-lg leading-tight inline-flex items-center gap-1.5">
                  <Trophy className="w-4 h-4 text-amber-200" /> دليل ساحة الأبطال
                </h2>
                <p className="text-[11px] font-bold text-white/85">كل شيء مشروح: طريقة اللعب، الألعاب، وكل زر</p>
              </div>
            </div>
            <button
              onClick={onClose}
              aria-label="إغلاق الدليل"
              title="إغلاق الدليل"
              className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 border border-white/30 flex items-center justify-center active:scale-95 transition-all shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* تبويبات */}
          <div className="relative mt-3 grid grid-cols-3 gap-1.5">
            {tabs.map((t) => {
              const Icon = t.icon;
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  onClick={() => setTab(t.id)}
                  title={t.label}
                  className={`flex items-center justify-center gap-1 rounded-xl px-2 py-2 text-[11px] sm:text-xs font-black transition-all active:scale-95 border ${active ? "bg-white text-stone-900 border-white shadow-md" : "bg-white/15 text-white border-white/25 hover:bg-white/25"}`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{t.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="p-3.5 sm:p-4 space-y-2.5 overflow-y-auto">
          {tab === "steps" && (
            <div className="space-y-2.5">
              {STEPS.map((s, i) => (
                <div
                  key={s.title}
                  className="flex gap-2.5 rounded-2xl border border-border bg-gradient-to-l from-amber-500/5 via-card to-emerald-500/5 p-3 hover:border-amber-400/50 transition-colors"
                >
                  <span className="w-10 h-10 rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-white flex items-center justify-center text-lg shrink-0 shadow-md" style={{ animationDelay: `${i * 80}ms` }}>
                    {s.emoji}
                  </span>
                  <div className="min-w-0">
                    <p className="font-black text-sm text-foreground flex items-center gap-1">
                      {s.title}
                      {i === 0 && <Sparkles className="w-3.5 h-3.5 text-amber-500 arena-twinkle" />}
                    </p>
                    <p className="text-[12px] font-bold leading-relaxed text-muted-foreground mt-0.5">{s.text}</p>
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === "games" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {games.map((g) => {
                const info = ENGINE_HOWTO[g.engine] ?? { emoji: "🎯", how: "اتبع التعليمات داخل اللعبة وأجب بأفضل ما تستطيع لتربح النجوم." };
                return (
                  <div key={g.id} className="rounded-2xl border border-border bg-card p-3 hover:border-indigo-400/60 hover:shadow-md transition-all">
                    <div className="flex items-center gap-2">
                      <span className="w-9 h-9 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 flex items-center justify-center text-lg shrink-0">{info.emoji}</span>
                      <div className="min-w-0">
                        <p className="font-black text-[13px] text-foreground truncate">{g.title}</p>
                        <p className="text-[10px] font-bold text-amber-600 dark:text-amber-400">
                          {g.cost > 0 ? `تُفتح بـ ${g.cost} نجمة` : "مجانية"} • من ${g.ageMin} سنوات
                        </p>
                      </div>
                    </div>
                    <p className="mt-1.5 text-[11.5px] font-bold leading-relaxed text-muted-foreground">{g.desc || info.how}</p>
                  </div>
                );
              })}
            </div>
          )}

          {tab === "buttons" && (
            <div className="space-y-2">
              {BUTTONS.map((b) => (
                <div key={b.title} className="flex items-start gap-2.5 rounded-xl border border-border bg-secondary/30 p-2.5 hover:border-emerald-400/50 transition-colors">
                  <span className="w-8 h-8 rounded-lg bg-card border border-border flex items-center justify-center text-base shrink-0">{b.emoji}</span>
                  <div className="min-w-0">
                    <p className="font-black text-[12.5px] text-foreground">{b.title}</p>
                    <p className="text-[11.5px] font-bold leading-relaxed text-muted-foreground">{b.text}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="p-3 pt-2 border-t border-border/70 bg-secondary/20 shrink-0">
          <button
            onClick={onClose}
            className="w-full rounded-2xl bg-gradient-to-l from-amber-500 via-orange-500 to-rose-500 text-white font-black py-2.5 flex items-center justify-center gap-2 shadow-md hover:brightness-110 active:scale-[0.98] transition-all"
          >
            <Sparkles className="w-4 h-4" /> فهمت، هيا نلعب بحماس!
          </button>
        </div>
      </div>
    </div>
  );
}

function Sprites() {
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0 opacity-60">
      <span className="arena-twinkle absolute top-2 right-8 text-sm">✨</span>
      <span className="arena-twinkle absolute bottom-3 left-6 text-sm" style={{ animationDelay: "0.8s" }}>⭐</span>
      <span className="arena-twinkle absolute top-8 left-1/2 text-xs" style={{ animationDelay: "1.4s" }}>🌟</span>
    </span>
  );
}
