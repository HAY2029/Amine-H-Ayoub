import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Feather, Lightbulb, RefreshCw, Sparkles, Star, Trophy, XCircle } from "lucide-react";
import { addCoins, formatCoins, getCoins } from "../data/kidsProfile";
import type { GameDef } from "../data/gameCatalog";
import { ensureCorpus, normalizeArabic, type SurahText } from "../data/quranText";
import { recordAyahResult } from "../data/mastery";
import { playCardFlipSfx, playMatchSuccessSfx, playMismatchSfx, playVictoryFanfareSfx, playStarCollectSfx } from "../utils/gameSfx";
import { GameCelebrationBurst, VictoryConfettiRain, VictoryTrophyBadge } from "../components/GameAnimations";

/**
 * «خاتمة الآية» — الكلمة التي تُقفل المعنى
 *
 * الفكرة العميقة: آخر كلمة في الآية ليست مجرّد نهاية، بل **فاصلتها** التي تُقفل
 * المعنى وتهدّئ الإيقاع: «والله غفورٌ رحيم» تُقفل بالرحمة، و«إنّ الإنسان لفي خُسر»
 * تُقفل بالخُسر. من تعلّم أن ينتبه إلى الخاتمة تعلّم أن يقرأ الآية إلى آخرها لا إلى
 * أوّلها فقط.
 *
 * في كل جولة: تُعرض الآية كاملة وآخر كلمتها مخفيّة، وعلى الطفل أن يختارها من بين
 * أربع كلمات — مشتّتاتها خواتيم آيات أخرى من نفس الجزء، فلا تُحلّ بالحظّ.
 * ثم تُكشف الآية كاملة مع اسم السورة ورقمها.
 */

interface AyahEndingGameProps {
  def: GameDef;
  minSurah?: number;
  onBack?: () => void;
}

interface Ending {
  app: number;
  surah: string;
  ayah: number;
  full: string;
  head: string;
  tail: string;
}

interface Round {
  target: Ending;
  options: string[];
}

const ROUNDS = 8;
const MIN_WORDS = 3;

const shuffle = <T,>(items: T[]): T[] => {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};

const splitEnding = (text: string): { head: string; tail: string } | null => {
  const words = (text || "").trim().split(/\s+/).filter(Boolean);
  if (words.length < MIN_WORDS) return null;
  const tail = words[words.length - 1].replace(/[﴿﴾٠-٩\s]+$/g, "");
  if (!tail) return null;
  return { head: words.slice(0, -1).join(" "), tail };
};

const buildEndings = (corpus: SurahText[], minSurah: number): Ending[] => {
  const from = Math.max(1, minSurah || 1);
  const pool = corpus.filter((s) => s.app >= from);
  const source = pool.length >= 6 ? pool : corpus;
  const out: Ending[] = [];
  for (const s of source) {
    for (const a of s.ayahs) {
      const parts = splitEnding(a.text);
      if (!parts) continue;
      out.push({ app: s.app, surah: s.name, ayah: a.n, full: a.text.trim(), head: parts.head, tail: parts.tail });
    }
  }
  return out;
};

const buildRounds = (endings: Ending[], count: number): Round[] => {
  const picked = shuffle(endings).slice(0, Math.min(count, endings.length));
  return picked.map((target) => {
    const distractors: string[] = [];
    const seen = new Set([normalizeArabic(target.tail)]);
    for (const other of shuffle(endings)) {
      if (distractors.length >= 3) break;
      const key = normalizeArabic(other.tail);
      if (seen.has(key)) continue;
      seen.add(key);
      distractors.push(other.tail);
    }
    // إن كانت الخواتيم المتشابهة قليلة، نُكمل من الخواتيم نفسها بحدّ أدنى من الخيارات.
    return { target, options: shuffle([target.tail, ...distractors]) };
  });
};

export default function AyahEndingGame({ def, minSurah = 1 }: AyahEndingGameProps) {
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
      setRounds(buildRounds(buildEndings(data, minSurah), ROUNDS));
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
  const isCorrect = answered && current ? picked === current.target.tail : false;
  const progress = rounds.length ? Math.round((Math.min(index, rounds.length) / rounds.length) * 100) : 0;

  const choose = (option: string) => {
    if (!current || answered) return;
    setPicked(option);
    recordAyahResult(current.target.app, current.target.ayah, option === current.target.tail);
    if (option === current.target.tail) {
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
    setRounds(buildRounds(buildEndings(corpus, minSurah), ROUNDS));
    setIndex(0);
    setPicked(null);
    setScore(0);
    setStreak(0);
    finishedAudio.current = false;
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-14 text-center" dir="rtl">
        <Sparkles className="w-9 h-9 text-accent animate-pulse" />
        <p className="text-sm font-black text-muted-foreground">نُجهّز خواتيم الآيات…</p>
      </div>
    );
  }

  if (finished) {
    return (
      <div className="space-y-5 text-center py-6 max-w-xl mx-auto animate-game-enter" dir="rtl">
        <VictoryConfettiRain />
        <VictoryTrophyBadge />
        <h3 className="text-2xl sm:text-3xl font-black text-foreground">أتممتَ الآيات إلى آخر كلمة</h3>
        <p className="text-sm sm:text-base text-muted-foreground font-bold">
          أصبت {score} من {rounds.length} خاتمة — وصار لسانك يقف عند الفاصلة كما يقف القارئ.
        </p>
        <div className="flex items-center justify-center gap-2 flex-wrap text-xs font-black">
          <span className="inline-flex items-center gap-1 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 px-3 py-1.5 rounded-full">
            <CheckCircle2 className="w-4 h-4" /> {score} خاتمة
          </span>
          <span className="inline-flex items-center gap-1 bg-amber-500/15 text-amber-500 border border-amber-500/30 px-3 py-1.5 rounded-full">
            <Star className="w-4 h-4 fill-current" /> {formatCoins(coins)}
          </span>
        </div>
        <button
          onClick={replay}
          className="btn-gold mx-auto px-7 py-3 rounded-2xl font-black flex items-center gap-2 shadow-xl active:scale-95 transition-all"
        >
          <RefreshCw className="w-4 h-4" /> جولة جديدة بآيات أخرى
        </button>
      </div>
    );
  }

  if (!current) {
    return (
      <div className="text-center py-10" dir="rtl">
        <p className="text-sm font-bold text-muted-foreground">لا توجد آيات متاحة لهذه اللعبة الآن.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3.5 max-w-xl mx-auto animate-game-enter" dir="rtl">
      <GameCelebrationBurst
        triggerKey={burstKey}
        streak={streak}
        message="خاتمة صحيحة!"
        coins={lastBonus}
      />
      <div className="flex items-center justify-between text-xs font-black text-muted-foreground px-3.5 py-2.5 bg-secondary/50 rounded-2xl border border-border/70">
        <span className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 bg-emerald-500/15 border border-emerald-500/30 px-3 py-1 rounded-full">
          <CheckCircle2 className="w-3.5 h-3.5" /> السلسلة: {streak}
        </span>
        <span className="inline-flex items-center gap-1 text-amber-500 bg-amber-500/15 border border-amber-500/30 px-3 py-1 rounded-full">
          <Star className="w-3.5 h-3.5 fill-current" /> {formatCoins(coins)}
        </span>
        <span className="font-extrabold">الخاتمة {Math.min(index + 1, rounds.length)} من {rounds.length}</span>
      </div>

      <div className="h-2 rounded-full bg-secondary overflow-hidden">
        <div className="h-full rounded-full bg-gradient-to-r from-amber-400 via-rose-400 to-violet-400 transition-[width] duration-500" style={{ width: `${progress}%` }} />
      </div>

      <div className="p-5 sm:p-6 rounded-3xl bg-gradient-to-br from-card via-card/95 to-amber-500/10 border-2 border-amber-500/25 shadow-xl space-y-3 text-center">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-black text-amber-600 dark:text-amber-300 bg-amber-500/10 border border-amber-500/25 px-3 py-1 rounded-full">
          <Feather className="w-3.5 h-3.5" /> {def.title}
        </span>
        <p className="font-quran text-lg sm:text-xl font-bold text-foreground leading-loose">
          {current.target.head}{" "}
          <span className="inline-block px-3 py-0.5 rounded-xl bg-amber-500/20 border-2 border-dashed border-amber-500/60 text-amber-600 dark:text-amber-300">
            …؟
          </span>
        </p>
        <p className="flex items-start justify-center gap-1.5 text-[11px] sm:text-xs font-bold text-muted-foreground leading-relaxed">
          <Lightbulb className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
          <span>أي كلمة تُقفل الآية ويستقيم بها المعنى والإيقاع؟</span>
        </p>
      </div>

      <div key={index} className="grid grid-cols-2 gap-2.5 animate-game-enter">
        {current.options.map((option, optIdx) => {
          const wasPicked = picked === option;
          const isRight = option === current.target.tail;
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
              className={`animate-stagger-in p-3.5 sm:p-4 rounded-2xl border-2 font-quran font-bold text-base sm:text-lg leading-loose transition-all flex items-center justify-center gap-2 shadow-sm active:scale-[0.98] ${state}`}
            >
              <span>{option}</span>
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
                <CheckCircle2 className="w-5 h-5" /> خاتمة صحيحة! +{streak >= 3 ? 3 : 2} نجمة
              </span>
            ) : (
              <span className="text-amber-600 dark:text-amber-400 inline-flex items-center gap-1.5">
                <Lightbulb className="w-5 h-5" /> الخاتمة هي: «{current.target.tail}»
              </span>
            )}
          </div>
          <div className="rounded-2xl bg-card border border-border p-3 text-center">
            <p className="text-[10px] font-black text-accent mb-1">
              سورة {current.target.surah} — الآية {current.target.ayah}
            </p>
            <p className="font-quran text-lg sm:text-xl font-bold text-foreground leading-loose">
              {current.target.head}{" "}
              <span className="text-emerald-600 dark:text-emerald-400 underline decoration-2 underline-offset-4">
                {current.target.tail}
              </span>
            </p>
          </div>
          <button
            onClick={next}
            className="w-full py-3 rounded-2xl bg-accent text-accent-foreground font-black text-sm shadow-md hover:brightness-105 active:scale-[0.99] transition-all"
          >
            {index + 1 >= rounds.length ? "أرى خواتيمي ←" : "الآية التالية ←"}
          </button>
        </div>
      )}

      {!answered && (
        <p className="text-[11px] text-center font-bold text-muted-foreground flex items-center justify-center gap-1">
          <Trophy className="w-3.5 h-3.5 text-amber-500" /> آخر كلمة في الآية فاصلتها: تُقفل المعنى وتهدّئ الإيقاع
        </p>
      )}
    </div>
  );
}
