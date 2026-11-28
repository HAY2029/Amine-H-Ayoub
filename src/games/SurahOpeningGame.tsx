import { useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, CheckCircle2, KeyRound, Lightbulb, RefreshCw, Sparkles, Star, Trophy, XCircle } from "lucide-react";
import { addCoins, formatCoins, getCoins } from "../data/kidsProfile";
import type { GameDef } from "../data/gameCatalog";
import { ensureCorpus, normalizeArabic, type SurahText } from "../data/quranText";
import { playCardFlipSfx, playMatchSuccessSfx, playMismatchSfx, playVictoryFanfareSfx, playStarCollectSfx } from "../utils/gameSfx";
import { GameCelebrationBurst, VictoryConfettiRain, VictoryTrophyBadge } from "../components/GameAnimations";

/**
 * «مفتاح السورة» — الآية الأولى
 *
 * الفكرة العميقة: أوّل آية في السورة ليست مجرّد بداية، بل **مفتاحها**؛
 * منها يُفهم مقصد السورة: النبأ يبدأ بسؤال المُنكرين، والعلق بأمر «اقرأ»،
 * والكوثر ببشارة النهر. من عرف مفاتيح السور عرف كيف يفتح صندوقها.
 *
 * في كل جولة: اسم السورة + لمحة عن مقصدها، وعلى الطفل أن يختار آيتها الأولى
 * من بين أربع افتتاحيات لسور مختلفة — ثم يقرأ المعنى كاملًا ويسمعه.
 */

interface SurahOpeningGameProps {
  def: GameDef;
  minSurah?: number;
  onBack?: () => void;
}

interface Opening {
  app: number;
  name: string;
  first: string;
  meaning: string;
}

interface Round {
  target: Opening;
  options: string[];
}

const ROUNDS = 8;

/** لمحة عن مقصد كل سورة من سور التطبيق — تُعرض كتلميح قبل الاختيار. */
const SURAH_MEANING: Record<string, string> = {
  "الفاتحة": "أمّ الكتاب: دعاء العبد وربّه في سبع آيات، تُقرأ في كل صلاة.",
  "الناس": "الاستعاذة بربّ الناس وملكهم من شرّ الوسواس الخنّاس.",
  "الفلق": "الاستعاذة بربّ الفلق من شرّ ما خلق، ومن شرّ الحاسد والساحر.",
  "الإخلاص": "توحيد الله ووحدانيّته في ثلاث آيات تعدل ثلث القرآن.",
  "المسد": "عاقبة أبي لهب وزوجته اللذين آذيا النبي ﷺ.",
  "النصر": "بشارة الفتح ودخول الناس في دين الله أفواجًا.",
  "الكافرون": "البراءة من الشرك وإعلان العبادة لله وحده.",
  "الكوثر": "بشارة النبي ﷺ بالكوثر نهرًا في الجنة، وأمره بالصلاة والنحر.",
  "الماعون": "صفة المكذّب بالدين: يدعّ اليتيم ويمنع العون.",
  "قريش": "نعمة الأمن والرزق على قريش، ودعوتها لعبادة ربّ البيت.",
  "الفيل": "حماية الله بيته الحرام من أصحاب الفيل وجيشهم.",
  "الهمزة": "تحذير الهمّازين اللمّازين المتكبّرين الجمعين للمال.",
  "العصر": "قسم بالزمن وبيان طريق النجاة: إيمان وعمل وصبر على الحق.",
  "التكاثر": "ذمّ الانشغال بالتكاثر بالدنيا حتى زيارة المقابر.",
  "القارعة": "مشهد يوم القيامة وأهواله وموازين الأعمال.",
  "العاديات": "قسم بالخيل العادية وبيان جحود الإنسان وكفرانه.",
  "الزلزلة": "زلزلة الأرض وموازين الأعمال، فمن يعمل مثقال ذرة يره.",
  "البينة": "بيان الحجّة والفرقان بين أهل الإيمان وأهل الكفر.",
  "القدر": "فضل ليلة القدر ونزول القرآن فيها.",
  "العلق": "أوّل ما نزل من القرآن: «اقرأ باسم ربك الذي خلق».",
  "التين": "كرامة الإنسان في أحسن تقويم، ومسؤولية الإيمان والعمل.",
  "الشرح": "بشارة اليسر مع العسر ورفع الذكر للنبي ﷺ.",
  "الضحى": "مواساة النبي ﷺ ووعد الله له بالعطاء والرضا.",
  "الليل": "جزاء المعطي المتّقي، وخسارة البخيل المكذّب.",
  "الشمس": "قسم بمخلوقات الله، وفلاح من زكّى نفسه وخسارة من دسّاها.",
  "البلد": "كرامة مكة، وتكاليف الطريق الصاعد: فكّ الرقب والإطعام.",
  "الفجر": "مصير الطغاة كعاد وثمود، وطمأنينة النفس المطمئنّة.",
  "الغاشية": "أهوال الغاشية ونعيم المؤمنين في الجنة.",
  "الأعلى": "تنزيه الله العلي، وتزكية النفس وذكر الآخرة.",
  "الطارق": "قسم بالنجم الثاقب، وبيان قدرة الله على البعث.",
  "البروج": "أصحاب الأخدود وثبات الإيمان أمام الظلم.",
  "الإنشقاق": "انشقاق السماء ومسار كل إنسان إلى ربّه.",
  "المطففين": "تحذير من نقص المكيال والميزان في البيع والشراء.",
  "الإنفطار": "انفطار السماء، وبيان كرامة الإنسان وما يكتبه الحفظة.",
  "التكوير": "تكوير الشمس وأهوال القيامة، وبيان رسالة القرآن.",
  "عبس": "عتاب في شأن الأعمى، وبيان فضل الفقير على الغنيّ.",
  "النازعات": "قسم بالملائكة النازعة، ومشهد القيامة وطغيان فرعون.",
  "النبأ": "النبأ العظيم: البعث، ودلائل قدرة الله في الكون.",
};

const shuffle = <T,>(items: T[]): T[] => {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};

const buildOpenings = (corpus: SurahText[], minSurah: number): Opening[] => {
  const from = Math.max(1, minSurah || 1);
  const pool = corpus.filter((s) => s.app >= from && s.ayahs.length > 0);
  const source = pool.length >= 6 ? pool : corpus.filter((s) => s.ayahs.length > 0);
  return source.map((s) => ({
    app: s.app,
    name: s.name,
    first: (s.ayahs[0]?.text || "").trim(),
    meaning: SURAH_MEANING[s.name] || "من سور القرآن الكريم التي نتعلّمها.",
  })).filter((o) => o.first.length > 0);
};

const buildRounds = (openings: Opening[], count: number): Round[] => {
  const picked = shuffle(openings).slice(0, Math.min(count, openings.length));
  return picked.map((target) => {
    const distractors: string[] = [];
    const seen = new Set([normalizeArabic(target.first)]);
    for (const other of shuffle(openings)) {
      if (distractors.length >= 3) break;
      const key = normalizeArabic(other.first);
      if (seen.has(key)) continue;
      seen.add(key);
      distractors.push(other.first);
    }
    return { target, options: shuffle([target.first, ...distractors]) };
  });
};

export default function SurahOpeningGame({ def, minSurah = 1 }: SurahOpeningGameProps) {
  const [corpus, setCorpus] = useState<SurahText[]>([]);
  const [rounds, setRounds] = useState<Round[]>([]);
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [coins, setCoins] = useState(getCoins);
  const [loading, setLoading] = useState(true);
  const [burstKey, setBurstKey] = useState(0);
  const [lastBonus, setLastBonus] = useState(2);
  const finishedAudio = useRef(false);

  const finished = rounds.length > 0 && index >= rounds.length;

  useEffect(() => {
    let alive = true;
    ensureCorpus().then((data) => {
      if (!alive) return;
      setCorpus(data);
      setRounds(buildRounds(buildOpenings(data, minSurah), ROUNDS));
      setLoading(false);
    });
    return () => { alive = false; };
  }, [minSurah]);

  useEffect(() => {
    if (finished && !finishedAudio.current) {
      finishedAudio.current = true;
      playVictoryFanfareSfx();
    }
  }, [finished]);

  const current = rounds[index];
  const answered = picked !== null;
  const isCorrect = answered && current ? picked === current.target.first : false;
  const progress = rounds.length ? Math.round((Math.min(index, rounds.length) / rounds.length) * 100) : 0;

  const choose = (option: string) => {
    if (!current || answered) return;
    setPicked(option);
    if (option === current.target.first) {
      playMatchSuccessSfx();
      playStarCollectSfx();
      const nextStreak = streak + 1;
      const bonus = nextStreak >= 3 ? 3 : 2;
      setLastBonus(bonus);
      setBurstKey((k) => k + 1);
      addCoins(bonus);
      setCoins(getCoins());
      setScore((s) => s + 1);
      setStreak(nextStreak);
    } else {
      playMismatchSfx();
      setStreak(0);
    }
  };

  const next = () => {
    playCardFlipSfx();
    setPicked(null);
    setIndex((i) => i + 1);
  };

  const replay = () => {
    playCardFlipSfx();
    setRounds(buildRounds(buildOpenings(corpus, minSurah), ROUNDS));
    setIndex(0);
    setPicked(null);
    setScore(0);
    setStreak(0);
    finishedAudio.current = false;
  };

  const hint = useMemo(() => current?.target.meaning || "", [current]);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-14 text-center" dir="rtl">
        <Sparkles className="w-9 h-9 text-accent animate-pulse" />
        <p className="text-sm font-black text-muted-foreground">نفتح مفاتيح السور…</p>
      </div>
    );
  }

  if (finished) {
    return (
      <div className="space-y-5 text-center py-6 max-w-xl mx-auto animate-game-enter" dir="rtl">
        <VictoryConfettiRain />
        <VictoryTrophyBadge />
        <h3 className="text-2xl sm:text-3xl font-black text-foreground">صار عندك مفاتيح السور</h3>
        <p className="text-sm sm:text-base text-muted-foreground font-bold">
          أصبت {score} من {rounds.length} مفاتيح — وآية كل سورة صارت مألوفة في قلبك.
        </p>
        <div className="flex items-center justify-center gap-2 flex-wrap text-xs font-black">
          <span className="inline-flex items-center gap-1 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 px-3 py-1.5 rounded-full">
            <CheckCircle2 className="w-4 h-4" /> {score} مفتاحًا
          </span>
          <span className="inline-flex items-center gap-1 bg-amber-500/15 text-amber-500 border border-amber-500/30 px-3 py-1.5 rounded-full">
            <Star className="w-4 h-4 fill-current" /> {formatCoins(coins)}
          </span>
        </div>
        <button
          onClick={replay}
          className="btn-gold mx-auto px-7 py-3 rounded-2xl font-black flex items-center gap-2 shadow-xl active:scale-95 transition-all"
        >
          <RefreshCw className="w-4 h-4" /> جولة جديدة بمفاتيح أخرى
        </button>
      </div>
    );
  }

  if (!current) {
    return (
      <div className="text-center py-10" dir="rtl">
        <p className="text-sm font-bold text-muted-foreground">لا توجد سور متاحة لهذه اللعبة الآن.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3.5 max-w-xl mx-auto animate-game-enter" dir="rtl">
      <GameCelebrationBurst
        triggerKey={burstKey}
        streak={streak}
        message="مفتاح صحيح!"
        coins={lastBonus}
      />
      <div className="flex items-center justify-between text-xs font-black text-muted-foreground px-3.5 py-2.5 bg-secondary/50 rounded-2xl border border-border/70">
        <span className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 bg-emerald-500/15 border border-emerald-500/30 px-3 py-1 rounded-full">
          <CheckCircle2 className="w-3.5 h-3.5" /> السلسلة: {streak}
        </span>
        <span className="inline-flex items-center gap-1 text-amber-500 bg-amber-500/15 border border-amber-500/30 px-3 py-1 rounded-full">
          <Star className="w-3.5 h-3.5 fill-current" /> {formatCoins(coins)}
        </span>
        <span className="font-extrabold">المفتاح {Math.min(index + 1, rounds.length)} من {rounds.length}</span>
      </div>

      <div className="h-2 rounded-full bg-secondary overflow-hidden">
        <div className="h-full rounded-full bg-gradient-to-r from-sky-400 via-violet-400 to-rose-400 transition-[width] duration-500" style={{ width: `${progress}%` }} />
      </div>

      <div className="p-5 sm:p-6 rounded-3xl bg-gradient-to-br from-card via-card/95 to-sky-500/10 border-2 border-sky-500/25 shadow-xl space-y-3 text-center">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-black text-sky-600 dark:text-sky-300 bg-sky-500/10 border border-sky-500/25 px-3 py-1 rounded-full">
          <KeyRound className="w-3.5 h-3.5" /> {def.title}
        </span>
        <h2 className="text-xl sm:text-2xl font-black text-foreground">ما أوّل آية في سورة {current.target.name}؟</h2>
        <div className="flex items-start gap-2 text-right text-[11px] sm:text-xs font-bold text-muted-foreground leading-relaxed bg-secondary/50 border border-border rounded-2xl px-3 py-2.5">
          <Lightbulb className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
          <span>{hint}</span>
        </div>
      </div>

      <div key={index} className="space-y-2.5 animate-game-enter">
        {current.options.map((option, optIdx) => {
          const wasPicked = picked === option;
          const isRight = option === current.target.first;
          const state = answered
            ? isRight
              ? "bg-emerald-500/15 border-emerald-500 text-emerald-700 dark:text-emerald-300 animate-correct-burst"
              : wasPicked
                ? "bg-rose-500/15 border-rose-400 text-rose-600 dark:text-rose-300 animate-wrong-wobble"
                : "bg-secondary/40 border-border text-muted-foreground opacity-70"
            : "bg-card border-border text-foreground hover:border-accent/70 hover:bg-secondary/50";
          return (
            <button
              key={option}
              onClick={() => choose(option)}
              disabled={answered}
              style={{ animationDelay: `${optIdx * 55}ms` }}
              className={`animate-stagger-in w-full p-3.5 sm:p-4 rounded-2xl border-2 text-right font-quran font-bold text-base sm:text-lg leading-loose transition-all flex items-center gap-2.5 shadow-sm active:scale-[0.99] ${state}`}
            >
              <span className="flex-1">{option}</span>
              {answered && isRight && <CheckCircle2 className="w-5 h-5 shrink-0" />}
              {answered && wasPicked && !isRight && <XCircle className="w-5 h-5 shrink-0" />}
            </button>
          );
        })}
      </div>

      {answered && (
        <div className="p-4 rounded-3xl bg-secondary/50 border border-border space-y-2.5 animate-in fade-in zoom-in-95 duration-200">
          <div className="flex items-center gap-1.5 text-sm font-black">
            {isCorrect ? (
              <span className="text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-5 h-5" /> مفتاح صحيح! +{streak >= 3 ? 3 : 2} نجمة
              </span>
            ) : (
              <span className="text-amber-600 dark:text-amber-400 inline-flex items-center gap-1.5">
                <Lightbulb className="w-5 h-5" /> المفتاح هو: «{(current.target.first || "").slice(0, 60)}…»
              </span>
            )}
          </div>
          <div className="rounded-2xl bg-card border border-border p-3 text-center">
            <p className="text-[10px] font-black text-accent mb-1">سورة {current.target.name} — الآية الأولى</p>
            <p className="font-quran text-lg sm:text-xl font-bold text-foreground leading-loose">{current.target.first}</p>
          </div>
          <p className="flex items-start gap-1.5 text-[11px] sm:text-xs font-bold text-foreground leading-relaxed">
            <BookOpen className="w-4 h-4 text-accent shrink-0 mt-0.5" /> {current.target.meaning}
          </p>
          <button
            onClick={next}
            className="w-full py-3 rounded-2xl bg-accent text-accent-foreground font-black text-sm shadow-md hover:brightness-105 active:scale-[0.99] transition-all"
          >
            {index + 1 >= rounds.length ? "أرى مفاتيحي ←" : "المفتاح التالي ←"}
          </button>
        </div>
      )}

      {!answered && (
        <p className="text-[11px] text-center font-bold text-muted-foreground flex items-center justify-center gap-1">
          <Trophy className="w-3.5 h-3.5 text-amber-500" /> أوّل آية في السورة مفتاحها: منها يُفهم مقصدها
        </p>
      )}
    </div>
  );
}
