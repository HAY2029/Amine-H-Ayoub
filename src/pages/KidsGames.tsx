import { Suspense, lazy, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, Play, RefreshCw, BookOpen, Lock, Settings, Bell, Headphones, Loader2, RotateCcw, ListOrdered, LayoutGrid, Scale, Trophy, Gift, Star, Hash, Grid3x3, Flame, Sparkles, Gamepad2, Puzzle, X, Crown, Brain, Camera, Award, Download, Share2, Clock, Mic, Landmark, Trees, BookMarked, Sunrise, Droplets, MapPin, Heart, BadgeCheck, HandHeart, Moon, Flower2, Compass, CircleDollarSign, Rainbow, Lightbulb, KeyRound, Feather, Volume2, VolumeX, PartyPopper, Copy, HelpCircle } from "lucide-react";
import { getAllSurahs } from "../data/quranData";
import { getSurahAudioUrl, hasCloudAudio, getFallbackAudioUrl } from "../data/audioUrls";
import { getProfile, getProgress, getProfiles, getCoins, addCoins, kidsRouteBlocked, setCurrentSurah, addPlayMinutes, setAppMode, ownItem, unlockItem, getActiveId, getAppMode, isPureMode, formatCoins, profileAge, gamesAgeAllowed, fifthBirthdayCountdown, MIN_GAMES_AGE, isGamesLocked, getRemainingStudyMinutes } from "../data/kidsProfile";
import { getGameCatalog, type GameDef, type GameEngine } from "../data/gameCatalog";
import { fetchRemoteGames, precacheRemoteGames } from "../data/remoteGames";

import { ensureCorpus, type SurahText } from "../data/quranText";
import { syncQuestionsFromServer, getLocalQuizPool, markQuestionAsAnswered, type ServerQuestion } from "../services/quizServer";
import { isKidsMode, setKidsLocked, hasKidsPin } from "../data/kidsLock";
import { saveImageDataUrl, shouldHideMushaf, isTauri } from "../utils/tauriUtils";
import { drawAvatarWithStarFrame } from "../utils/certificateGenerator";
const DailyRewardWheelModal = lazy(() => import("../components/DailyRewardWheelModal"));
import { hasSpunWheelToday, hasSeenWheelToday, canSpinWheelNow } from "../data/dailyWheel";
import ParentalGateModal from "../components/ParentalGateModal";
import AdBanner from "../components/AdBanner";
// الألعاب تُحمَّل عند فتحها فقط (كل لعبة في حزمة مستقلة):
// فتح ركن الألعاب صار أسرع بكثير، ويبقى التحميل الأول للتطبيق خفيفاً.
const MemoryGame = lazy(() => import("../games/MemoryGame"));
const MissingWordGame = lazy(() => import("../games/MissingWordGame"));
const AyahOrderGame = lazy(() => import("../games/AyahOrderGame"));
const DetectiveGame = lazy(() => import("../games/DetectiveGame"));
const WordBuilderGame = lazy(() => import("../games/WordBuilderGame"));
const AyahMathGame = lazy(() => import("../games/AyahMathGame"));
const ListenKidsGame = lazy(() => import("../games/ListenKidsGame"));
const MakkiMadaniGame = lazy(() => import("../games/MakkiMadaniGame"));
const OddQuranWordGame = lazy(() => import("../games/OddQuranWordGame"));
const QuranOrchardGame = lazy(() => import("../games/QuranOrchardGame"));
const QuranValuesGame = lazy(() => import("../games/QuranValuesGame"));
const SurahOpeningGame = lazy(() => import("../games/SurahOpeningGame"));
const AyahEndingGame = lazy(() => import("../games/AyahEndingGame"));
const KindHeartGame = lazy(() => import("../games/KindHeartGame"));
import RemoteGameFrame from "../components/RemoteGameFrame";
import Avatar, { getAvatarSrc } from "../components/Avatar";
import { drawQRCodeOnCanvas } from "../utils/qrCode";
const BadgesModal = lazy(() => import("../components/BadgesModal"));
import QuranLockGateModal from "../components/QuranLockGateModal";
import ExternalHtmlBlock from "../components/ExternalHtmlBlock";
import { toast } from "../hooks/use-toast";
import { isTimeAllowed } from "../data/kidsSchedule";
import { calculateStreak, recordTodayActivity } from "../data/kidsBadges";
import { showLocalNotification } from "../utils/notifications";
import { playGameVoice, stopGameVoice, precacheGameVoice, isGameVoiceMuted, subscribeGameVoiceMuted } from "../utils/gameVoice";
import { playCardFlipSfx, playMatchSuccessSfx, playMismatchSfx, playVictoryFanfareSfx, playStarCollectSfx, playGameStartSfx, preloadGameSfx, getSoundPrefs, subscribeSoundPrefs, stopAllGameAudio } from "../utils/gameSfx";
const GameSoundPanel = lazy(() => import("../components/GameSoundPanel"));
const GamesGuideModal = lazy(() => import("../components/GamesGuideModal"));
import { focusFirst } from "../utils/controllerNavigation";
import { GameCelebrationBurst, VictoryConfettiRain, VictoryTrophyBadge } from "../components/GameAnimations";


async function enterKioskMode() {
  // تم إيقاف تكبير الشاشة التلقائي بناءً على طلب المستخدم
}

async function exitKioskMode() {
  // تم إيقاف تكبير الشاشة التلقائي بناءً على طلب المستخدم
}

const audioPath = (n: number) => (hasCloudAudio(n) ? getSurahAudioUrl(n) : getFallbackAudioUrl(n));
const shuffle = <T,>(a: T[]): T[] => { const r = [...a]; for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1));[r[i], r[j]] = [r[j], r[i]]; } return r; };
const SURAHS = getAllSurahs();
const fmtTime = (s: number): string => {
  if (!Number.isFinite(s) || s <= 0) return "0:00";
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${sec.toString().padStart(2, "0")}`;
};

// === نظام "اللقب والانتقال التلقائي بعد 5 أحزاب" ===
const STORAGE_KEY_PROGRESS = "quran-progress";
const LAST_COMPLETED_COUNT_KEY = "mushaf:lastCompletedCount:v1";
const MUSHDAF_NAMES = ["عبدالله", "عمر", "خالد", "سعيد", "مشرق", "إسماعيل", "هاني", "بلال", "عثمان", "يوسف"];
const getNextMushafName = (index: number) => MUSHDAF_NAMES[index % MUSHDAF_NAMES.length];
const BADGE_COUNT = 5;

const TOTAL_AYAHS: Record<number, number> = {
  1: 7, 2: 286, 3: 200, 4: 176, 5: 120, 6: 165, 7: 87, 8: 75, 9: 129, 10: 109,
  11: 123, 12: 111, 13: 43, 14: 52, 15: 99, 16: 128, 17: 111, 18: 110, 19: 98, 20: 135,
  21: 112, 22: 78, 23: 118, 24: 64, 25: 74, 26: 227, 27: 29, 28: 88, 29: 69, 30: 60,
  31: 34, 32: 29, 33: 73, 34: 54, 35: 47, 36: 82, 37: 182, 38: 88, 39: 75, 40: 85,
  41: 54, 42: 53, 43: 96, 44: 76, 45: 22, 46: 54, 47: 54, 48: 105, 49: 18, 50: 79,
  51: 135, 52: 91, 53: 111, 54: 81, 55: 47, 56: 130, 57: 52, 58: 93, 59: 45, 60: 8,
  61: 8, 62: 11, 63: 111, 64: 110, 65: 85, 66: 365, 67: 18, 68: 12, 69: 9, 70: 11,
  71: 18, 72: 14, 73: 11, 74: 19, 75: 9, 76: 22, 77: 27, 78: 50, 79: 50, 80: 4,
  81: 29, 82: 9, 83: 9, 84: 6, 85: 6, 86: 4, 87: 4, 88: 5, 89: 53, 90: 18,
  91: 14, 92: 9, 93: 9, 94: 9, 95: 9, 96: 7, 97: 9, 98: 10, 99: 6, 100: 5,
  101: 110, 102: 44, 103: 7, 104: 7, 105: 11, 106: 12, 107: 20, 108: 14, 109: 5, 110: 4,
  111: 110, 112: 44, 113: 45, 114: 73,
};

/**
 * يحسب عدد السور المكتملّة (التي تمّ سماعها بالكامل)
 */
function getSurahCompletionCount(): number {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PROGRESS);
    if (!raw) return 0;
    const parsed = JSON.parse(raw);
    const dict: Record<string, number[]> = parsed.listenedAyahs || {};
    return Object.keys(dict).filter((k) => {
      const total = TOTAL_AYAHS[parseInt(k)] || 0;
      return total > 0 && new Set(dict[k]).size >= total;
    }).length;
  } catch {
    return 0;
  }
}

/**
 * يعيد معرفة السورة التالية في ترتيب المصحف بعد السورة الحالية
 */
function getNextSurahNumber(currentNum: number): number | null {
  const idx = SURAHS.findIndex((s) => s.number === currentNum);
  if (idx === -1 || idx + 1 >= SURAHS.length) return null;
  return SURAHS[idx + 1]?.number ?? null;
}

function drawCanvasStar(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, color: string) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const size = i % 2 === 0 ? radius : radius * 0.42;
    const px = x + Math.cos(angle) * size;
    const py = y + Math.sin(angle) * size;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function loadCanvasImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = encodeURI(src);
    setTimeout(() => resolve(null), 2500);
  });
}

const poolFor = (def: GameDef, minSurahOverride: number = 78) => {
  const { minAyah, maxAyah } = def.params || {};
  // يبدأ النطاق من السورة المختارة ويتجه إلى السور التالية في ترتيب المصحف.
  const minSurahNum = Math.min(114, Math.max(1, minSurahOverride));
  const minIndex = SURAHS.findIndex(s => s.number === minSurahNum);
  const safeMinIndex = minIndex >= 0 ? minIndex : SURAHS.findIndex(s => s.number === 78);

  const out = SURAHS.filter((s, idx) =>
    idx >= safeMinIndex &&
    (minAyah == null || s.ayahCount >= minAyah) &&
    (maxAyah == null || s.ayahCount <= maxAyah)
  );

  return out.length >= 4 ? out : SURAHS.filter((s, idx) => idx >= safeMinIndex);
};
// سور مجاورة للسورة المختارة (تُستخدم للمشتّات/الترتيب في بعض الألعاب)
const neighborPool = (def: GameDef, minSurahOverride: number, n: number) => {
  const chosen = SURAHS.find(s => s.number === minSurahOverride);
  if (!chosen) return poolFor(def, minSurahOverride);
  const chosenIndex = SURAHS.findIndex(s => s.number === chosen.number);
  const neighbors = SURAHS.slice(chosenIndex, chosenIndex + n).filter(s => s.number !== chosen.number);
  return [chosen, ...neighbors];
};

/* ───────────────── نواة الحماس ───────────────── */
const PRAISE_NORMAL = [
  "أحسنت يا بطل!",
  "رائع جداً!",
  "أنت ذكي ومميز!",
  "صحيح، إجابة موفقة!",
  "عمل رائع ومتقن!",
  "بارك الله فيك!",
  "إجابة دقيقة وصحيحة!",
  "واصل يا بطل القرآن!",
];

const PRAISE_GOOD = [
  "ممتاز جداً!",
  "أداء مذهل ومبهر!",
  "ما شاء الله، إتقان رائع!",
  "أنت فنان في الحفظ!",
  "خطوة رائعة نحو القمة!",
  "سرعة وتركيز خارق!",
  "نور على نور، يا عبقري!",
  "فوز مستحق وإتقان باهر!",
];

const PRAISE_SUPER = [
  "ما شاء الله تبارك الله!",
  "أنت أسطورة القرآن!",
  "عبقري لا يُهزم!",
  "حفظ راسخ كالجبال!",
  "فرحت بك ملائكة الرحمن!",
  "تاج الوقار في انتظارك!",
  "إتقان من ذهب يا فخر والديك!",
  "بطل حقيقي لا يتوقف!",
];

const ENCOURAGE_MISTAKE = [
  "حاول ثانية يا بطل!",
  "لا بأس، التكرار يعلّم الشطار!",
  "ركّز جيداً، أنت تستطيع!",
  "قريب جداً! استمر!",
  "فكّر قليلاً ثم اختر!",
  "استعن بالله وحاول مجدداً!",
  "كل محاولة تقربك من الصواب!",
  "أنت بطل، لا تستسلم أبداً!",
  "خذ نفساً عميقاً وركّز من جديد!",
  "أنت ذكي، والخطوة التالية أسهل!",
  "تذكّر الآية جيداً وهيا ننطلق!",
  "محاولة شجاعة، المرة القادمة ستصيب!",
];

/** يختار عبارة التشجيع بحسب سلسلة الإجابات الصحيحة الحالية */
const pickPraise = (streak: number, seed: number): string => {
  if (streak >= 5) return PRAISE_SUPER[seed % PRAISE_SUPER.length];
  if (streak >= 3) return PRAISE_GOOD[seed % PRAISE_GOOD.length];
  return PRAISE_NORMAL[seed % PRAISE_NORMAL.length];
};

function useGame() {
  const [score, setScore] = useState(0);
  const [answers, setAnswers] = useState(0);
  const [mistakes, setMistakes] = useState(0);
  const [earned, setEarned] = useState(0);
  const [streak, setStreak] = useState(0);
  const [flash, setFlash] = useState(0);
  const [gain, setGain] = useState(0);
  const [wrongFlash, setWrongFlash] = useState(0);

  const correct = () => {
    const ns = streak + 1;
    // نقاط الألعاب قليلة عمداً — القراءة هي المصدر الأساسي للنجوم (المال)
    const bonus = Math.max(1, 3 - mistakes);
    addCoins(bonus); setGain(bonus); setEarned(e => e + bonus);
    setScore(s => s + 1); setAnswers(a => a + 1); setStreak(ns); setFlash(f => f + 1);
    playMatchSuccessSfx();
    // صوت تشجيع حقيقي بحسب مستوى الإجادة
    playGameVoice(pickPraise(ns, flash + 1));
    window.setTimeout(() => setGain(0), 900);
  };
  const miss = () => {
    setStreak(0);
    setGain(0);
    setMistakes(m => m + 1);
    setWrongFlash(w => w + 1);
    setAnswers(a => a + 1);
    playMismatchSfx();
    // صوت تحفيزي لطيف عند الخطأ
    playGameVoice(ENCOURAGE_MISTAKE[wrongFlash % ENCOURAGE_MISTAKE.length]);
  };
  const reset = () => {
    setScore(0);
    setAnswers(0);
    setMistakes(0);
    setEarned(0);
    setStreak(0);
    setGain(0);
    setWrongFlash(0);
  };
  return { score, answers, mistakes, earned, streak, flash, gain, wrongFlash, correct, miss, reset };
}
type Game = ReturnType<typeof useGame>;

const GameHud = ({ g }: { g: Game }) => {
  const [showPraise, setShowPraise] = useState(false);
  const [showWrong, setShowWrong] = useState(false);

  useEffect(() => {
    if (g.flash > 0) {
      setShowPraise(true);
      const t = setTimeout(() => setShowPraise(false), 2000);
      return () => clearTimeout(t);
    }
  }, [g.flash]);

  useEffect(() => {
    if (g.wrongFlash > 0) {
      setShowWrong(true);
      const t = setTimeout(() => setShowWrong(false), 1000);
      return () => clearTimeout(t);
    }
  }, [g.wrongFlash]);

  const getPraise = () => pickPraise(g.streak, g.flash);

  const getEncourage = () => {
    return ENCOURAGE_MISTAKE[g.wrongFlash % ENCOURAGE_MISTAKE.length];
  };

  return (
    <div className="flex items-center justify-center gap-2.5 sm:gap-3 min-h-[28px] flex-wrap">
      <span className="inline-flex items-center gap-1 text-accent font-extrabold text-xs sm:text-sm">
        <Star className="w-4 h-4 fill-current text-amber-500" /> {g.score} صحيحة
      </span>
      {g.mistakes > 0 && (
        <span className="inline-flex items-center gap-1 text-rose-500 font-bold text-xs bg-rose-500/10 px-2.5 py-0.5 rounded-full border border-rose-500/20 animate-in fade-in">
          {g.mistakes} أخطاء
        </span>
      )}
      {g.streak >= 2 && (
        <span className="inline-flex items-center gap-1 text-orange-400 font-bold text-xs sm:text-sm">
          <Flame className="w-4 h-4" /> {g.streak}× متتالية
        </span>
      )}
      {g.gain > 0 && (
        <span key={g.flash} className="inline-flex items-center gap-0.5 text-success font-extrabold animate-bounce text-xs sm:text-sm">
          +{g.gain}<Star className="w-3.5 h-3.5 fill-current" />
        </span>
      )}
      {g.flash > 0 && (
        <GameCelebrationBurst
          triggerKey={g.flash}
          streak={g.streak}
          message={getPraise()}
          coins={g.gain || 2}
        />
      )}
      {showPraise && (
        <span key={`p-${g.flash}`} className="pointer-events-none fixed left-1/2 top-1/3 z-[60] -translate-x-1/2 font-extrabold text-accent drop-shadow-lg animate-celebrate"
          style={{ fontSize: g.streak >= 5 ? "2.2rem" : g.streak >= 3 ? "1.8rem" : "1.4rem" }}>
          {getPraise()}
        </span>
      )}
      {showWrong && (
        <div key={`w-${g.wrongFlash}`} className="pointer-events-none fixed left-1/2 top-1/2 z-[100] -translate-x-1/2 -translate-y-1/2 animate-popup-center flex flex-col items-center">
          <div className="bg-card/95 backdrop-blur-md px-8 py-5 rounded-3xl border-2 border-rose-500/50 shadow-[0_0_40px_rgba(244,63,94,0.3)] flex items-center justify-center">
            <span className="font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-amber-500 to-rose-400 text-2xl sm:text-3xl whitespace-nowrap">
              {getEncourage()}
            </span>
          </div>
        </div>
      )}
    </div>
  );
};

function useRoundTimer(roundKey: unknown, seconds: number, onExpire: () => void, enabled = true) {
  const [left, setLeft] = useState(seconds);
  const cb = useRef(onExpire); cb.current = onExpire;
  useEffect(() => {
    setLeft(seconds);
    // seconds = 0 يعني "بلا حدّ للوقت" — لا عدّاد ولا انتهاء
    if (!enabled || seconds <= 0) return;
    const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
    const start = now();
    const id = setInterval(() => {
      // توفير الموارد: لا تحديث للواجهة والنافذة مخفية (يُصحَّح تلقائياً عند العودة)
      if (document.hidden) return;
      const rem = Math.max(0, seconds - (now() - start) / 1000);
      setLeft(rem);
      if (rem <= 0) { clearInterval(id); cb.current(); }
    }, 500);
    return () => clearInterval(id);
  }, [roundKey, seconds, enabled]);
  return seconds <= 0 ? seconds : left;
}
const TimerBar = ({ left, seconds }: { left: number; seconds: number }) => {
  if (seconds <= 0) return <div className="h-2 rounded-full bg-secondary overflow-hidden"><div className="h-full bg-emerald-500" style={{ width: "100%" }} /></div>;
  const pct = Math.max(0, Math.min(100, (left / seconds) * 100));
  const danger = left <= seconds * 0.3;
  return (
    <div className="h-2 rounded-full bg-secondary overflow-hidden">
      <div className={`h-full transition-[width] duration-100 ${danger ? "bg-destructive" : "bg-sky-500"}`} style={{ width: `${pct}%` }} />
    </div>
  );
};

const ROUNDS = 20;
const SessionBar = ({ q }: { q: number }) => (
  <p className="text-[11px] text-muted-foreground font-bold">السؤال {Math.min(q, ROUNDS)} من {ROUNDS}</p>
);
const ResultCard = ({ g, onReplay }: { g: Game; onReplay: () => void }) => {
  const pct = g.answers ? Math.round((g.score / g.answers) * 100) : 0;
  useEffect(() => {
    if (pct >= 50) playVictoryFanfareSfx();
  }, [pct]);
  const msg = pct >= 80 ? "ما شاء الله! إتقان ممتاز يا بطل" : pct >= 50 ? "أحسنت! أداء مبارك ورائع" : "لا بأس يا بطل — التكرار يعلّم الشطار!";
  return (
    <div className="space-y-4 text-center py-4 animate-game-enter">
      {pct >= 50 ? (
        <>
          <VictoryConfettiRain />
          <VictoryTrophyBadge />
        </>
      ) : (
        <Trophy className="w-14 h-14 mx-auto text-accent animate-pulse" />
      )}
      <p className="text-xl font-extrabold text-foreground">{msg}</p>
      <div className="flex items-center justify-center gap-3 text-xs sm:text-sm font-bold">
        <span className="text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-3 py-1 rounded-xl"> {g.score} إجابات صحيحة</span>
        <span className="text-rose-500 bg-rose-500/10 border border-rose-500/20 px-3 py-1 rounded-xl"> {g.mistakes} أخطاء</span>
      </div>
      <p className="inline-flex items-center gap-1 text-accent font-extrabold text-lg"><Star className="w-5 h-5 fill-current" /> ربحت {g.earned} نجمة</p>
      <button onClick={onReplay} className="btn-gold mx-auto px-6 py-2.5 rounded-xl font-bold flex items-center gap-1.5 active:scale-95 shadow-md"><RefreshCw className="w-4 h-4" /> العب من جديد</button>
    </div>
  );
};

function useCorpus() {
  const [corpus, setCorpus] = useState<SurahText[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = () => { setFailed(false); ensureCorpus().then(setCorpus).catch(() => setFailed(true)); };
  useEffect(load, []);
  return { corpus, failed, retry: load };
}
const CorpusGate = ({ failed, retry }: { failed: boolean; retry: () => void }) => (
  <div className="text-center space-y-3 py-6">
    {failed ? (
      <>
        <p className="text-sm text-destructive">تعذّر تحميل نصوص السور — يلزم اتصال بالإنترنت مرّة واحدة فقط</p>
        <button onClick={retry} className="btn-gold mx-auto px-5 py-2 rounded-xl font-bold flex items-center gap-1"><RefreshCw className="w-4 h-4" /> إعادة المحاولة</button>
      </>
    ) : (
      <p className="text-sm text-muted-foreground animate-pulse">جاري تحضير نصوص السور...</p>
    )}
  </div>
);

function OrderEngine({ def, minSurah }: { def: GameDef; minSurah: number }) {
  const { corpus } = useCorpus();
  const pool = (def.params?.minAyah || def.params?.maxAyah || def.params?.minSurah || def.params?.maxSurah) ? poolFor(def, minSurah) : SURAHS.filter(s => s.ayahCount >= 3 && s.ayahCount <= 8 && s.number >= minSurah);
  const orderRef = useRef(shuffle(pool));
  const getNext = () => { if (!orderRef.current.length) orderRef.current = shuffle(pool); return orderRef.current.pop() || pool[0]; };
  const makeSurah = () => getNext();
  const [surah, setSurah] = useState(makeSurah);
  const [order, setOrder] = useState<number[]>(() => shuffle(Array.from({ length: surah.ayahCount }, (_, i) => i + 1)));
  const [nextNum, setNextNum] = useState(1);
  const g = useGame();
  const done = nextNum > surah.ayahCount;
  const text = corpus?.find(c => c.app === surah.number);
  const ayahText = (n: number) => text?.ayahs.find(a => a.n === n)?.text;
  const reset = () => { const s = makeSurah(); setSurah(s); setOrder(shuffle(Array.from({ length: s.ayahCount }, (_, i) => i + 1))); setNextNum(1); };
  const tap = (n: number) => {
    if (done) return;
    if (n !== nextNum) { g.miss(); toast({ title: "حاول مرة أخرى" }); return; }
    g.correct(); setNextNum(n + 1);
    if (n === surah.ayahCount) toast({ title: "أحسنت، رتّبتها صحيحاً" });
  };
  return (
    <div className="space-y-4 text-center">
      <p className="text-muted-foreground text-sm">رتّب آيات <b className="text-accent">{surah.name}</b> بالترتيب الصحيح{text ? " — ابدأ بالآية الأولى" : ""}</p>
      {text ? (
        <div className="grid gap-2">
          {order.map(n => {
            const placed = n < nextNum;
            return (
              <button key={n} onClick={() => tap(n)} disabled={placed}
                className={`p-3 sm:p-4 rounded-2xl border-2 text-right font-amiri text-lg sm:text-xl font-bold leading-relaxed transition-all active:scale-95 shadow-sm ${placed ? "bg-emerald-500/15 border-emerald-500/50 text-emerald-500 opacity-80" : "bg-secondary/80 border-border text-foreground hover:border-amber-400/80 hover:bg-secondary"}`}>
                <span className={`inline-flex w-7 h-7 ml-3 rounded-full text-[13px] items-center justify-center align-middle font-sans font-black shadow-sm ${placed ? "bg-emerald-500 text-emerald-950" : "bg-secondary-foreground/10 text-muted-foreground"}`}>{placed ? n : "؟"}</span>
                {ayahText(n)}
              </button>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-4 gap-2 sm:gap-3">
          {order.map(n => (
            <button key={n} onClick={() => tap(n)} disabled={n < nextNum} className={`aspect-square rounded-2xl font-black text-2xl sm:text-3xl border-2 active:scale-95 transition-all shadow-sm ${n < nextNum ? "bg-emerald-500 border-emerald-500 text-emerald-950 opacity-80 scale-95" : "bg-secondary/80 border-border text-foreground hover:border-amber-400 hover:bg-secondary"}`}>{n}</button>
          ))}
        </div>
      )}
      <GameHud g={g} />
      {done && <button onClick={reset} className="btn-gold mx-auto px-5 py-2 rounded-xl font-bold flex items-center gap-1"><RefreshCw className="w-4 h-4" /> سورة أخرى</button>}
    </div>
  );
}

function MemoryEngine({ def, minSurah }: { def: GameDef; minSurah: number }) {
  // ── السور من سورة يس (36) إلى سورة الناس (114) حصراً ("تحت يس") ──
  const YASIN_AND_BELOW = SURAHS.filter(s => s.number >= 36 && s.number <= 114);

  // خيارات عدد البطاقات (6 أزواج = 12 بطاقة، 8 أزواج = 16 بطاقة، 10 أزواج = 20 بطاقة)
  const [pairsCount, setPairsCount] = useState<number>(() => def.params?.pairs ?? 6);
  const [moves, setMoves] = useState(0);

  const build = (numPairs: number) => {
    const picked = shuffle(YASIN_AND_BELOW).slice(0, numPairs);
    const doubleCards = picked.flatMap((s) => [
      { id: `${s.number}-a`, num: s.number, name: s.name, ayahCount: s.ayahCount, type: s.type },
      { id: `${s.number}-b`, num: s.number, name: s.name, ayahCount: s.ayahCount, type: s.type },
    ]);
    return shuffle(doubleCards);
  };

  const [cards, setCards] = useState(() => build(pairsCount));
  const [flipped, setFlipped] = useState<number[]>([]);
  const [matched, setMatched] = useState<number[]>([]);
  const g = useGame();

  const handleDifficulty = (count: number) => {
    setPairsCount(count);
    setCards(build(count));
    setFlipped([]);
    setMatched([]);
    setMoves(0);
    g.reset();
  };

  const flip = (i: number) => {
    if (flipped.length === 2 || flipped.includes(i) || matched.includes(cards[i].num)) return;
    playCardFlipSfx();

    const nextFlipped = [...flipped, i];
    setFlipped(nextFlipped);

    if (nextFlipped.length === 2) {
      setMoves(m => m + 1);
      const cardA = cards[nextFlipped[0]];
      const cardB = cards[nextFlipped[1]];

      if (cardA.num === cardB.num) {
        playStarCollectSfx();
        setTimeout(() => playMatchSuccessSfx(), 80);
        g.correct();
        setMatched(m => [...m, cardA.num]);
        setFlipped([]);
        addCoins(1);
      } else {
        g.miss();
        setTimeout(() => setFlipped([]), 850);
      }
    }
  };

  const won = matched.length === pairsCount;

  return (
    <div className="space-y-4 text-center">
      {/* رأس اللعبة واختيار عدد البطاقات */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-2 p-2.5 rounded-2xl bg-secondary/40 border border-border/60">
        <div className="text-right">
          <h4 className="font-extrabold text-sm text-foreground flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-accent" />
            <span>بطاقات السور المباركة (من يس إلى الناس)</span>
          </h4>
          <span className="text-[11px] text-muted-foreground">
            الحركات: {moves} • المطابقات: {matched.length}/{pairsCount}
          </span>
        </div>

        {/* عدد البطاقات */}
        <div className="flex items-center gap-1 p-1 rounded-xl bg-card border border-border text-xs font-bold">
          <span className="text-[10px] text-muted-foreground px-1 hidden min-[450px]:inline">العدد:</span>
          {[
            { label: "12 بطاقة", count: 6 },
            { label: "16 بطاقة", count: 8 },
            { label: "20 بطاقة", count: 10 },
          ].map((d) => (
            <button
              key={d.count}
              onClick={() => handleDifficulty(d.count)}
              className={`px-2 py-1 rounded-lg transition-all text-[11px] ${pairsCount === d.count
                ? "btn-gold font-black shadow-sm"
                : "text-muted-foreground hover:text-foreground"
                }`}
            >
              {d.label}
            </button>
          ))}
        </div>
      </div>

      <p className="text-muted-foreground text-xs sm:text-sm font-semibold">
        اقلب البطاقات وطابق كل سورتين متماثلتين من سور ربع يس والأجزاء الأخيرة
      </p>

      {/* شبكة البطاقات الفخمة */}
      <div
        className={`grid gap-2 sm:gap-3 ${pairsCount === 6
          ? "grid-cols-3 sm:grid-cols-4"
          : pairsCount === 8
            ? "grid-cols-4"
            : "grid-cols-4 sm:grid-cols-5"
          }`}
      >
        {cards.map((c, i) => {
          const isFlipped = flipped.includes(i);
          const isMatched = matched.includes(c.num);
          const isOpen = isFlipped || isMatched;

          return (
            <button
              key={c.id}
              onClick={() => flip(i)}
              disabled={isOpen}
              className={`relative aspect-[3/4] sm:aspect-square rounded-2xl p-2 flex flex-col items-center justify-between border-2 transition-all duration-200 transform active:scale-95 select-none ${isMatched
                ? "border-emerald-500 bg-emerald-500/15 ring-2 ring-emerald-400/40 shadow-md shadow-emerald-500/20 scale-[0.98]"
                : isOpen
                  ? "border-accent bg-gradient-to-br from-card via-card to-accent/15 shadow-xl shadow-accent/20 scale-105"
                  : "border-amber-400/35 bg-gradient-to-br from-emerald-950 via-teal-950 to-slate-950 hover:border-amber-400/80 hover:shadow-lg hover:shadow-amber-500/15"
                }`}
            >
              {isOpen ? (
                <>
                  {/* الرأس: رقم ونوع السورة */}
                  <div className="w-full flex items-center justify-between text-[9px] font-extrabold">
                    <span className="px-1.5 py-0.5 rounded-full bg-accent/20 text-accent">
                      {c.num}
                    </span>
                    <span className="text-muted-foreground">{c.type}</span>
                  </div>

                  {/* المنتصف: اسم السورة بفونت فخم */}
                  <div className="my-auto py-1 text-center">
                    <span className="font-amiri font-black text-sm sm:text-lg text-foreground block leading-tight">
                      {c.name}
                    </span>
                    {isMatched && (
                      <span className="text-[10px] font-black text-emerald-400 block mt-0.5 animate-in zoom-in-50">
                        متطابقة
                      </span>
                    )}
                  </div>

                  {/* الأسفل: عدد الآيات */}
                  <div className="w-full text-center text-[10px] font-bold text-muted-foreground border-t border-border/40 pt-1">
                    {c.ayahCount} آيات
                  </div>
                </>
              ) : (
                /* وجه البطاقة المغلق: تصميم إسلامي ملكي فاخر */
                <div className="w-full h-full flex flex-col items-center justify-center gap-1.5">
                  <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-2xl bg-amber-400/10 border border-amber-400/30 flex items-center justify-center text-amber-400 shadow-inner group-hover:scale-110 transition-transform">
                    <BookOpen className="w-4 h-4 sm:w-5 sm:h-5 text-amber-300" />
                  </div>
                  <span className="text-[10px] sm:text-xs font-black text-amber-300/80 tracking-widest">
                    مصحف
                  </span>
                </div>
              )}
            </button>
          );
        })}
      </div>

      <GameHud g={g} />

      {/* بطاقة الفوز والاحتفال */}
      {won && (
        <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-emerald-500/15 via-accent/15 to-emerald-500/15 border-2 border-emerald-500/40 space-y-3 animate-in fade-in zoom-in-95">
          <div className="flex items-center justify-center gap-2 font-black text-lg sm:text-xl text-emerald-400">
            <Trophy className="w-6 h-6 text-amber-400 animate-bounce" />
            <span>ما شاء الله! طابقت جميع البطاقات بنجاح بطل!</span>
          </div>
          <p className="text-xs text-muted-foreground font-bold">
            أنهيت اللعبة في {moves} حركة • كسبت نجوم إضافية لحسابك
          </p>
          <button
            onClick={() => {
              setCards(build(pairsCount));
              setMatched([]);
              setFlipped([]);
              setMoves(0);
              g.reset();
            }}
            className="btn-gold mx-auto px-6 py-2.5 rounded-xl font-bold flex items-center gap-2 shadow-lg hover:scale-105 active:scale-95 transition-all"
          >
            <RefreshCw className="w-4 h-4" /> العب جولة جديدة بسور أخرى
          </button>
        </div>
      )}
    </div>
  );
}

function WhichEngine({ def, minSurah }: { def: GameDef; minSurah: number }) {
  const pool = poolFor(def, minSurah);
  const orderRef = useRef(shuffle(pool));
  const pair = () => {
    if (!orderRef.current.length) orderRef.current = shuffle(pool);
    const a = orderRef.current.pop() || pool[0];
    const diff = pool.filter(x => x.ayahCount !== a.ayahCount);
    const b = diff.length ? diff[Math.floor(Math.random() * diff.length)] : pool.find(x => x.number !== a.number)!;
    return shuffle([a, b]);
  };
  const [two, setTwo] = useState(pair);
  const [round, setRound] = useState(0);
  const [qNum, setQNum] = useState(1);
  const [reveal, setReveal] = useState(false);
  const g = useGame();
  const finished = qNum > ROUNDS;
  const next = (nn: number) => { setReveal(false); setQNum(nn); if (nn <= ROUNDS) { setTwo(pair()); setRound(r => r + 1); } };
  const left = useRoundTimer(round, 8, () => { g.miss(); setReveal(true); window.setTimeout(() => next(qNum + 1), 1100); }, !reveal && !finished);
  const choose = (s: typeof SURAHS[number]) => {
    if (reveal || finished) return;
    const other = two.find(x => x.number !== s.number)!;
    if (s.ayahCount > other.ayahCount) g.correct(); else g.miss();
    setReveal(true);
    window.setTimeout(() => next(qNum + 1), 1100);
  };
  const replay = () => { g.reset(); setQNum(1); setTwo(pair()); setRound(r => r + 1); };
  if (finished) return <ResultCard g={g} onReplay={replay} />;
  const maxCount = Math.max(...two.map(s => s.ayahCount));
  return (
    <div className="space-y-3 sm:space-y-4 text-center">
      <SessionBar q={qNum} />
      <p className="text-muted-foreground text-base sm:text-lg font-medium">أيّ سورة عدد آياتها أكثر؟</p>
      <TimerBar left={left} seconds={8} />
      <div className="grid grid-cols-2 gap-2 sm:gap-3">
        {two.map(s => (
          <button key={s.number} onClick={() => choose(s)}
            className={`p-4 sm:p-6 rounded-2xl border-2 font-black text-lg sm:text-xl active:scale-95 transition-all shadow-sm ${reveal && s.ayahCount === maxCount ? "bg-emerald-500/20 border-emerald-500 text-emerald-500 shadow-emerald-500/20" : "bg-secondary/80 border-border hover:border-amber-400 hover:bg-secondary text-foreground"}`}>
            <span className="block">{s.name}</span>
            {reveal && <span className="block mt-1 text-xs sm:text-sm font-extrabold text-muted-foreground">{s.ayahCount} آيات</span>}
          </button>
        ))}
      </div>
      <GameHud g={g} />
    </div>
  );
}

function QuizEngine({ def, minSurah }: { def: GameDef; minSurah: number }) {
  const pool = poolFor(def, minSurah);
  const orderRef = useRef(shuffle(pool));
  const make = () => {
    if (!orderRef.current.length) orderRef.current = shuffle(pool);
    const s = orderRef.current.pop() || pool[0];
    const opts = new Set<number>([s.ayahCount]);
    // خيارات أقرب للإجابة الصحيحة (فروق أصغر = سؤال أصعب)
    for (const d of shuffle([-2, -1, 1, 2])) {
      const v = s.ayahCount + d;
      if (v >= 1) opts.add(v);
      if (opts.size === 4) break;
    }
    return { s, opts: shuffle([...opts]) };
  };
  const [q, setQ] = useState(make);
  const [round, setRound] = useState(0);
  const [qNum, setQNum] = useState(1);
  const [reveal, setReveal] = useState(false);
  const [chosen, setChosen] = useState<number | null>(null);
  const g = useGame();
  const finished = qNum > ROUNDS;
  const next = (nn: number) => { setReveal(false); setChosen(null); setQNum(nn); if (nn <= ROUNDS) { setQ(make()); setRound(r => r + 1); } };
  const left = useRoundTimer(round, 8, () => { g.miss(); setReveal(true); window.setTimeout(() => next(qNum + 1), 1100); }, !reveal && !finished);
  const answer = (n: number) => {
    if (reveal || finished) return;
    setChosen(n);
    if (n === q.s.ayahCount) g.correct(); else g.miss();
    setReveal(true);
    window.setTimeout(() => next(qNum + 1), 1100);
  };
  const replay = () => { g.reset(); setQNum(1); setQ(make()); setRound(r => r + 1); };
  if (finished) return <ResultCard g={g} onReplay={replay} />;
  return (
    <div className="space-y-3 sm:space-y-4 text-center">
      <SessionBar q={qNum} />
      <p className="text-foreground text-base sm:text-lg font-bold">كم عدد آيات سورة <span className="text-accent">{q.s.name}</span>؟</p>
      <TimerBar left={left} seconds={8} />
      <div className="grid grid-cols-2 gap-2 sm:gap-3">
        {q.opts.map((n, i) => {
          const cls = reveal && n === q.s.ayahCount ? "bg-emerald-500/20 border-emerald-500 text-emerald-500 shadow-emerald-500/20"
            : reveal && n === chosen ? "bg-rose-500/20 border-rose-500 text-rose-500"
              : "bg-secondary/80 border-border hover:border-amber-400 hover:bg-secondary text-foreground shadow-sm";
          return <button key={i} onClick={() => answer(n)} className={`p-4 sm:p-5 rounded-2xl border-2 font-black text-xl sm:text-2xl active:scale-95 transition-all ${cls}`}>{n}</button>;
        })}
      </div>
      <GameHud g={g} />
    </div>
  );
}

function ServerQuizEngine({ def }: { def: GameDef }) {
  const [pool, setPool] = useState<ServerQuestion[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // حاولنا جلب الأسئلة مسبقاً في useEffect الأساسي، نأخذها من المخزن الآن
    const localPool = getLocalQuizPool();
    setPool(localPool);
    setLoading(false);
  }, []);

  const orderRef = useRef<ServerQuestion[]>([]);
  const make = (): ServerQuestion | null => {
    if (pool.length === 0) return null;
    if (!orderRef.current.length) {
      orderRef.current = shuffle([...pool]);
    }
    return orderRef.current.pop() || null;
  };

  const [q, setQ] = useState<ServerQuestion | null>(null);
  const [round, setRound] = useState(0);
  const [qNum, setQNum] = useState(1);
  const [reveal, setReveal] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);
  const g = useGame();

  useEffect(() => {
    if (!loading && pool.length > 0 && !q) {
      setQ(make());
    }
  }, [loading, pool, q]);

  const finished = qNum > ROUNDS;
  const next = (nn: number) => {
    setReveal(false);
    setChosen(null);
    setQNum(nn);
    if (nn <= ROUNDS) {
      setQ(make());
      setRound(r => r + 1);
    }
  };
  const left = useRoundTimer(round, 12, () => {
    g.miss();
    setReveal(true);
    if (q) markQuestionAsAnswered(q.id);
    window.setTimeout(() => next(qNum + 1), 1500);
  }, !reveal && !finished && q !== null);

  const answer = (ans: string) => {
    if (reveal || finished || !q) return;
    setChosen(ans);
    if (ans === q.correct_answer) g.correct(); else g.miss();
    setReveal(true);
    markQuestionAsAnswered(q.id);
    window.setTimeout(() => next(qNum + 1), 1500);
  };

  const replay = () => { g.reset(); setQNum(1); setQ(make()); setRound(r => r + 1); };

  if (loading) return <div className="p-8 text-center text-muted-foreground font-bold">جاري تحميل الأسئلة الذكية...</div>;
  if (pool.length === 0) return <div className="p-8 text-center text-destructive font-bold">لم نتمكن من جلب الأسئلة! الرجاء الاتصال بالإنترنت أو المحاولة لاحقاً.</div>;

  if (finished) return <ResultCard g={g} onReplay={replay} />;
  if (!q) return null;

  return (
    <div className="space-y-3 sm:space-y-4 text-center">
      <SessionBar q={qNum} />
      <p className="text-foreground text-base sm:text-lg font-bold leading-relaxed">{q.question}</p>
      <TimerBar left={left} seconds={12} />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-3">
        {q.options.map((opt, i) => {
          const cls = reveal && opt === q.correct_answer ? "bg-emerald-500/20 border-emerald-500 text-emerald-500 shadow-emerald-500/20"
            : reveal && opt === chosen ? "bg-rose-500/20 border-rose-500 text-rose-500"
              : "bg-secondary/80 border-border hover:border-amber-400 hover:bg-secondary text-foreground shadow-sm";
          return <button key={i} onClick={() => answer(opt)} className={`p-4 sm:p-5 rounded-2xl border-2 font-black text-lg active:scale-95 transition-all ${cls}`}>{opt}</button>;
        })}
      </div>
      <GameHud g={g} />
    </div>
  );
}

function CountEngine({ def, minSurah }: { def: GameDef; minSurah: number }) {
  const pool = poolFor(def, minSurah);
  const orderRef = useRef(shuffle(pool));
  const make = () => {
    if (!orderRef.current.length) orderRef.current = shuffle(pool);
    const s = orderRef.current.pop() || pool[0];
    const wrong = shuffle(pool.filter(x => x.ayahCount !== s.ayahCount)).slice(0, 3);
    return { s, opts: shuffle([s, ...wrong]) };
  };
  const [q, setQ] = useState(make);
  const [round, setRound] = useState(0);
  const [qNum, setQNum] = useState(1);
  const [reveal, setReveal] = useState(false);
  const [chosen, setChosen] = useState<number | null>(null);
  const g = useGame();
  const finished = qNum > ROUNDS;
  const next = (nn: number) => { setReveal(false); setChosen(null); setQNum(nn); if (nn <= ROUNDS) { setQ(make()); setRound(r => r + 1); } };
  const left = useRoundTimer(round, 9, () => { g.miss(); setReveal(true); window.setTimeout(() => next(qNum + 1), 1100); }, !reveal && !finished);
  const choose = (n: number) => {
    if (reveal || finished) return;
    setChosen(n);
    if (n === q.s.number) g.correct(); else g.miss();
    setReveal(true);
    window.setTimeout(() => next(qNum + 1), 1100);
  };
  const replay = () => { orderRef.current = shuffle(pool); g.reset(); setQNum(1); setQ(make()); setRound(r => r + 1); };
  if (finished) return <ResultCard g={g} onReplay={replay} />;
  return (
    <div className="space-y-3 sm:space-y-4 text-center">
      <SessionBar q={qNum} />
      <p className="text-foreground text-base sm:text-lg font-bold">أيّ سورة عدد آياتها <span className="text-accent">{q.s.ayahCount}</span>؟</p>
      <TimerBar left={left} seconds={9} />
      <div className="grid grid-cols-2 gap-2 sm:gap-3">
        {q.opts.map(s => {
          const cls = reveal && s.number === q.s.number ? "bg-emerald-500/20 border-emerald-500 text-emerald-500 shadow-emerald-500/20"
            : reveal && s.number === chosen ? "bg-rose-500/20 border-rose-500 text-rose-500"
              : "bg-secondary/80 border-border hover:border-amber-400 hover:bg-secondary text-foreground shadow-sm";
          return (
            <button key={s.number} onClick={() => choose(s.number)} className={`p-3 sm:p-5 rounded-2xl border-2 font-black text-base sm:text-lg active:scale-95 transition-all min-h-[55px] sm:min-h-[70px] ${cls}`}>
              {s.name}{reveal && <span className="mr-1 text-xs font-extrabold text-muted-foreground">({s.ayahCount} آيات)</span>}
            </button>
          );
        })}
      </div>
      <GameHud g={g} />
    </div>
  );
}

function NextAyahEngine({ def, minSurah }: { def: GameDef; minSurah: number }) {
  const { corpus, failed, retry } = useCorpus();
  if (!corpus) return <CorpusGate failed={failed} retry={retry} />;
  return <NextAyahPlay corpus={corpus} def={def} minSurah={minSurah} />;
}
function NextAyahPlay({ corpus, def, minSurah }: { corpus: SurahText[], def: GameDef, minSurah: number }) {
  const pool = poolFor(def, minSurah).map(s => s.number);
  const eligible = corpus.filter(c => c.ayahs.length >= 3 && pool.includes(c.app));
  const orderRef = useRef(shuffle(eligible));
  const usedAyahsRef = useRef<Set<string>>(new Set());

  const getNext = () => {
    if (!orderRef.current.length) orderRef.current = shuffle(eligible);
    return orderRef.current.pop() || eligible[0];
  };

  const make = (prevApp?: number) => {
    let s = getNext();
    if (s.app === prevApp && eligible.length > 1) s = getNext();
    let promptAyah = s.ayahs[0];
    let answerAyah = s.ayahs[1];

    for (let t = 0; t < 20; t++) {
      const i = Math.floor(Math.random() * (s.ayahs.length - 1));
      promptAyah = s.ayahs[i];
      answerAyah = s.ayahs[i + 1];
      if (!usedAyahsRef.current.has(promptAyah.text)) {
        usedAyahsRef.current.add(promptAyah.text);
        break;
      }
      s = getNext();
    }

    const distract = shuffle(s.ayahs.filter(a => a.n !== answerAyah.n && a.n !== promptAyah.n)).slice(0, 2);
    const others = shuffle(eligible.filter(c => c.app !== s.app));
    for (const o of others) {
      if (distract.length >= 2) break;
      const a = o.ayahs[Math.floor(Math.random() * o.ayahs.length)];
      if (a.text !== answerAyah.text && !distract.some(d => d.text === a.text)) distract.push(a);
    }
    return { s, prompt: promptAyah, opts: shuffle([answerAyah, ...distract]), answer: answerAyah };
  };

  const [q, setQ] = useState(() => make());
  const [qNum, setQNum] = useState(1);
  const [reveal, setReveal] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);
  const g = useGame();
  const finished = qNum > ROUNDS;

  const next = (nn: number) => {
    setReveal(false);
    setChosen(null);
    setQNum(nn);
    if (nn <= ROUNDS) setQ(make(q.s.app));
  };

  const answerTap = (text: string) => {
    if (reveal || finished) return;
    setChosen(text);
    if (text === q.answer.text) g.correct(); else g.miss();
    setReveal(true);
    window.setTimeout(() => next(qNum + 1), text === q.answer.text ? 700 : 1600);
  };

  const replay = () => {
    usedAyahsRef.current.clear();
    g.reset();
    setQNum(1);
    setQ(make());
  };

  if (finished) return <ResultCard g={g} onReplay={replay} />;

  return (
    <div className="space-y-4 text-center">
      <SessionBar q={qNum} />
      <p className="text-muted-foreground text-sm">من سورة <b className="text-accent">{q.s.name}</b> — ما الآية التالية؟</p>
      <div className="p-4 rounded-2xl bg-accent/10 border border-accent/40 font-amiri text-xl leading-loose text-foreground game-content">{q.prompt.text}</div>
      <div className="grid gap-2">
        {q.opts.map((a, i) => {
          const cls = reveal && a.text === q.answer.text ? "bg-success/20 border-success/60 text-success"
            : reveal && a.text === chosen ? "bg-destructive/20 border-destructive/60 text-destructive"
              : "bg-secondary border-border hover:border-accent/50 text-secondary-foreground";
          return <button key={i} onClick={() => answerTap(a.text)} className={`p-3 rounded-xl border text-right font-amiri text-lg leading-relaxed active:scale-[0.98] transition-colors game-option ${cls}`}>{a.text}</button>;
        })}
      </div>
      <GameHud g={g} />
    </div>
  );
}

function PrevAyahEngine({ def, minSurah }: { def: GameDef; minSurah: number }) {
  const { corpus, failed, retry } = useCorpus();
  if (!corpus) return <CorpusGate failed={failed} retry={retry} />;
  return <PrevAyahPlay corpus={corpus} def={def} minSurah={minSurah} />;
}

function PrevAyahPlay({ corpus, def, minSurah }: { corpus: SurahText[], def: GameDef, minSurah: number }) {
  const pool = poolFor(def, minSurah).map(s => s.number);
  const eligible = corpus.filter(c => c.ayahs.length >= 3 && pool.includes(c.app));
  const orderRef = useRef(shuffle(eligible));
  const usedAyahsRef = useRef<Set<string>>(new Set());

  const getNext = () => {
    if (!orderRef.current.length) orderRef.current = shuffle(eligible);
    return orderRef.current.pop() || eligible[0];
  };

  const make = (prevApp?: number) => {
    let s = getNext();
    if (s.app === prevApp && eligible.length > 1) s = getNext();
    let promptAyah = s.ayahs[1];
    let answerAyah = s.ayahs[0];

    for (let t = 0; t < 20; t++) {
      const i = Math.floor(Math.random() * (s.ayahs.length - 1)) + 1;
      promptAyah = s.ayahs[i];
      answerAyah = s.ayahs[i - 1];
      if (!usedAyahsRef.current.has(promptAyah.text)) {
        usedAyahsRef.current.add(promptAyah.text);
        break;
      }
      s = getNext();
    }

    const distract = shuffle(s.ayahs.filter(a => a.n !== answerAyah.n && a.n !== promptAyah.n)).slice(0, 2);
    const others = shuffle(eligible.filter(c => c.app !== s.app));
    for (const o of others) {
      if (distract.length >= 2) break;
      const a = o.ayahs[Math.floor(Math.random() * o.ayahs.length)];
      if (a.text !== answerAyah.text && !distract.some(d => d.text === a.text)) distract.push(a);
    }
    return { s, prompt: promptAyah, opts: shuffle([answerAyah, ...distract]), answer: answerAyah };
  };

  const [q, setQ] = useState(() => make());
  const [qNum, setQNum] = useState(1);
  const [reveal, setReveal] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);
  const g = useGame();
  const finished = qNum > ROUNDS;

  const next = (nn: number) => {
    setReveal(false);
    setChosen(null);
    setQNum(nn);
    if (nn <= ROUNDS) setQ(make(q.s.app));
  };

  const answerTap = (text: string) => {
    if (reveal || finished) return;
    setChosen(text);
    if (text === q.answer.text) g.correct(); else g.miss();
    setReveal(true);
    window.setTimeout(() => next(qNum + 1), text === q.answer.text ? 700 : 1600);
  };

  const replay = () => {
    usedAyahsRef.current.clear();
    g.reset();
    setQNum(1);
    setQ(make());
  };

  if (finished) return <ResultCard g={g} onReplay={replay} />;

  return (
    <div className="space-y-4 text-center">
      <SessionBar q={qNum} />
      <p className="text-muted-foreground text-sm">من سورة <b className="text-accent">{q.s.name}</b> — ما الآية السابقة؟</p>
      <div className="p-4 rounded-2xl bg-accent/10 border border-accent/40 font-amiri text-xl leading-loose text-foreground game-content">{q.prompt.text}</div>
      <div className="grid gap-2">
        {q.opts.map((a, i) => {
          const cls = reveal && a.text === q.answer.text ? "bg-success/20 border-success/60 text-success"
            : reveal && a.text === chosen ? "bg-destructive/20 border-destructive/60 text-destructive"
              : "bg-secondary border-border hover:border-accent/50 text-secondary-foreground";
          return <button key={i} onClick={() => answerTap(a.text)} className={`p-3 rounded-xl border text-right font-amiri text-lg leading-relaxed active:scale-[0.98] transition-colors game-option ${cls}`}>{a.text}</button>;
        })}
      </div>
      <GameHud g={g} />
    </div>
  );
}

function WhichSurahEngine({ def, minSurah }: { def: GameDef; minSurah: number }) {
  const { corpus, failed, retry } = useCorpus();
  if (!corpus) return <CorpusGate failed={failed} retry={retry} />;
  return <WhichSurahPlay corpus={corpus} def={def} minSurah={minSurah} />;
}
function WhichSurahPlay({ corpus, def, minSurah }: { corpus: SurahText[], def: GameDef, minSurah: number }) {
  const pool = poolFor(def, minSurah).map(s => s.number);
  const eligible = corpus.filter(c => pool.includes(c.app));
  const orderRef = useRef(shuffle(eligible));
  const usedAyahsRef = useRef<Set<string>>(new Set());

  const getNext = () => {
    if (!orderRef.current.length) orderRef.current = shuffle(eligible);
    return orderRef.current.pop() || eligible[0];
  };

  const make = (prevApp?: number) => {
    let s = getNext();
    if (s.app === prevApp && eligible.length > 1) s = getNext();
    const ayahs = s.ayahs.filter(a => !(s.std === 1 && a.n === 1));
    const cleanAyahs = ayahs.filter(a => !usedAyahsRef.current.has(a.text));
    const a = (cleanAyahs.length ? cleanAyahs[Math.floor(Math.random() * cleanAyahs.length)] : ayahs[0]) || s.ayahs[0];
    usedAyahsRef.current.add(a.text);

    const others = shuffle(eligible.filter(c => c.app !== s.app)).slice(0, 3);
    return { text: a.text, answer: s, opts: shuffle([s, ...others]) };
  };

  const [q, setQ] = useState(() => make());
  const [qNum, setQNum] = useState(1);
  const [reveal, setReveal] = useState(false);
  const [chosen, setChosen] = useState<number | null>(null);
  const g = useGame();
  const finished = qNum > ROUNDS;

  const next = (nn: number) => {
    setReveal(false);
    setChosen(null);
    setQNum(nn);
    if (nn <= ROUNDS) setQ(make(q.answer.app));
  };

  const choose = (app: number) => {
    if (reveal || finished) return;
    setChosen(app);
    if (app === q.answer.app) g.correct(); else g.miss();
    setReveal(true);
    window.setTimeout(() => next(qNum + 1), 1100);
  };

  const replay = () => {
    usedAyahsRef.current.clear();
    g.reset();
    setQNum(1);
    setQ(make());
  };

  if (finished) return <ResultCard g={g} onReplay={replay} />;

  return (
    <div className="space-y-3 sm:space-y-4 text-center">
      <SessionBar q={qNum} />
      <p className="text-muted-foreground text-sm sm:text-base font-bold">من أيّ سورة هذه الآية الكريمة؟</p>
      <div className="p-4 rounded-2xl bg-accent/10 border border-accent/40 font-amiri text-lg sm:text-2xl leading-loose text-foreground game-content">{q.text}</div>
      <div className="grid grid-cols-2 gap-2 sm:gap-3">
        {q.opts.map(s => {
          const cls = reveal && s.app === q.answer.app ? "bg-success/20 border-success/60 text-success"
            : reveal && s.app === chosen ? "bg-destructive/20 border-destructive/60 text-destructive"
              : "bg-secondary border-border hover:border-accent/50 text-secondary-foreground";
          return <button key={s.app} onClick={() => choose(s.app)} className={`p-3 sm:p-5 rounded-xl border font-bold text-base sm:text-lg active:scale-95 transition-colors min-h-[55px] sm:min-h-[70px] ${cls}`}>{s.name}</button>;
        })}
      </div>
      <GameHud g={g} />
    </div>
  );
}

function SurahAudioEngine({ def, minSurah }: { def: GameDef; minSurah: number }) {
  const [source, setSource] = useState<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [duration, setDuration] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [question, setQuestion] = useState<{ surah: { number: number; name: string }; options: { number: number; name: string }[] } | null>(null);
  const [feedback, setFeedback] = useState<"correct" | "wrong" | null>(null);
  const [round, setRound] = useState(1);
  const g = useGame();
  const deckRef = useRef<typeof SURAHS>([]);

  const makeQuestion = () => {
    let available = poolFor(def, minSurah);
    if (!available || available.length === 0) {
      available = SURAHS.filter(s => s.number === 1 || (s.number >= 78 && s.number <= 114));
    }
    if (deckRef.current.length === 0) {
      deckRef.current = shuffle([...available]);
    }
    const correct0 = deckRef.current.pop() || available[0] || SURAHS[0];
    const optionPool = neighborPool(def, correct0.number, 4);
    const others = shuffle(optionPool.filter(s => s.number !== correct0.number)).slice(0, 3);
    while (others.length < 3) {
      const extra = SURAHS.find(s => s.number !== correct0.number && !others.some(o => o.number === s.number));
      if (extra) others.push(extra); else break;
    }
    return { surah: correct0, options: shuffle([correct0, ...others].map((s) => ({ number: s.number, name: s.name }))) };
  };

  useEffect(() => {
    deckRef.current = [];
    setQuestion(makeQuestion());
    setSelected(null);
    setFeedback(null);
    setRound(1);
  }, [minSurah, def.engine]);

  useEffect(() => {
    if (!question) return;
    const primaryUrl = getSurahAudioUrl(question.surah.number);
    const fallbackUrl = getFallbackAudioUrl(question.surah.number);
    let triedFallback = false;

    const audio = new Audio(primaryUrl);
    audio.preload = "auto";

    const syncDuration = () => setDuration(Number.isFinite(audio.duration) ? audio.duration : 0);
    const onTimeUpdate = () => setElapsed(audio.currentTime || 0);
    const onPlay = () => { setIsPlaying(true); setBuffering(false); };
    const onPause = () => { setIsPlaying(false); setBuffering(false); };
    const onWaiting = () => setBuffering(true);
    const onCanPlay = () => setBuffering(false);
    const onEnded = () => {
      setIsPlaying(false);
      setBuffering(false);
      setElapsed(Number.isFinite(audio.duration) ? audio.duration : 0);
    };
    const onError = () => {
      if (!triedFallback) {
        triedFallback = true;
        audio.src = fallbackUrl;
        audio.load();
      } else {
        setIsPlaying(false);
        setBuffering(false);
        toast({ title: "تعذّر تشغيل الصوت", description: "تحقق من اتصالك بالإنترنت وحاول مرة أخرى.", variant: "destructive" });
      }
    };

    audio.addEventListener("loadedmetadata", syncDuration);
    audio.addEventListener("durationchange", syncDuration);
    audio.addEventListener("timeupdate", onTimeUpdate);
    audio.addEventListener("play", onPlay);
    audio.addEventListener("pause", onPause);
    audio.addEventListener("waiting", onWaiting);
    audio.addEventListener("stalled", onWaiting);
    audio.addEventListener("canplay", onCanPlay);
    audio.addEventListener("playing", onCanPlay);
    audio.addEventListener("ended", onEnded);
    audio.addEventListener("error", onError);

    setSource(audio);
    setIsPlaying(false);
    setBuffering(false);
    setElapsed(0);
    setDuration(0);

    return () => {
      audio.removeEventListener("loadedmetadata", syncDuration);
      audio.removeEventListener("durationchange", syncDuration);
      audio.removeEventListener("timeupdate", onTimeUpdate);
      audio.removeEventListener("play", onPlay);
      audio.removeEventListener("pause", onPause);
      audio.removeEventListener("waiting", onWaiting);
      audio.removeEventListener("stalled", onWaiting);
      audio.removeEventListener("canplay", onCanPlay);
      audio.removeEventListener("playing", onCanPlay);
      audio.removeEventListener("ended", onEnded);
      audio.removeEventListener("error", onError);
      audio.pause();
      audio.src = "";
    };
  }, [question]);

  const playAudio = async () => {
    if (!source || !question) return;
    if (isPlaying) {
      source.pause();
      return;
    }
    // لو المقطع انتهى، ابدأ من الأول
    if (source.ended || (duration > 0 && source.currentTime >= duration - 0.25)) {
      source.currentTime = 0;
      setElapsed(0);
    }
    setBuffering(true);
    try {
      await source.play();
    } catch (err) {
      if ((err as DOMException)?.name === "AbortError") { setBuffering(false); return; }
      // إعادة المحاولة من سيرفر التطبيق (Hugging Face) نفسه
      source.src = getFallbackAudioUrl(question.surah.number);
      source.load();
      try {
        await source.play();
      } catch {
        setBuffering(false);
        toast({ title: "تعذّر تشغيل الصوت", description: "تحقق من اتصالك بالإنترنت وسيعمل الصوت تلقائياً.", variant: "destructive" });
      }
    }
  };

  const seekTo = (value: number) => {
    if (!source || !Number.isFinite(source.duration)) return;
    const clamped = Math.max(0, Math.min(source.duration, value));
    source.currentTime = clamped;
    setElapsed(clamped);
  };

  const restartAudio = () => {
    if (!source || !question) return;
    source.currentTime = 0;
    setElapsed(0);
    if (!isPlaying) void playAudio();
  };

  const choose = (number: number) => {
    if (!question || feedback) return;
    if (source) {
      source.pause();
      setIsPlaying(false);
    }
    setSelected(number);
    const correct = number === question.surah.number;
    if (correct) g.correct(); else g.miss();
    setFeedback(correct ? "correct" : "wrong");
    window.setTimeout(() => {
      setQuestion(makeQuestion());
      setSelected(null);
      setFeedback(null);
      setRound(r => r + 1);
    }, 1200);
  };

  if (!question) return <div className="text-center py-8 text-sm text-muted-foreground">جارٍ تحضير اللعبة...</div>;
  const finished = round > ROUNDS;
  if (finished) return <ResultCard g={g} onReplay={() => {
    deckRef.current = [];
    g.reset();
    setQuestion(makeQuestion());
    setSelected(null);
    setFeedback(null);
    setRound(1);
  }} />;

  return (
    <div className="space-y-4 text-center">
      <SessionBar q={round} />
      <p className="text-foreground text-lg font-bold">اسمع السورة الكريمة واختر اسمها</p>
      <div className="py-2">
        <button
          onClick={playAudio}
          className={`mx-auto w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-gradient-to-tr from-accent to-amber-500 text-accent-foreground flex items-center justify-center shadow-xl active:scale-95 transition-all hover:brightness-110 ${isPlaying ? "ring-4 ring-amber-400 scale-105" : ""}`}
          title={isPlaying ? "إيقاف مؤقت" : "تشغيل الصوت"}
        >
          {buffering
            ? <Loader2 className="w-10 h-10 sm:w-12 sm:h-12 animate-spin" />
            : <Headphones className={`w-10 h-10 sm:w-12 sm:h-12 ${isPlaying ? "animate-bounce" : "animate-pulse"}`} />}
        </button>
        <span className="block mt-2 text-xs font-bold text-muted-foreground">
          {buffering ? "جارٍ تحميل الصوت... ⏳" : isPlaying ? "جاري الاستماع... (اضغط للإيقاف) ⏸" : "اضغط للاستماع"}
        </span>

        <div className="mx-auto mt-3 w-full max-w-xs space-y-1">
          <input
            type="range"
            min={0}
            max={duration || 0}
            step={0.1}
            value={Math.min(elapsed, duration || 0)}
            onChange={(e) => seekTo(Number(e.target.value))}
            disabled={!duration}
            aria-label="شريط تقدم الصوت"
            className="h-2 w-full cursor-pointer appearance-none rounded-full bg-border accent-amber-500 disabled:cursor-not-allowed disabled:opacity-40"
          />
          <div className="flex items-center justify-between text-[11px] font-bold tabular-nums text-muted-foreground">
            <span>{fmtTime(elapsed)}</span>
            <button
              onClick={restartAudio}
              disabled={!duration}
              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 transition-colors hover:text-foreground disabled:opacity-40"
              title="إعادة من البداية"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              إعادة
            </button>
            <span>{fmtTime(duration)}</span>
          </div>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:gap-3">
        {question.options.map(o => {
          const cls = feedback && o.number === question.surah.number ? "bg-success/20 border-success/60 text-success"
            : feedback && o.number === selected ? "bg-destructive/20 border-destructive/60 text-destructive"
              : "bg-secondary border-border hover:border-accent/50 text-secondary-foreground";
          return (
            <button key={o.number} onClick={() => choose(o.number)} className={`p-3 sm:p-5 rounded-xl border font-bold text-base sm:text-lg active:scale-95 transition-colors min-h-[55px] sm:min-h-[70px] ${cls}`}>
              {o.name}
            </button>
          );
        })}
      </div>
      <GameHud g={g} />
    </div>
  );
}

function MissingWordEngine({ def, minSurah }: { def: GameDef; minSurah: number }) {
  const { corpus, failed, retry } = useCorpus();
  if (!corpus) return <CorpusGate failed={failed} retry={retry} />;
  return <MissingWordPlay corpus={corpus} def={def} minSurah={minSurah} />;
}
function MissingWordPlay({ corpus, def, minSurah }: { corpus: SurahText[], def: GameDef, minSurah: number }) {
  const pool = poolFor(def, minSurah).map(s => s.number);
  const eligible = corpus.filter(c => pool.includes(c.app) && c.ayahs.some(a => a.text.split(" ").length >= 4));
  const orderRef = useRef(shuffle(eligible));
  const usedAyahsRef = useRef<Set<string>>(new Set());

  const getNext = () => {
    if (!orderRef.current.length) orderRef.current = shuffle(eligible);
    return orderRef.current.pop() || eligible[0];
  };

  const make = () => {
    let s = getNext();
    let a = s.ayahs[0];
    let words = a.text.split(" ");
    let hiddenIdx = 0;
    let answer = "";

    for (let attempt = 0; attempt < 30; attempt++) {
      const ayahs = s.ayahs.filter(x => x.text.split(" ").length >= 4);
      if (ayahs.length) {
        a = ayahs[Math.floor(Math.random() * ayahs.length)];
        const key = `${s.app}-${a.n}`;
        if (!usedAyahsRef.current.has(key)) {
          usedAyahsRef.current.add(key);
          words = a.text.split(" ");
          for (let i = 0; i < 5; i++) {
            hiddenIdx = Math.floor(Math.random() * (words.length - 1)) + 1;
            answer = words[hiddenIdx];
            if (answer.length >= 3) break;
          }
          break;
        }
      }
      s = getNext();
    }

    if (!answer) {
      hiddenIdx = Math.min(1, words.length - 1);
      answer = words[hiddenIdx] || "العظيم";
    }

    const normalizeWord = (word: string) => word.replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, "").replace(/[^\u0621-\u064A]/g, "");
    const answerShape = normalizeWord(answer);
    const similarWords = (wordList: string[]) => shuffle(Array.from(new Set(wordList.filter(word => {
      const normalized = normalizeWord(word);
      return normalized !== answerShape && normalized.length >= 2;
    }))));

    const allWords = s.ayahs.flatMap(ay => ay.text.split(" "));
    const distractors = similarWords(allWords).slice(0, 3);
    if (distractors.length < 3) {
      const extra = corpus.filter(c => pool.includes(c.app)).flatMap(c => c.ayahs.flatMap(ay => ay.text.split(" ")));
      distractors.push(...similarWords(extra).slice(0, 3 - distractors.length));
    }
    while (distractors.length < 3) {
      distractors.push(["الهدى", "التقوى", "الحق", "الصبر"][distractors.length]);
    }

    return { s, words, hiddenIdx, answer, opts: shuffle([answer, ...distractors.slice(0, 3)]) };
  };

  const [q, setQ] = useState(() => make());
  const [qNum, setQNum] = useState(1);
  const [reveal, setReveal] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);
  const g = useGame();
  const finished = qNum > ROUNDS;

  const next = (nn: number) => {
    setReveal(false);
    setChosen(null);
    setQNum(nn);
    if (nn <= ROUNDS) setQ(make());
  };

  const choose = (word: string) => {
    if (reveal || finished) return;
    setChosen(word);
    if (word === q.answer) g.correct(); else g.miss();
    setReveal(true);
    window.setTimeout(() => next(qNum + 1), 1600);
  };

  const replay = () => {
    usedAyahsRef.current.clear();
    g.reset();
    setQNum(1);
    setQ(make());
  };

  if (finished) return <ResultCard g={g} onReplay={replay} />;

  return (
    <div className="space-y-3 sm:space-y-4 text-center">
      <SessionBar q={qNum} />
      <p className="text-muted-foreground text-base sm:text-lg font-medium">أكمل الكلمة الناقصة في سورة <b className="text-accent">{q.s.name}</b></p>
      <div className="p-3 sm:p-4 rounded-xl sm:rounded-2xl bg-accent/10 border border-accent/40 font-amiri text-xl sm:text-2xl leading-loose text-foreground flex flex-wrap justify-center gap-x-2 sm:gap-x-3 gap-y-2 sm:gap-y-3 game-content" dir="rtl">
        {q.words.map((w, i) => (
          <span key={i} className={i === q.hiddenIdx ? "text-transparent bg-secondary/50 border-b-2 border-dashed border-accent min-w-[50px] sm:min-w-[70px] inline-block text-center relative" : ""}>
            {i === q.hiddenIdx ? (reveal ? <span className={`absolute inset-0 flex items-center justify-center font-bold text-base sm:text-lg ${q.answer === chosen ? "text-success" : "text-accent"}`}>{q.answer}</span> : "...") : w}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2 sm:gap-3">
        {q.opts.map((opt, i) => {
          const cls = reveal && opt === q.answer ? "bg-success/20 border-success/60 text-success"
            : reveal && opt === chosen ? "bg-destructive/20 border-destructive/60 text-destructive"
              : "bg-secondary border-border hover:border-accent/50 text-secondary-foreground";
          return <button key={i} onClick={() => choose(opt)} className={`p-3 sm:p-5 rounded-xl border text-center font-amiri font-bold text-lg sm:text-xl active:scale-95 transition-colors game-option min-h-[55px] sm:min-h-[70px] ${cls}`}>{opt}</button>;
        })}
      </div>
      <GameHud g={g} />
    </div>
  );
}

/* ── ألعاب قرآنية صعبة مبرمجة بـ TypeScript (بنفس أسلوب الألعاب المدمجة) ── */

function AyahSurahEngine({ def, minSurah }: { def: GameDef; minSurah: number }) {
  const { corpus, failed, retry } = useCorpus();
  if (!corpus) return <CorpusGate failed={failed} retry={retry} />;
  return <AyahSurahPlay corpus={corpus} def={def} minSurah={minSurah} />;
}
function AyahSurahPlay({ corpus, def, minSurah }: { corpus: SurahText[]; def: GameDef; minSurah: number }) {
  const pool = poolFor(def, minSurah).map(s => s.number);
  const eligible = corpus.filter(c => c.ayahs.length >= 2 && pool.includes(c.app));
  const orderRef = useRef(shuffle(eligible));
  const usedAyahsRef = useRef<Set<string>>(new Set());

  const getNext = () => {
    if (!orderRef.current.length) orderRef.current = shuffle(eligible);
    return orderRef.current.pop() || eligible[0];
  };

  const make = () => {
    let s = getNext();
    let ayah = s.ayahs[0];

    for (let t = 0; t < 20; t++) {
      const cleanAyahs = s.ayahs.filter(a => !usedAyahsRef.current.has(a.text));
      if (cleanAyahs.length) {
        ayah = cleanAyahs[Math.floor(Math.random() * cleanAyahs.length)];
        usedAyahsRef.current.add(ayah.text);
        break;
      }
      s = getNext();
    }

    const wrong = shuffle(eligible.filter(c => c.app !== s.app)).slice(0, 3);
    return { s, ayah, opts: shuffle([s, ...wrong]) };
  };

  const [q, setQ] = useState(make);
  const [round, setRound] = useState(0);
  const [qNum, setQNum] = useState(1);
  const [reveal, setReveal] = useState(false);
  const [chosen, setChosen] = useState<number | null>(null);
  const g = useGame();
  const finished = qNum > ROUNDS;

  const next = (nn: number) => {
    setReveal(false);
    setChosen(null);
    setQNum(nn);
    if (nn <= ROUNDS) {
      setQ(make());
      setRound(r => r + 1);
    }
  };

  const left = useRoundTimer(round, 12, () => {
    g.miss();
    setReveal(true);
    window.setTimeout(() => next(qNum + 1), 1300);
  }, !reveal && !finished);

  const choose = (n: number) => {
    if (reveal || finished) return;
    setChosen(n);
    if (n === q.s.app) g.correct(); else g.miss();
    setReveal(true);
    window.setTimeout(() => next(qNum + 1), 1200);
  };

  const replay = () => {
    usedAyahsRef.current.clear();
    g.reset();
    setQNum(1);
    setQ(make());
    setRound(r => r + 1);
  };

  if (finished) return <ResultCard g={g} onReplay={replay} />;

  return (
    <div className="space-y-3 sm:space-y-4 text-center">
      <SessionBar q={qNum} />
      <p className="text-muted-foreground text-sm sm:text-base font-bold">من أي سورة هذه الآية الكريمة؟</p>
      <TimerBar left={left} seconds={12} />
      <div className="p-3 sm:p-5 rounded-2xl bg-accent/10 border border-accent/40 font-amiri text-lg sm:text-2xl leading-loose text-foreground game-content">{q.ayah.text}</div>
      <div className="grid grid-cols-2 gap-2 sm:gap-3">
        {q.opts.map(o => {
          const cls = reveal && o.app === q.s.app ? "bg-success/20 border-success/60 text-success"
            : reveal && o.app === chosen ? "bg-destructive/20 border-destructive/60 text-destructive"
              : "bg-secondary border-border hover:border-accent/50 text-secondary-foreground";
          return <button key={o.app} onClick={() => choose(o.app)} className={`p-3 sm:p-5 rounded-xl border font-bold text-base sm:text-lg active:scale-95 transition-colors min-h-[55px] sm:min-h-[70px] ${cls}`}>{o.name}</button>;
        })}
      </div>
      <GameHud g={g} />
    </div>
  );
}

function AyahOrderEngine({ def, minSurah }: { def: GameDef; minSurah: number }) {
  const { corpus, failed, retry } = useCorpus();
  if (!corpus) return <CorpusGate failed={failed} retry={retry} />;
  return <AyahOrderPlay corpus={corpus} def={def} minSurah={minSurah} />;
}
function AyahOrderPlay({ corpus, def, minSurah }: { corpus: SurahText[]; def: GameDef; minSurah: number }) {
  const pool = poolFor(def, minSurah).map(s => s.number);
  const eligible = corpus.filter(c => c.ayahs.length >= 4 && pool.includes(c.app));
  const orderRef = useRef(shuffle(eligible));
  const usedKeysRef = useRef<Set<string>>(new Set());

  const getNext = () => {
    if (!orderRef.current.length) orderRef.current = shuffle(eligible);
    return orderRef.current.pop() || eligible[0];
  };

  const make = () => {
    let s = getNext();
    let seq: typeof s.ayahs = [];

    for (let t = 0; t < 20; t++) {
      const maxStart = Math.max(0, s.ayahs.length - 3);
      const i = Math.floor(Math.random() * (maxStart + 1));
      seq = s.ayahs.slice(i, i + 3);
      const key = `${s.app}-${seq.map(a => a.n).join("-")}`;
      if (!usedKeysRef.current.has(key)) {
        usedKeysRef.current.add(key);
        break;
      }
      s = getNext();
    }

    return { s, opts: shuffle(seq.map((a, k) => ({ ...a, k }))) };
  };

  const [q, setQ] = useState(make);
  const [round, setRound] = useState(0);
  const [qNum, setQNum] = useState(1);
  const [picked, setPicked] = useState<number[]>([]);
  const [reveal, setReveal] = useState(false);
  const g = useGame();
  const finished = qNum > ROUNDS;

  const next = (nn: number) => {
    setPicked([]);
    setReveal(false);
    setQNum(nn);
    if (nn <= ROUNDS) {
      setQ(make());
      setRound(r => r + 1);
    }
  };

  const left = useRoundTimer(round, 15, () => {
    g.miss();
    setReveal(true);
    window.setTimeout(() => next(qNum + 1), 1400);
  }, !reveal && !finished);

  const tap = (k: number) => {
    if (reveal || finished || picked.includes(k)) return;
    if (k === picked.length) {
      const np = [...picked, k];
      setPicked(np);
      if (np.length === 3) {
        g.correct();
        setReveal(true);
        window.setTimeout(() => next(qNum + 1), 900);
      }
    } else {
      g.miss();
      setReveal(true);
      window.setTimeout(() => { setReveal(false); setPicked([]); }, 1000);
    }
  };

  const replay = () => {
    usedKeysRef.current.clear();
    g.reset();
    setQNum(1);
    setPicked([]);
    setQ(make());
    setRound(r => r + 1);
  };

  if (finished) return <ResultCard g={g} onReplay={replay} />;
  return (
    <div className="space-y-4 text-center">
      <SessionBar q={qNum} />
      <p className="text-muted-foreground text-sm">من سورة <b className="text-accent">{q.s.name}</b> — اضغط الآيات الثلاث بترتيبها الصحيح</p>
      <TimerBar left={left} seconds={15} />
      <div className="grid gap-2">
        {q.opts.map(a => {
          const order = picked.indexOf(a.k);
          const cls = picked.includes(a.k) || reveal
            ? "bg-accent/15 border-accent/50 text-accent"
            : "bg-secondary border-border hover:border-accent/50 text-secondary-foreground";
          return (
            <button key={a.k} onClick={() => tap(a.k)} className={`p-3 rounded-xl border text-right font-amiri text-lg leading-relaxed active:scale-[0.98] transition-colors ${cls}`}>
              {picked.includes(a.k) && <span className="inline-flex w-6 h-6 items-center justify-center rounded-full bg-accent text-accent-foreground text-xs font-extrabold mr-2">{order + 1}</span>}
              {a.text}
            </button>
          );
        })}
      </div>
      <GameHud g={g} />
    </div>
  );
}

function AyahLongerEngine({ def, minSurah }: { def: GameDef; minSurah: number }) {
  const { corpus, failed, retry } = useCorpus();
  if (!corpus) return <CorpusGate failed={failed} retry={retry} />;
  return <AyahLongerPlay corpus={corpus} def={def} minSurah={minSurah} />;
}
function AyahLongerPlay({ corpus, def, minSurah }: { corpus: SurahText[]; def: GameDef; minSurah: number }) {
  const pool = poolFor(def, minSurah).map(s => s.number);
  const eligible = corpus.filter(c => c.ayahs.length >= 2 && pool.includes(c.app));
  const orderRef = useRef(shuffle(eligible));
  const usedPairsRef = useRef<Set<string>>(new Set());

  const getNext = () => {
    if (!orderRef.current.length) orderRef.current = shuffle(eligible);
    return orderRef.current.pop() || eligible[0];
  };

  const wc = (t: string) => t.split(" ").length;

  const make = () => {
    let a = getNext();
    let b = getNext();
    let ao = a.ayahs[0];
    let bo = b.ayahs[0];

    for (let t = 0; t < 25; t++) {
      a = getNext();
      b = getNext();
      if (a.app === b.app && eligible.length > 1) b = getNext();
      ao = a.ayahs[Math.floor(Math.random() * a.ayahs.length)];
      bo = b.ayahs[Math.floor(Math.random() * b.ayahs.length)];

      const closeBo = b.ayahs
        .filter(x => x.text !== ao.text && Math.abs(wc(x.text) - wc(ao.text)) <= 2)
        .sort((x, y) => Math.abs(wc(x.text) - wc(ao.text)) - Math.abs(wc(y.text) - wc(ao.text)));
      if (closeBo.length) {
        bo = closeBo[Math.floor(Math.random() * Math.min(3, closeBo.length))];
      }

      if (wc(ao.text) === wc(bo.text)) {
        const alt = a.ayahs.filter(x => x.text !== ao.text && Math.abs(wc(x.text) - wc(bo.text)) === 1);
        if (alt.length) ao = alt[Math.floor(Math.random() * alt.length)];
      }

      const key = [ao.text, bo.text].sort().join("###");
      if (!usedPairsRef.current.has(key)) {
        usedPairsRef.current.add(key);
        break;
      }
    }

    return { ao, bo, an: a.name, bn: b.name, firstLonger: wc(ao.text) > wc(bo.text) };
  };

  const [q, setQ] = useState(make);
  const [round, setRound] = useState(0);
  const [qNum, setQNum] = useState(1);
  const [reveal, setReveal] = useState(false);
  const [chosen, setChosen] = useState<"a" | "b" | null>(null);
  const g = useGame();
  const finished = qNum > ROUNDS;

  const next = (nn: number) => {
    setReveal(false);
    setChosen(null);
    setQNum(nn);
    if (nn <= ROUNDS) {
      setQ(make());
      setRound(r => r + 1);
    }
  };

  const left = useRoundTimer(round, 12, () => {
    g.miss();
    setReveal(true);
    window.setTimeout(() => next(qNum + 1), 1300);
  }, !reveal && !finished);

  const choose = (w: "a" | "b") => {
    if (reveal || finished) return;
    setChosen(w);
    if ((w === "a") === q.firstLonger) g.correct(); else g.miss();
    setReveal(true);
    window.setTimeout(() => next(qNum + 1), 1300);
  };

  const replay = () => {
    usedPairsRef.current.clear();
    g.reset();
    setQNum(1);
    setQ(make());
    setRound(r => r + 1);
  };

  if (finished) return <ResultCard g={g} onReplay={replay} />;
  const card = (w: "a" | "b", text: string, name: string, count: number) => {
    const isRight = (w === "a") === q.firstLonger;
    const cls = reveal && isRight ? "bg-success/20 border-success/60 text-success"
      : reveal && chosen === w ? "bg-destructive/20 border-destructive/60 text-destructive"
        : "bg-secondary border-border hover:border-accent/50 text-secondary-foreground";
    return (
      <button onClick={() => choose(w)} className={`p-3 sm:p-5 rounded-xl border text-right active:scale-[0.98] transition-colors min-h-[100px] sm:min-h-[140px] flex flex-col justify-center ${cls}`}>
        <span className="block text-xs sm:text-sm font-extrabold text-muted-foreground mb-1 sm:mb-2">{name}</span>
        <span className="block font-amiri text-base sm:text-xl leading-relaxed">{text}</span>
        {reveal && <span className="block mt-1 sm:mt-2 text-xs sm:text-sm font-extrabold text-muted-foreground">{count} كلمة</span>}
      </button>
    );
  };
  return (
    <div className="space-y-3 sm:space-y-4 text-center">
      <SessionBar q={qNum} />
      <p className="text-muted-foreground text-base sm:text-lg font-medium">أيّ الآيتين كلماتها أكثر؟</p>
      <TimerBar left={left} seconds={12} />
      <div className="grid grid-cols-2 gap-2 sm:gap-4">
        {card("a", q.ao.text, q.an, wc(q.ao.text))}
        {card("b", q.bo.text, q.bn, wc(q.bo.text))}
      </div>
      <GameHud g={g} />
    </div>
  );
}

function SurahOrderEngine({ def, minSurah }: { def: GameDef; minSurah: number }) {
  const pool = poolFor(def, minSurah);
  const surahList = pool.length >= 8 ? pool : SURAHS;
  const usedCombosRef = useRef<Set<string>>(new Set());

  // توليد 4 سور جديدة تماماً لكل سؤال لمنع أي تكرار عبر الـ 20 سؤال
  const make = () => {
    for (let attempt = 0; attempt < 100; attempt++) {
      let four: typeof SURAHS = [];
      // التنويع: تارة 4 سور متجاورة وتارة 4 سور متفرقة لزيادة التحدي
      if (attempt % 2 === 0 && surahList.length >= 6) {
        const maxStart = Math.max(0, surahList.length - 4);
        const start = Math.floor(Math.random() * (maxStart + 1));
        four = surahList.slice(start, start + 4);
      } else {
        four = shuffle([...surahList]).slice(0, 4);
      }

      if (four.length === 4) {
        const key = four.map(s => s.number).sort((a, b) => a - b).join("-");
        if (!usedCombosRef.current.has(key)) {
          usedCombosRef.current.add(key);
          const shuffledFour = shuffle(four);
          return { four: shuffledFour, sol: [...four].sort((x, y) => x.number - y.number) };
        }
      }
    }
    // احتياط
    const four = shuffle([...surahList]).slice(0, 4);
    return { four, sol: [...four].sort((x, y) => x.number - y.number) };
  };

  const [q, setQ] = useState(make);
  const [round, setRound] = useState(0);
  const [qNum, setQNum] = useState(1);
  const [picked, setPicked] = useState<number[]>([]);
  const [reveal, setReveal] = useState(false);
  const g = useGame();
  const finished = qNum > ROUNDS;

  const next = (nn: number) => {
    setPicked([]);
    setReveal(false);
    setQNum(nn);
    if (nn <= ROUNDS) {
      setQ(make());
      setRound(r => r + 1);
    }
  };

  const left = useRoundTimer(round, 15, () => {
    g.miss();
    setReveal(true);
    window.setTimeout(() => next(qNum + 1), 1400);
  }, !reveal && !finished);

  const tap = (n: number) => {
    if (reveal || finished || picked.includes(n)) return;
    const expected = q.sol[picked.length].number;
    if (n === expected) {
      const np = [...picked, n];
      setPicked(np);
      if (np.length === 4) {
        g.correct();
        setReveal(true);
        window.setTimeout(() => next(qNum + 1), 900);
      }
    } else {
      g.miss();
      setReveal(true);
      window.setTimeout(() => { setReveal(false); setPicked([]); }, 1000);
    }
  };

  const replay = () => {
    usedCombosRef.current.clear();
    g.reset();
    setQNum(1);
    setPicked([]);
    setQ(make());
    setRound(r => r + 1);
  };

  if (finished) return <ResultCard g={g} onReplay={replay} />;

  return (
    <div className="space-y-3 sm:space-y-4 text-center">
      <SessionBar q={qNum} />
      <p className="text-muted-foreground text-base sm:text-lg font-medium">اضغط السور الأربع حسب ترتيبها في المصحف</p>
      <TimerBar left={left} seconds={15} />
      <div className="grid grid-cols-2 gap-2 sm:gap-3">
        {q.four.map(s => {
          const order = picked.indexOf(s.number);
          const done = picked.includes(s.number) || reveal;
          const cls = done ? "bg-accent/15 border-accent/50 text-accent" : "bg-secondary border-border hover:border-accent/50 text-secondary-foreground";
          return (
            <button key={s.number} onClick={() => tap(s.number)} className={`p-3 sm:p-5 rounded-xl border font-bold text-base sm:text-lg active:scale-95 transition-colors min-h-[60px] sm:min-h-[80px] flex items-center justify-center ${cls}`}>
              {picked.includes(s.number) && <span className="inline-flex w-5 h-5 sm:w-6 sm:h-6 items-center justify-center rounded-full bg-accent text-accent-foreground text-[10px] sm:text-xs font-extrabold mr-1 sm:mr-2">{order + 1}</span>}
              {s.name}
              {reveal && <span className="block mt-1 text-[10px] sm:text-xs font-extrabold text-muted-foreground">رقم {s.number}</span>}
            </button>
          );
        })}
      </div>
      <GameHud g={g} />
    </div>
  );
}

function SurahNumEngine({ def, minSurah }: { def: GameDef; minSurah: number }) {
  const pool = poolFor(def, minSurah);
  const deckRef = useRef<typeof pool>([]);

  const make = () => {
    if (deckRef.current.length === 0) {
      deckRef.current = shuffle([...pool]);
    }
    const s = deckRef.current.pop() || pool[0];
    const opts = new Set<number>([s.number]);
    for (const d of shuffle([-3, -2, -1, 1, 2, 3, -4, 4])) {
      const v = s.number + d;
      if (v >= 1 && v <= 114) opts.add(v);
      if (opts.size === 4) break;
    }
    return { s, opts: shuffle([...opts]) };
  };

  const [q, setQ] = useState(make);
  const [round, setRound] = useState(0);
  const [qNum, setQNum] = useState(1);
  const [reveal, setReveal] = useState(false);
  const [chosen, setChosen] = useState<number | null>(null);
  const g = useGame();
  const finished = qNum > ROUNDS;

  const next = (nn: number) => {
    setReveal(false);
    setChosen(null);
    setQNum(nn);
    if (nn <= ROUNDS) {
      setQ(make());
      setRound(r => r + 1);
    }
  };

  const left = useRoundTimer(round, 10, () => {
    g.miss();
    setReveal(true);
    window.setTimeout(() => next(qNum + 1), 1300);
  }, !reveal && !finished);

  const choose = (n: number) => {
    if (reveal || finished) return;
    setChosen(n);
    if (n === q.s.number) g.correct(); else g.miss();
    setReveal(true);
    window.setTimeout(() => next(qNum + 1), 1200);
  };

  const replay = () => {
    deckRef.current = shuffle([...pool]);
    g.reset();
    setQNum(1);
    setQ(make());
    setRound(r => r + 1);
  };

  if (finished) return <ResultCard g={g} onReplay={replay} />;

  return (
    <div className="space-y-3 sm:space-y-4 text-center">
      <SessionBar q={qNum} />
      <p className="text-foreground text-base sm:text-lg font-bold">ما رقم سورة <span className="text-accent">{q.s.name}</span> في ترتيب المصحف؟</p>
      <TimerBar left={left} seconds={10} />
      <div className="grid grid-cols-2 gap-2 sm:gap-3">
        {q.opts.map(n => {
          const cls = reveal && n === q.s.number ? "bg-success/20 border-success/60 text-success"
            : reveal && n === chosen ? "bg-destructive/20 border-destructive/60 text-destructive"
              : "bg-secondary border-border hover:border-accent/50 text-secondary-foreground";
          return <button key={n} onClick={() => choose(n)} className={`p-4 sm:p-5 rounded-xl border font-extrabold text-xl sm:text-2xl active:scale-95 transition-colors min-h-[60px] sm:min-h-[80px] ${cls}`}>{n}</button>;
        })}
      </div>
      <GameHud g={g} />
    </div>
  );
}

/** شاشة انتظار خفيفة وملوّنة أثناء تجهيز حزمة اللعبة */
function GameBootLoader() {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-10 text-center animate-fade-up">
      <div className="relative w-16 h-16">
        <div className="absolute inset-0 rounded-full bg-gradient-to-tr from-sky-400 via-violet-400 to-rose-400 blur-md opacity-60 animate-pulse" />
        <div className="relative w-16 h-16 rounded-full bg-card ring-4 ring-sky-300/40 flex items-center justify-center shadow-md">
          <Gamepad2 className="w-7 h-7 text-violet-500 animate-bounce" />
        </div>
      </div>
      <p className="text-sm font-black text-violet-600 dark:text-violet-300">نُجهّز لعبتك… لحظات فقط</p>
      <div className="w-40 h-2 rounded-full bg-secondary overflow-hidden">
        <div className="h-full w-1/2 rounded-full bg-gradient-to-r from-rose-400 via-amber-400 to-emerald-400 animate-pulse" />
      </div>
    </div>
  );
}

const ENGINES: Record<GameEngine, (p: { def: GameDef; minSurah: number; onBack?: () => void; onExit?: () => void }) => JSX.Element> = {
  order: AyahOrderEngine,
  memory: MemoryEngine,
  memory_meaning: MemoryEngine,
  which: WhichEngine,
  quiz: QuizEngine,
  count: CountEngine,
  nextayah: NextAyahEngine,
  prevayah: PrevAyahEngine,
  whichsurah: WhichSurahEngine,
  missingword: MissingWordEngine,
  surahaudio: SurahAudioEngine,
  ayahsurah: AyahSurahEngine,
  ayahorder: AyahOrderEngine,
  ayahlonger: AyahLongerEngine,
  surahorder: SurahOrderEngine,
  surahnum: SurahNumEngine,
  remote: ({ def }) => <RemoteGameFrame def={def} onExit={() => window.dispatchEvent(new Event("mushaf:remotegame:exit"))} />,
  detective: ({ def, minSurah }) => <DetectiveGame def={def} minSurah={minSurah} />,
  wordbuilder: ({ def, minSurah }) => <WordBuilderGame def={def} minSurah={minSurah} />,
  ayahmath: ({ def, minSurah }) => <AyahMathGame def={def} minSurah={minSurah} />,
  server_quiz: ({ def }) => <ServerQuizEngine def={def} />,
  listenkids: ({ def, minSurah }) => <ListenKidsGame def={def} minSurah={minSurah} onExit={() => window.dispatchEvent(new Event("mushaf:listenkids:exit"))} />,
  makkimadani: ({ def, minSurah }) => <MakkiMadaniGame def={def} minSurah={minSurah} />,
  oddword: ({ def, minSurah }) => <OddQuranWordGame def={def} minSurah={minSurah} />,
  orchard: ({ def, minSurah }) => <QuranOrchardGame def={def} minSurah={minSurah} />,
  values: ({ def, minSurah }) => <QuranValuesGame def={def} minSurah={minSurah} />,
  heartvalues: ({ def }) => <KindHeartGame def={def} />,
  surahopen: ({ def, minSurah }) => <SurahOpeningGame def={def} minSurah={minSurah} />,
  ayahfinal: ({ def, minSurah }) => <AyahEndingGame def={def} minSurah={minSurah} />,
};
const ICONS: Record<string, typeof Headphones> = { Headphones, ListOrdered, LayoutGrid, Scale, Trophy, Hash, Grid3x3, Gamepad2, BookOpen, Sparkles, Puzzle, Brain, Mic, Landmark, Trees, BookMarked, Sunrise, Gift, Droplets, MapPin, Heart, BadgeCheck, HandHeart, Moon, Flower2, Compass, CircleDollarSign, Rainbow, Lightbulb, Crown, KeyRound, Feather };
const iconFor = (key: string) => ICONS[key] || Gamepad2;

type GameCategoryKey = "all" | "listening" | "ayahs" | "challenge" | "numbers";

const GAME_CATEGORY_MAP: Record<string, Exclude<GameCategoryKey, "all">> = {
  surahaudio: "listening",
  listenkids: "listening",
  whichsurah: "listening",
  order: "ayahs",
  "order-long": "ayahs",
  missingword: "ayahs",
  nextayah: "ayahs",
  prevayah: "ayahs",
  wordbuilder: "ayahs",
  "surah-open": "ayahs",
  "ayah-final": "ayahs",
  ayahsurah: "ayahs",
  memory: "challenge",
  "memory-legend": "challenge",
  quiz: "challenge",
  server_quiz: "challenge",
  detective: "challenge",
  makkimadani: "challenge",
  oddword: "challenge",
  orchard: "challenge",
  "quran-book": "challenge",
  surahorder: "numbers",
  count: "numbers",
  which: "numbers",
  ayahlonger: "numbers",
  surahnum: "numbers",
  ayahmath: "numbers",
};

const CATEGORY_TABS: { key: GameCategoryKey; label: string }[] = [
  { key: "all", label: "الكل" },
  { key: "listening", label: "همسات الحفظ" },
  { key: "ayahs", label: "عوالم الآيات" },
  { key: "challenge", label: "أسرار المعاني" },
  { key: "numbers", label: "ميزان الأرقام" },
];

const categoryForGame = (g: GameDef): Exclude<GameCategoryKey, "all"> => {
  if (GAME_CATEGORY_MAP[g.id]) return GAME_CATEGORY_MAP[g.id];
  if (g.engine === "listenkids" || g.engine === "surahaudio" || g.engine === "whichsurah") return "listening";
  if (g.engine === "ayahorder" || g.engine === "missingword" || g.engine === "nextayah" || g.engine === "prevayah" || g.engine === "wordbuilder" || g.engine === "surahopen" || g.engine === "ayahfinal" || g.engine === "ayahsurah") return "ayahs";
  if (g.engine === "surahorder" || g.engine === "count" || g.engine === "which" || g.engine === "ayahlonger" || g.engine === "surahnum" || g.engine === "ayahmath") return "numbers";
  return "challenge";
};

const categoryLabel = (key: Exclude<GameCategoryKey, "all">): string =>
  CATEGORY_TABS.find((t) => t.key === key)?.label || "تحدي قرآني";

/* ───────────────── ركن الأطفال ───────────────── */
export default function KidsGames() {
  const navigate = useNavigate();
  const [active, setActive] = useState<string | null>(null);
  // انفجار احتفالي عند فتح لعبة (جزيئات transform/opacity فقط — خفيفة)
  const [burst, setBurst] = useState<{ id: number; bits: Array<{ i: number; bx: number; by: number; br: number; emoji: string; dur: number }> } | null>(null);
  const fireBurst = () => {
    const emojis = ["\u2B50", "\u2728", "\uD83C\uDF89", "\uD83C\uDF1F", "\uD83C\uDF8A", "\uD83C\uDF08"];
    const bits = Array.from({ length: 18 }, (_, i) => {
      const angle = (Math.PI * 2 * i) / 18 + Math.random() * 0.35;
      const dist = 90 + Math.random() * 150;
      return {
        i,
        bx: Math.round(Math.cos(angle) * dist),
        by: Math.round(Math.sin(angle) * dist),
        br: Math.round(Math.random() * 360 - 180),
        emoji: emojis[i % emojis.length],
        dur: 0.7 + Math.random() * 0.35,
      };
    });
    const id = Date.now();
    setBurst({ id, bits });
    window.setTimeout(() => setBurst((b) => (b && b.id === id ? null : b)), 1100);
  };



  const [profile, setProfile] = useState(getProfile);
  const [progress, setProgress] = useState(getProgress);
  const [coins, setCoins] = useState(getCoins);
  const [catalog, setCatalog] = useState<GameDef[]>(getGameCatalog);
  const [gameCategory, setGameCategory] = useState<GameCategoryKey>("all");
  const [pinAction, setPinAction] = useState<null | "parent" | "exit" | "setread" | "setparent" | "setsurah">(null);
  const [showSurahSelector, setShowSurahSelector] = useState(false);
  const [isGameCompleted, setIsGameCompleted] = useState(false);
  const [showSurahConfirm, setShowSurahConfirm] = useState(() => {
    try { return localStorage.getItem("mushaf:surahConfirmDay") !== new Date().toDateString(); } catch { return true; }
  });

  // شهادة التقدم (زر المشكلة)
  const [showCertificate, setShowCertificate] = useState(false);
  const [showSoundPanel, setShowSoundPanel] = useState(false);
  const [showGamesGuide, setShowGamesGuide] = useState(false);
  const [soundOn, setSoundOn] = useState(() => {
    const p = getSoundPrefs();
    return !p.muted && (p.enabled || !isGameVoiceMuted());
  });

  useEffect(() => {
    const sync = () => {
      const p = getSoundPrefs();
      setSoundOn(!p.muted && (p.enabled || !isGameVoiceMuted()));
    };
    const unsubSound = subscribeSoundPrefs(sync);
    const unsubVoice = subscribeGameVoiceMuted(sync);
    return () => {
      unsubSound();
      unsubVoice();
      stopGameVoice();
      stopAllGameAudio();
    };
  }, []);
  const [certificatePreview, setCertificatePreview] = useState<string | null>(null);
  const [certificateReady, setCertificateReady] = useState(false);
  const [streakDays, setStreakDays] = useState(calculateStreak().currentStreak);
  const [showWheelModal, setShowWheelModal] = useState(false);

  // شاشة النشر والاحتفال عند الوصول للميلستون
  const [showMilestone, setShowMilestone] = useState(false);
  const [milestoneData, setMilestoneData] = useState({ days: 0, title: "", message: "" });

  // الميلستونات: أول يوم، 7 أيام، 28 يوماً، شهر، شهران، 4 أشهر — وبعدها عشوائي
  const MILESTONES = [1, 7, 28, 30, 60, 120];
  const MILESTONE_NAMES: Record<number, { title: string; message: string }> = {
    1: { title: "بداية رائعة!", message: "بدأت رحلتك مع القرآن — يوم واحد من النور" },
    7: { title: "أسبوع كامل!", message: "7 أيام متتالية — أنت بطل حقيقي!" },
    28: { title: "أربعة أسابيع!", message: "28 يوماً متتالياً — عادة ذهبية راسخة!" },
    30: { title: "شهر كامل!", message: "30 يوماً — شهر من القرآن والضوء" },
    60: { title: "شهران من التميز!", message: "60 يوماً — أنت الآن بطل القرآن الأسطوري" },
    120: { title: "أربعة أشهر من العطاء!", message: "120 يوماً — مسيرة استثنائية لا تتوقف" },
  };

  // رسالة التشجيع: تظهر مرة في اليوم عند إنجاز وقت الدراسة والدخول للألعاب
  const [showEncourage, setShowEncourage] = useState(() => {
    try {
      const today = new Date().toDateString();
      const key = "mushaf:encouragedToday";
      const p = localStorage.getItem(key);
      const curr = JSON.parse(p || "null");
      const minToday = Number(localStorage.getItem("mushaf:minutesToday") || 0);
      // نحفّز إذا أُنجزت الدراسة اليوم ولم تُعرض الرسالة بعد — حتى بعد قراءة مسبقة
      return minToday > 0 && (curr?.date !== today || curr?.off === true);
    } catch { return false; }
  });

  // مخفيّ للمستخدمين (لكن يدخله المالك للتجربة)
  useEffect(() => { if (kidsRouteBlocked()) navigate("/audio", { replace: true }); }, [navigate]);

  // الألعاب مفتوحة للعب مباشرة بلا شرط إتمام دقائق القراءة

  useEffect(() => {
    recordTodayActivity();
    enterKioskMode();
    syncQuestionsFromServer().catch(console.error);

    // Prevent back navigation
    window.history.pushState(null, "", window.location.href);
    const handlePopState = () => {
      window.history.pushState(null, "", window.location.href);
      if (active) {
        setActive(null);
        setIsGameCompleted(false);
      } else {
        exitKidsCorner();
      }
    };
    window.addEventListener("popstate", handlePopState);

    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!isKidsMode()) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (!isKidsMode()) return;
      const blocked = event.key === "F5" || event.key === "F11" || ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "r") || (event.altKey && event.key === "ArrowLeft");
      if (blocked) {
        event.preventDefault();
        event.stopPropagation();
        toast({ title: "الخروج مقفل", description: "يمكنك الخروج فقط برمز ولي الأمر من صفحة الألعاب", variant: "destructive" });
      }
    };
    window.addEventListener("keydown", handleKeyDown);

    // Enforce Schedule and Play Duration
    let lastPlayTick = Date.now();
    const checkSchedule = (flushExact = false) => {
      const timeCheck = isTimeAllowed();
      if (!timeCheck.allowed) {
        // حلقة دائمة: تنبيه فقط دون إخراج — الخروج اليدوي برمز ولي الأمر
        void showLocalNotification("تنبيه الجدول ⏰", timeCheck.reason || "انتهى وقت اللعب المسموح حسب الجدول.");
        return;
      }

      if (isKidsMode()) {
        const now = Date.now();
        const mins = (now - lastPlayTick) / 60000;
        if (mins >= 0.1 || flushExact) {
          const { justExpired, progress } = addPlayMinutes(mins);
          lastPlayTick = now;

          // تنبيه اقتراب نفاد الوقت قبل 5 دقائق
          const currentProf = getProfile();
          if (currentProf.playMinutes > 0) {
            const remaining = currentProf.playMinutes - (progress.played || 0);
            if (remaining <= 5 && remaining > 0 && !sessionStorage.getItem("mushaf:play_5min_alert")) {
              sessionStorage.setItem("mushaf:play_5min_alert", "1");
              void showLocalNotification(
                "تنبيه اقتراب نفاد وقت اللعب ⏳",
                `بقي ${Math.ceil(remaining)} دقائق فقط على انتهاء وقت اللعب المخصص!`
              );
            }
          }

          if (justExpired || progress.playExpired) {
            // حلقة دائمة: تنبيه فقط دون خروج — يغادر الطفل يدوياً برمز ولي الأمر
            void showLocalNotification("انتهى وقت اللعب المحدّد ⏰", "يمكن لولي الأمر منحه وقتاً إضافياً من لوحة التحكم.");
            return;
          }
        }
      }
    };
    // في وضع التنقل المرن أو وضع المالك غير الصارم: لا نفرض قيود الوقت على المالك للتجربة
    const isParentTrial = !isKidsMode() && !isPureMode() && getAppMode() === "parent";
    // initial check on mount, without adding minutes yet
    const initialCheck = isTimeAllowed();
    if (isParentTrial ? false : (!initialCheck.allowed || getProgress().playExpired)) {
      // حلقة دائمة: تنبيه عند الدخول فقط دون إخراج — الخروج يدوي برمز ولي الأمر
      void showLocalNotification("تنبيه الوقت ⏰", initialCheck.reason || "انتهى وقت اللعب المحدّد لليوم.");
    }
    const scheduleInterval = setInterval(() => {
      // توفير الموارد: لا فحص للنافذة المخفية — يُفحص فور العودة عبر visibilitychange
      if (!document.hidden) checkSchedule(false);
    }, 30000); // Check every 30s instead of 60s
    const onVis = () => { if (!document.hidden) checkSchedule(false); };
    document.addEventListener("visibilitychange", onVis);

    const handleExit = () => checkSchedule(true);
    window.addEventListener("beforeunload", handleExit);
    window.addEventListener("mushaf:flush_time", handleExit);

    return () => {
      exitKioskMode();
      window.removeEventListener("popstate", handlePopState);
      window.removeEventListener("beforeunload", handleBeforeUnload);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("beforeunload", handleExit);
      window.removeEventListener("mushaf:flush_time", handleExit);
      document.removeEventListener("visibilitychange", onVis);
      clearInterval(scheduleInterval);
    };
  }, [navigate]);

  // تسخين نصوص السور مبكراً (تعمل دون إنترنت)
  useEffect(() => { ensureCorpus().catch(() => { /* ستعيد اللعبة المحاولة عند فتحها */ }); }, []);

  // تحميل الألعاب من السيرفر في الخلفية + تخزين أكوادها على الجهاز (تعمل دون إنترنت)
  useEffect(() => {
    fetchRemoteGames().then(() => { precacheRemoteGames().catch(() => { /* ignore */ }); }).catch(() => { /* ignore */ });
  }, []);

  // تسخين أصوات التشجيع (ملفات MP3) لتعمل فوراً ودون إنترنت
  useEffect(() => { precacheGameVoice(); preloadGameSfx(); }, []);

  const [showBadges, setShowBadges] = useState(false);
  const [showTimeModal, setShowTimeModal] = useState(false);
  const [showLockGateModal, setShowLockGateModal] = useState(false);

  // نظام الألعاب: جميع الألعاب مفتوحة ومجانية تماماً مؤقتاً
  const [unlockDef, setUnlockDef] = useState<GameDef | null>(null);
  useEffect(() => {
    const h = () => setActive(null);
    window.addEventListener("mushaf:remotegame:exit", h);
    return () => window.removeEventListener("mushaf:remotegame:exit", h);
  }, []);

  // إغلاق لعبة «استمع ← أكمِل ← سجِّل» والعودة لقائمة الألعاب
  useEffect(() => {
    const h = () => setActive(null);
    window.addEventListener("mushaf:listenkids:exit", h);
    return () => window.removeEventListener("mushaf:listenkids:exit", h);
  }, []);

  // إيقاف صوت التشجيع فوراً عند إغلاق أي لعبة
  useEffect(() => { if (!active) stopGameVoice(); }, [active]);

  // ── تركيز تلقائي للتنقل بالأسهم/الريموت (مهم جداً لوضع الأطفال على التلفاز) ──
  // عند فتح ركن الأطفال نركّز أول عنصر، وعند الدخول لأي لعبة نركّز أول زر داخلها،
  // وعند الخروج نعيد التركيز لقائمة الألعاب — فتشتغل الأسهم فوراً بلا أي نقرة.
  useEffect(() => {
    const t = window.setTimeout(() => {
      if (active) focusFirst(null, "[data-game-panel] button, [data-game-panel] select, [data-game-panel] input");
      else focusFirst(null, "[data-game-entry], [data-game-entry] button");
    }, 120);
    return () => window.clearTimeout(t);
  }, [active]);

  useEffect(() => {
    const refresh = () => { setProfile(getProfile()); setProgress(getProgress()); setCoins(getCoins()); setCatalog(getGameCatalog()); };
    refresh();
    const evts = ["focus", "mushaf:games_unlocked", "mushaf:coins", "mushaf:gamecatalog", "mushaf:activeprofile", "mushaf:wheel_spun", "mushaf:day_changed"];
    evts.forEach(e => window.addEventListener(e, refresh));

    const handleGameFinished = () => {
      if (active) setIsGameCompleted(true);
    };
    window.addEventListener("mushaf:game_completed", handleGameFinished);
    window.addEventListener("mushaf:coins", handleGameFinished);

    const handleBadgeUnlocked = (e: Event) => {
      const badges = (e as CustomEvent<unknown>).detail;
      if (Array.isArray(badges) && badges.length > 0) {
        badges.forEach((badge) => {
          if (!badge || typeof badge !== "object") return;
          const unlockedBadge = badge as { title?: string; rewardCoins?: number };
          toast({
            title: ` مبارك! وسام جديد: ${unlockedBadge.title || "إنجاز جديد"}`,
            description: `حصلت على ${unlockedBadge.rewardCoins || 0} نجمة إضافية!`,
          });
        });
      }
    };
    window.addEventListener("mushaf:badge_unlocked", handleBadgeUnlocked);

    return () => {
      evts.forEach(e => window.removeEventListener(e, refresh));
      window.removeEventListener("mushaf:badge_unlocked", handleBadgeUnlocked);
      window.removeEventListener("mushaf:game_completed", handleGameFinished);
      window.removeEventListener("mushaf:coins", handleGameFinished);
    };
  }, []);

  // عند انتهاء وقت اللعب: إظهار طلب ولي الأمر تلقائياً
  useEffect(() => {
    const onExpired = () => setShowLockGateModal(true);
    window.addEventListener("mushaf:play_expired", onExpired);
    return () => window.removeEventListener("mushaf:play_expired", onExpired);
  }, []);

  // التحقق من الميلستونات وعرض شاشة الاحتفال
  useEffect(() => {
    const currentStreak = calculateStreak().currentStreak;
    setStreakDays(currentStreak);

    // قراءة الميلستونات التي تم عرضها مسبقاً
    const shownKey = `mushaf:milestonesShown:${getActiveId()}`;
    const shownRaw = localStorage.getItem(shownKey);
    const shown: number[] = shownRaw ? JSON.parse(shownRaw) : [];

    // التحقق من الميلستونات المعروفة
    if (MILESTONES.includes(currentStreak) && !shown.includes(currentStreak)) {
      const milestone = MILESTONE_NAMES[currentStreak];
      setMilestoneData({ days: currentStreak, ...milestone });
      setShowMilestone(true);
      // تسجيل الميلستون كمعروض
      localStorage.setItem(shownKey, JSON.stringify([...shown, currentStreak]));
    }
    // بعد 4 أشهر (120+ يوم): احتفال عشوائي من حين لآخر (احتمال 1/30 يومياً)
    else if (currentStreak > 120) {
      // عرض عشوائي: احتمال 1/30 لكل يوم بعد 5 أشهر
      const randomChance = Math.random() < (1 / 30);
      if (randomChance) {
        const randomMessages = [
          { title: "أسطورة القرآن!", message: `${currentStreak} يوماً — أنت الآن من العظماء` },
          { title: "بطل لا يُقهر!", message: `${currentStreak} يوماً من التميز والعطاء` },
          { title: "نجم القرآن!", message: `${currentStreak} يوماً — أنت قدوة لكل الأطفال` },
          { title: "ملك الحفظ!", message: `${currentStreak} يوماً — مسيرة لا تُنسى` },
        ];
        const randomMilestone = randomMessages[Math.floor(Math.random() * randomMessages.length)];
        setMilestoneData({ days: currentStreak, ...randomMilestone });
        setShowMilestone(true);
      }
    }
  }, [progress.minutes]);

  // الألعاب محكومة بإتمام ورد الدراسة والتلاوة وبجدول المواعيد
  const studyLocked = isGamesLocked();
  const scheduleCheck = isTimeAllowed();
  const canPlay = !studyLocked && scheduleCheck.allowed;

  // ملاحظة عمرية: الألعاب لا تُفتح لمن هم دون ٥ سنوات
  const childAge = profileAge(profile);
  const gamesAgeLocked = !gamesAgeAllowed(profile);
  const daysToFive = fifthBirthdayCountdown(profile.birthDate);

  const myGames = catalog.filter(g => g.ageMin <= childAge && childAge <= (g.ageMax ?? 16));
  // بلاطات الألعاب تُقفل إذا لم يكتمل وقت الدراسة أو لمن هم دون سنّ الألعاب
  const tilesLocked = !canPlay || gamesAgeLocked;
  const def = active ? catalog.find(g => g.id === active) : null;
  const Engine = def ? ENGINES[def.engine] : null;

  // إغلاق أي لعبة نشطة فوراً إذا كانت الدراسة مقفلة
  useEffect(() => {
    if (studyLocked && active) {
      setActive(null);
      setShowLockGateModal(true);
    }
  }, [studyLocked, active]);

  const kidsMode = isKidsMode();
  const inApp = shouldHideMushaf();

  const onPinSuccess = () => {
    if (pinAction === "parent" || pinAction === "setparent") {
      setKidsLocked(false);
      setPinAction(null);
      navigate("/parent");
      return;
    }
    if (pinAction === "exit") {
      setKidsLocked(false);
      setPinAction(null);
      toast({ title: "تم فك القفل والخروج للتلاوات" });
      navigate("/audio");
      return;
    }
    if (pinAction === "setread") {
      setKidsLocked(true);
      setPinAction(null);
      navigate("/audio");
      return;
    }
    if (pinAction === "setsurah") {
      setPinAction(null);
      setShowSurahSelector(true);
      return;
    }
    setPinAction(null);
  };

  const exitKidsCorner = () => {
    // الدخول للقرآن والتلاوات متاح دائماً ومرحّب به، ويمكن للطفل العودة للألعاب حتى ينتهي وقته
    toast({
      title: "إلى تلاوة القرآن الكريم",
      description: "يمكنك العودة للألعاب في أي وقت طالما وقت اللعب متاح لك اليوم",
    });
    navigate("/audio");
  };

  const lockAndRead = () => {
    // الذهاب للاستماع والتلاوات متاح مباشرة
    navigate("/audio");
  };

  const openParent = () => {
    if (isKidsMode() && hasKidsPin()) {
      setPinAction("parent");
    } else {
      navigate("/parent");
    }
  };

  const requestExitGame = () => {
    setActive(null);
    setIsGameCompleted(false);
  };

  const headerBack = () => {
    if (active) {
      requestExitGame();
    } else {
      exitKidsCorner();
    }
  };

  const tapGame = (id: string) => {
    const gg = catalog.find(x => x.id === id);
    if (!gg) return;
    if (studyLocked) {
      setShowLockGateModal(true);
      toast({
        title: "الألعاب مقفلة",
        description: "أكمل ورد تلاوتك ودراستك أولاً ليفتح باب الألعاب يا بطل!",
        variant: "destructive",
      });
      return;
    }
    if (!scheduleCheck.allowed) {
      toast({
        title: "مغلق بالجدول ⏰",
        description: scheduleCheck.reason,
        variant: "destructive",
      });
      return;
    }
    // لا تُفتح أي لعبة لمن عمرهم ٥ سنوات فأقل
    if (gamesAgeLocked) {
      toast({
        title: "الألعاب ممنوعة في هذا العمر",
        description: `عمر ${profile.name || "الطفل"} الآن ${childAge} سنوات — الألعاب تفتح من عمر ${MIN_GAMES_AGE} سنوات، والاستماع والتلاوة متاحان له دائماً.`,
        variant: "destructive",
      });
      return;
    }
    fireBurst();
    playGameStartSfx();
    setActive(id);
    setIsGameCompleted(false);
  };

  const openShop = () => {
    if (!canPlay) {
      if (studyLocked) {
        setShowLockGateModal(true);
        toast({
          title: "المتجر مقفل",
          description: "أكمل ورد دراستك وتلاوتك أولاً لتفتح متجر الأبطال!",
          variant: "destructive",
        });
        return;
      }
      if (!scheduleCheck.allowed) {
        toast({ title: "مغلق بالجدول ⏰", description: scheduleCheck.reason, variant: "destructive" });
        return;
      }
      setShowLockGateModal(true);
      return;
    }
    navigate("/shop");
  };

  // الشراء بالنجوم مباشرة — بلا إذن إضافي (النجوم تُربح بالقراءة فقط)
  const buyGame = () => {
    if (!unlockDef) return;
    if (unlockItem(unlockDef.id, unlockDef.cost)) {
      toast({ title: `فُتحت لعبة «${unlockDef.title}»!` });
      const id = unlockDef.id;
      setUnlockDef(null);
      setIsGameCompleted(false);
      playGameStartSfx();
      setActive(id);
    } else {
      toast({ title: "نجومك لا تكفي", description: "استمع واقرأ أكثر لتربح نجوماً وتفتح ألعاباً جديدة", variant: "destructive" });
    }
  };

  const playPct = Math.min(100, (progress.played / Math.max(1, profile.playMinutes || 1)) * 100);

  const requestSurahChange = () => {
    if (isKidsMode() && hasKidsPin()) setPinAction("setsurah");
    else setShowSurahSelector(true);
  };

  const confirmTodaySurah = () => {
    try { localStorage.setItem("mushaf:surahConfirmDay", new Date().toDateString()); } catch { /* ignore */ }
    setShowSurahConfirm(false);
  };

  // إغلاق رسالة التشجيع لنفس اليوم
  const dismissEncourage = () => {
    try { localStorage.setItem("mushaf:encouragedToday", JSON.stringify({ date: new Date().toDateString(), off: false })); } catch { /* ignore */ }
    setShowEncourage(false);
  };

  // تسجيل إنجاز الدراسة عند دخول الألعاب (يُستدعى في كل دخول)
  const markArrived = () => {
    try { localStorage.setItem("mushaf:minutesToday", String(getProgress().minutes)); } catch { /* ignore */ }
  };
  markArrived();

  // إنشاء شهادة التقدم الفاخرة كصورة إسلامية ملكية فائقة الجودة (مشتركة للتحميل والمشاركة)
  const buildProgressCertificateCanvas = async () => {
    if (typeof document !== "undefined" && document.fonts?.ready) {
      try { await document.fonts.ready; } catch { /* ignore */ }
    }

    const canvas = document.createElement("canvas");
    const canvasW = 1080;
    const canvasH = 980;
    canvas.width = canvasW;
    canvas.height = canvasH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";

    // 1. خلفية حماسية: عاجية دافئة مع هالات ملوّنة وزخارف نجمية
    const bg = ctx.createLinearGradient(0, 0, canvasW, canvasH);
    bg.addColorStop(0, "#FFF9EC");
    bg.addColorStop(0.5, "#FBF1DC");
    bg.addColorStop(1, "#F6E7C8");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, canvasW, canvasH);

    const glow = (gx: number, gy: number, gr: number, color: string) => {
      const g = ctx.createRadialGradient(gx, gy, 0, gx, gy, gr);
      g.addColorStop(0, color);
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, canvasW, canvasH);
    };
    glow(120, 120, 320, "rgba(16,185,129,0.20)");
    glow(canvasW - 120, 160, 340, "rgba(99,102,241,0.20)");
    glow(canvasW / 2, canvasH, 420, "rgba(245,158,11,0.22)");

    // شبكة زخرفية إسلامية رقيقة في الخلفية
    ctx.strokeStyle = "rgba(197, 160, 89, 0.09)";
    ctx.lineWidth = 1.5;
    for (let x = 40; x < canvasW; x += 60) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, canvasH);
      ctx.stroke();
    }
    for (let y = 40; y < canvasH; y += 60) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(canvasW, y);
      ctx.stroke();
    }

    // قصاصات احتفال ونجوم ملوّنة متناثرة (مواضع ثابتة)
    const confettiColors = ["#F59E0B", "#10B981", "#6366F1", "#EC4899", "#0EA5E9"];
    for (let i = 0; i < 46; i++) {
      const fx = 70 + ((i * 197) % (canvasW - 140));
      const fy = 80 + ((i * 311) % (canvasH - 160));
      ctx.save();
      ctx.translate(fx, fy);
      ctx.rotate((i * 47) * Math.PI / 180);
      ctx.fillStyle = confettiColors[i % confettiColors.length] + "80";
      if (i % 3 === 0) {
        drawCanvasStar(ctx, 0, 0, 8 + (i % 4), confettiColors[i % confettiColors.length] + "AA");
      } else {
        ctx.fillRect(-4, -9, 8, 18);
      }
      ctx.restore();
    }

    // 2. إطار ذهبي مزدوج مع زوايا أندلسية
    ctx.strokeStyle = "#D4AF37";
    ctx.lineWidth = 8;
    ctx.strokeRect(36, 36, canvasW - 72, canvasH - 72);

    ctx.strokeStyle = "#AA771C";
    ctx.lineWidth = 2.5;
    ctx.strokeRect(48, 48, canvasW - 96, canvasH - 96);

    const drawCorner = (cx: number, cy: number, flipX: number, flipY: number) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(flipX, flipY);
      ctx.strokeStyle = "#D4AF37";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(8, 48);
      ctx.quadraticCurveTo(8, 8, 48, 8);
      ctx.stroke();
      drawCanvasStar(ctx, 28, 28, 9, "#E5C058");
      ctx.restore();
    };
    drawCorner(48, 48, 1, 1);
    drawCorner(canvasW - 48, 48, -1, 1);
    drawCorner(48, canvasH - 48, 1, -1);
    drawCorner(canvasW - 48, canvasH - 48, -1, -1);

    // 3. البسملة الشريفة في القمة
    ctx.fillStyle = "#8C6514";
    ctx.font = "bold 30px 'Traditional Arabic', 'Amiri', 'Cairo', 'Tahoma', serif";
    ctx.textAlign = "center";
    ctx.fillText("بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ", canvasW / 2, 98);

    // 4. شريط العنوان الأخضر والذهبي الملكي
    const ribbonW = 740;
    const ribbonH = 76;
    const ribbonX = (canvasW - ribbonW) / 2;
    const ribbonY = 120;
    const ribbon = ctx.createLinearGradient(ribbonX, ribbonY, ribbonX + ribbonW, ribbonY + ribbonH);
    ribbon.addColorStop(0, "#124325");
    ribbon.addColorStop(0.5, "#1B6338");
    ribbon.addColorStop(1, "#124325");
    ctx.fillStyle = ribbon;
    ctx.beginPath();
    ctx.roundRect(ribbonX, ribbonY, ribbonW, ribbonH, 26);
    ctx.fill();

    ctx.strokeStyle = "#E5C058";
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = "#FFF7D6";
    ctx.font = "bold 40px 'Traditional Arabic', 'Amiri', 'Cairo', 'Tahoma', serif";
    ctx.fillText("شَهَادَةُ بَطَلِ القُرْآنِ الكَرِيمِ", canvasW / 2, ribbonY + 53);
    drawCanvasStar(ctx, ribbonX + 46, ribbonY + ribbonH / 2, 16, "#FDE047");
    drawCanvasStar(ctx, ribbonX + ribbonW - 46, ribbonY + ribbonH / 2, 16, "#FDE047");
    drawCanvasStar(ctx, ribbonX + 78, ribbonY + ribbonH / 2, 9, "#FFF7D6");
    drawCanvasStar(ctx, ribbonX + ribbonW - 78, ribbonY + ribbonH / 2, 9, "#FFF7D6");

    ctx.fillStyle = "#5B4A2A";
    ctx.font = "bold 25px 'Cairo', 'Tahoma', 'Arial'";
    ctx.fillText("تُمنح هذه الشهادة الحماسية بكل فخر واعتزاز لصاحب الهمة العالية", canvasW / 2, 240);

    // 5. صورة الطفل الحقيقية (الأفاتار) متوّجة بإطار نجمي ملكي وأشعة حماسية
    const avatarCenterY = 350;
    const avatarRadius = 90;
    const avatarImg = await loadCanvasImage(getAvatarSrc(profile.avatar));

    // أشعة ذهبية دوّارة خلف الصورة
    ctx.save();
    ctx.translate(canvasW / 2, avatarCenterY);
    for (let i = 0; i < 24; i++) {
      ctx.rotate((Math.PI * 2) / 24);
      ctx.fillStyle = i % 2 === 0 ? "rgba(245,158,11,0.20)" : "rgba(16,185,129,0.14)";
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(avatarRadius + 120, -16);
      ctx.lineTo(avatarRadius + 120, 16);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    // هالة إضاءة خلف الصورة
    const halo = ctx.createRadialGradient(canvasW / 2, avatarCenterY, avatarRadius * 0.6, canvasW / 2, avatarCenterY, avatarRadius + 70);
    halo.addColorStop(0, "rgba(255,255,255,0.95)");
    halo.addColorStop(0.65, "rgba(253,224,71,0.35)");
    halo.addColorStop(1, "rgba(253,224,71,0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(canvasW / 2, avatarCenterY, avatarRadius + 70, 0, Math.PI * 2);
    ctx.fill();

    if (avatarImg) {
      drawAvatarWithStarFrame(ctx, canvasW / 2, avatarCenterY, avatarRadius, avatarImg, profile.frame);
    } else {
      // بديل أنيق إن تعذّر تحميل الصورة
      ctx.fillStyle = "#0E4D2B";
      ctx.beginPath();
      ctx.arc(canvasW / 2, avatarCenterY, avatarRadius, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#E5C058";
      ctx.lineWidth = 8;
      ctx.stroke();
    }

    // شارة صغيرة تحت الصورة
    ctx.save();
    ctx.fillStyle = "#F59E0B";
    ctx.beginPath();
    ctx.roundRect(canvasW / 2 - 92, avatarCenterY + avatarRadius + 16, 184, 30, 15);
    ctx.fill();
    ctx.fillStyle = "#FFFFFF";
    ctx.font = "bold 16px 'Cairo', 'Tahoma', 'Arial'";
    ctx.textAlign = "center";
    ctx.fillText("بطل القرآن الكريم", canvasW / 2, avatarCenterY + avatarRadius + 37);
    ctx.restore();

    // 6. صفة واسم الطفل في لوحة ذهبية بارزة
    ctx.fillStyle = "#8C6514";
    ctx.font = "bold 24px 'Traditional Arabic', 'Amiri', 'Cairo', serif";
    ctx.textAlign = "center";
    ctx.fillText("الْقَارِئُ الْحَافِظُ الْمُبَارَكُ", canvasW / 2, 492);

    const displayName = (!profile.name || profile.name === "طفلي" || profile.name === "الطفل 1") ? "بطل القرآن الكريم" : profile.name;

    // قياس الاسم لتصغيره تلقائياً إن كان طويلاً
    let nameFontSize = 58;
    ctx.font = `bold ${nameFontSize}px 'Traditional Arabic', 'Amiri', 'Cairo', 'Tahoma', serif`;
    const maxNameW = 820;
    while (ctx.measureText(displayName).width > maxNameW && nameFontSize > 30) {
      nameFontSize -= 2;
      ctx.font = `bold ${nameFontSize}px 'Traditional Arabic', 'Amiri', 'Cairo', 'Tahoma', serif`;
    }

    // لوحة الاسم الذهبية
    const namePlateW = Math.min(900, Math.max(420, ctx.measureText(displayName).width + 150));
    const namePlateX = (canvasW - namePlateW) / 2;
    ctx.fillStyle = "rgba(255, 250, 235, 0.92)";
    ctx.beginPath();
    ctx.roundRect(namePlateX, 504, namePlateW, 74, 22);
    ctx.fill();
    ctx.strokeStyle = "#E5C058";
    ctx.lineWidth = 3;
    ctx.stroke();
    drawCanvasStar(ctx, namePlateX + 30, 541, 12, "#E5C058");
    drawCanvasStar(ctx, namePlateX + namePlateW - 30, 541, 12, "#E5C058");

    ctx.textAlign = "center";
    ctx.save();
    ctx.shadowColor = "rgba(229, 192, 88, 0.65)";
    ctx.shadowBlur = 10;
    ctx.fillStyle = "#0E4D2B";
    ctx.fillText(displayName, canvasW / 2, 557);
    ctx.restore();

    ctx.fillStyle = "#4B5563";
    ctx.font = "bold 20px 'Cairo', 'Tahoma', 'Arial'";
    ctx.fillText("لمواظبته على تلاوة وحفظ كتاب الله الكريم برواية ورش عن نافع", canvasW / 2, 604);

    // 7. شبكة بطاقات الإحصائيات (2 × 2)
    const curSurahName = SURAHS.find(s => s.number === profile.currentSurah)?.name || "النبأ";
    const statCards = [
      { title: "دقائق التلاوة والمدارسة", value: `${progress.minutes || 0} دقيقة`, color: "#16A34A", icon: "clock" },
      { title: "رصيد النجوم المكتسبة", value: `${formatCoins(getCoins())} نجمة`, color: "#D97706", icon: "star" },
      { title: "أيام المداومة والاستمرار", value: `${streakDays || 1} يوم متتالي`, color: "#EA580C", icon: "flame" },
      { title: "السورة الحالية المتقنة", value: `سورة ${curSurahName}`, color: "#2563EB", icon: "book" },
    ];

    const cardW = 430;
    const cardH = 92;
    const cardPositions = [
      { x: 95, y: 624, w: cardW, h: cardH },
      { x: 555, y: 624, w: cardW, h: cardH },
      { x: 95, y: 726, w: cardW, h: cardH },
      { x: 555, y: 726, w: cardW, h: cardH },
    ];

    statCards.forEach((st, idx) => {
      const pos = cardPositions[idx];
      const cardBg = ctx.createLinearGradient(pos.x, pos.y, pos.x + pos.w, pos.y + pos.h);
      cardBg.addColorStop(0, "#FFFFFF");
      cardBg.addColorStop(1, st.color + "22");
      ctx.fillStyle = cardBg;
      ctx.beginPath();
      ctx.roundRect(pos.x, pos.y, pos.w, pos.h, 20);
      ctx.fill();

      ctx.strokeStyle = st.color + "70";
      ctx.lineWidth = 2.5;
      ctx.stroke();

      ctx.fillStyle = st.color;
      ctx.beginPath();
      ctx.arc(pos.x + 48, pos.y + 46, 26, 0, Math.PI * 2);
      ctx.fill();

      //  رسم أيقونة متجهية بسيطة بدل الإيموجي داخل بطاقة الإحصائية
      ctx.save();
      ctx.translate(pos.x + 48, pos.y + 46);
      ctx.fillStyle = "#FFFFFF";
      ctx.strokeStyle = "#FFFFFF";
      ctx.lineWidth = 3;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      if (st.icon === "star") {
        drawCanvasStar(ctx, 0, 0, 13, "#FFFFFF");
      } else if (st.icon === "clock") {
        ctx.beginPath();
        ctx.arc(0, 0, 13, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, -7);
        ctx.moveTo(0, 0);
        ctx.lineTo(6, 3);
        ctx.stroke();
      } else if (st.icon === "flame") {
        ctx.beginPath();
        ctx.moveTo(0, -14);
        ctx.bezierCurveTo(10, -2, 12, 6, 0, 14);
        ctx.bezierCurveTo(-12, 6, -10, -2, 0, -14);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.moveTo(-14, -2);
        ctx.quadraticCurveTo(-7, -10, 0, -3);
        ctx.quadraticCurveTo(7, -10, 14, -2);
        ctx.lineTo(14, 11);
        ctx.quadraticCurveTo(7, 7, 0, 12);
        ctx.quadraticCurveTo(-7, 7, -14, 11);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      ctx.textAlign = "right";
      ctx.fillStyle = "#6B7280";
      ctx.font = "bold 16px 'Cairo', 'Tahoma', 'Arial'";
      ctx.fillText(st.title, pos.x + pos.w - 20, pos.y + 36);

      ctx.fillStyle = "#111827";
      ctx.font = "bold 26px 'Cairo', 'Tahoma', 'Arial'";
      ctx.fillText(st.value, pos.x + pos.w - 20, pos.y + 72);
    });

    // 8. لوحة الحديث الشريف المحفز
    const hadithY = 836;
    const hadithW = 780;
    const hadithH = 78;
    const hadithX = (canvasW - hadithW) / 2;

    ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
    ctx.beginPath();
    ctx.roundRect(hadithX, hadithY, hadithW, hadithH, 22);
    ctx.fill();
    ctx.strokeStyle = "#D4AF37";
    ctx.lineWidth = 2.5;
    ctx.stroke();

    drawCanvasStar(ctx, hadithX + 32, hadithY + hadithH / 2, 11, "#E5C058");
    drawCanvasStar(ctx, hadithX + hadithW - 32, hadithY + hadithH / 2, 11, "#E5C058");

    ctx.textAlign = "center";
    ctx.fillStyle = "#8C6514";
    ctx.font = "bold 29px 'Traditional Arabic', 'Amiri', 'Cairo', 'Tahoma', serif";
    ctx.fillText("« خَيْرُكُمْ مَنْ تَعَلَّمَ الْقُرْآنَ وَعَلَّمَهُ »", canvasW / 2, hadithY + 41);

    ctx.fillStyle = "#6B7280";
    ctx.font = "bold 16px 'Cairo', 'Tahoma', 'Arial'";
    ctx.fillText("— قال رسول الله ﷺ —", canvasW / 2, hadithY + 66);

    // 9. ختم ذهبي وتاريخ الإصدار واسم التطبيق
    ctx.save();
    ctx.translate(110, 908);
    ctx.strokeStyle = "#C9A227";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 19, 0, Math.PI * 2);
    ctx.stroke();
    drawCanvasStar(ctx, 0, 0, 10, "#E5C058");
    ctx.restore();

    const today = new Date();
    ctx.textAlign = "right";
    ctx.fillStyle = "#8C6514";
    ctx.font = "bold 16px 'Cairo', 'Tahoma', 'Arial'";
    ctx.fillText(`تاريخ الإصدار: ${today.getDate()} / ${today.getMonth() + 1} / ${today.getFullYear()} م`, canvasW - 80, 922);

    ctx.textAlign = "center";
    ctx.fillStyle = "#6B7280";
    ctx.font = "bold 15px 'Cairo', 'Tahoma', 'Arial'";
    ctx.fillText("تطبيق المصحف المرتل برواية ورش — القارئ الشيخ حاج أيوب أمين", canvasW / 2, 922);

    const safeName = displayName.replace(/\s+/g, "-");
    const filename = `شهادة-${safeName}-${today.toISOString().split("T")[0]}.png`;
    return { canvas, filename, displayName };
  };

  const generateCertificate = async () => {
    try {
      const built = await buildProgressCertificateCanvas();
      if (!built) throw new Error("certificate build failed");
      const saved = await saveImageDataUrl(built.canvas.toDataURL("image/png"), built.filename);
      if (isTauri() && !saved) throw new Error("save failed");
      setCertificateReady(true);
      toast({ title: "تم حفظ الشهادة الفاخرة!", description: "تم حفظ الصورة في معرض الصور بجهازك" });
    } catch {
      toast({ title: "تعذر حفظ الشهادة", description: "حاول مرة أخرى بعد قليل", variant: "destructive" });
    }
  };

  const shareProgressCertificate = async () => {
    const built = await buildProgressCertificateCanvas();
    if (!built) return;
    const blob = await new Promise<Blob | null>((resolve) => built.canvas.toBlob(resolve, "image/png"));
    if (blob && typeof navigator !== "undefined" && navigator.canShare) {
      const file = new File([blob], built.filename, { type: "image/png" });
      if (navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({
            title: "شهادة تميز قرآنية",
            text: `ما شاء الله! حقق ${built.displayName} تقدماً رائعاً في حفظ وتلاوة القرآن الكريم`,
            files: [file],
          });
          toast({ title: "تمت المشاركة بنجاح!", description: "بارك الله في همته القرآنية" });
          return;
        } catch (err) {
          if (err instanceof DOMException && err.name === "AbortError") return;
        }
      }
    }
    try {
      const saved = await saveImageDataUrl(built.canvas.toDataURL("image/png"), built.filename);
      if (isTauri() && !saved) throw new Error("save failed");
      setCertificateReady(true);
      toast({ title: "تم حفظ البطاقة للمشاركة", description: "أرسلها من معرض الصور في جهازك" });
    } catch {
      toast({ title: "تعذر حفظ البطاقة", description: "حاول مرة أخرى بعد قليل", variant: "destructive" });
    }
  };

  // مشاركة صورة الميلستون الفاخرة (مشاركة + تحميل مع رمز QR)
  const shareMilestone = async () => {
    if (typeof document !== "undefined" && document.fonts?.ready) {
      try { await document.fonts.ready; } catch { /* ignore */ }
    }

    const canvas = document.createElement("canvas");
    canvas.width = 1080;
    canvas.height = 1350;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";

    // خلفية كحلية زمردية ملكية مع تدرج ونجوم
    const bg = ctx.createLinearGradient(0, 0, 1080, 1350);
    bg.addColorStop(0, "#081E15");
    bg.addColorStop(0.4, "#0C3122");
    bg.addColorStop(0.8, "#0F3D2A");
    bg.addColorStop(1, "#071B13");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 1080, 1350);

    for (let i = 0; i < 45; i++) {
      const sx = Math.sin(i * 99) * 500 + 540;
      const sy = Math.cos(i * 77) * 600 + 675;
      const sr = (i % 3) + 1.5;
      ctx.fillStyle = i % 2 === 0 ? "rgba(254, 240, 138, 0.6)" : "rgba(255, 255, 255, 0.4)";
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.strokeStyle = "#F59E0B";
    ctx.lineWidth = 8;
    ctx.strokeRect(36, 36, 1008, 1278);

    ctx.strokeStyle = "#FDE68A";
    ctx.lineWidth = 2.5;
    ctx.strokeRect(48, 48, 984, 1254);

    drawCanvasStar(ctx, 280, 95, 18, "#FDE68A");
    drawCanvasStar(ctx, 540, 85, 28, "#F59E0B");
    drawCanvasStar(ctx, 800, 95, 18, "#FDE68A");

    ctx.fillStyle = "#FEF08A";
    ctx.font = "bold 44px 'Traditional Arabic', 'Amiri', 'Cairo', 'Tahoma', serif";
    ctx.textAlign = "center";
    ctx.fillText("إِنْجَازٌ قُرْآنِيٌّ مُتَأَلِّقٌ", 540, 165);

    ctx.fillStyle = "#A7F3D0";
    ctx.font = "24px 'Tahoma', 'Arial'";
    ctx.fillText(milestoneData.message || "مبارك المداومة والاستمرار في تلاوة كتاب الله!", 540, 215);

    // صورة الأفاتار متوّجة بالإطار النجمي الملكي
    const avatarCenterY = 340;
    const avatarRadius = 82;
    const avatarImg = await loadCanvasImage(getAvatarSrc(profile.avatar));
    drawAvatarWithStarFrame(ctx, 540, avatarCenterY, avatarRadius, avatarImg, profile.frame);

    ctx.fillStyle = "#FFFFFF";
    ctx.font = "bold 36px 'Traditional Arabic', 'Amiri', 'Cairo', 'Tahoma', serif";
    ctx.fillText(profile.name || "بطل القرآن الكريم", 540, 470);

    // صندوق السلسلة اليومية
    const boxY = 505;
    ctx.fillStyle = "rgba(0, 0, 0, 0.4)";
    ctx.beginPath();
    ctx.roundRect(140, boxY, 800, 290, 30);
    ctx.fill();
    ctx.strokeStyle = "rgba(245, 158, 11, 0.6)";
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = "#FDE047";
    ctx.font = "bold 92px 'Tahoma', 'Arial'";
    ctx.fillText(String(milestoneData.days || 1), 540, boxY + 105);

    ctx.fillStyle = "#FFFFFF";
    ctx.font = "bold 32px 'Traditional Arabic', 'Amiri', 'Cairo', 'Tahoma', serif";
    ctx.fillText("يَوْمَاً مُتَتَالِيَةً فِي صُحْبَةِ القُرْآن", 540, boxY + 170);

    const curSurah = SURAHS.find(s => s.number === profile.currentSurah);
    ctx.fillStyle = "#6EE7B7";
    ctx.font = "bold 25px 'Tahoma', 'Arial'";
    ctx.fillText(`سورة ${curSurah?.name || "النبأ"}`, 540, boxY + 220);

    ctx.fillStyle = "#FCD34D";
    ctx.font = "bold 23px 'Tahoma', 'Arial'";
    ctx.fillText(`${formatCoins(getCoins())} نجمة وهمّة مكتسبة`, 540, boxY + 262);

    // 7. شريط التطبيق المعتمد واسمه وصورته والتاريخ (بدون مكان تحميل وبدون كلمة إصدار)
    const footY = 820;
    const footH = 470;

    // بطاقة خلفية زجاجية كحلية زمردية ملكية
    const footGrad = ctx.createLinearGradient(80, footY, 1000, footY + footH);
    footGrad.addColorStop(0, "rgba(10, 38, 26, 0.94)");
    footGrad.addColorStop(0.5, "rgba(12, 49, 34, 0.95)");
    footGrad.addColorStop(1, "rgba(8, 30, 20, 0.96)");
    ctx.fillStyle = footGrad;
    ctx.beginPath();
    ctx.roundRect(80, footY, 920, footH, 32);
    ctx.fill();

    ctx.strokeStyle = "#F59E0B";
    ctx.lineWidth = 3;
    ctx.stroke();

    // إطار داخلي ذهبي رفيع
    ctx.strokeStyle = "rgba(253, 230, 138, 0.35)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(94, footY + 14, 892, footH - 28, 22);
    ctx.stroke();

    // آية قرآنية كريمة في أعلى البطاقة
    ctx.textAlign = "center";
    ctx.fillStyle = "#FEF08A";
    ctx.font = "bold 28px 'Traditional Arabic', 'Amiri', 'Cairo', 'Tahoma', serif";
    ctx.fillText("« وَفِي ذَٰلِكَ فَلْيَتَنَافَسِ الْمُتَنَافِسُونَ »", 540, footY + 65);

    ctx.fillStyle = "#A7F3D0";
    ctx.font = "18px 'Tahoma', 'Arial'";
    ctx.fillText("هنيئاً لك الاستمرار والمواظبة في تلاوة وحفظ كتاب الله العزيز", 540, footY + 102);

    // خط فاصل ذهبي
    ctx.strokeStyle = "rgba(245, 158, 11, 0.4)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(130, footY + 130);
    ctx.lineTo(950, footY + 130);
    ctx.stroke();

    // صورة التطبيق / القارئ داخل ميدالية دائرية ذهبية
    const appImgX = 220;
    const appImgY = footY + 235;
    const appImgR = 64;

    // هالة ذهبية حول الشعار
    const appAura = ctx.createRadialGradient(appImgX, appImgY, appImgR - 5, appImgX, appImgY, appImgR + 20);
    appAura.addColorStop(0, "rgba(245, 158, 11, 0.45)");
    appAura.addColorStop(1, "rgba(245, 158, 11, 0)");
    ctx.fillStyle = appAura;
    ctx.beginPath();
    ctx.arc(appImgX, appImgY, appImgR + 20, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.arc(appImgX, appImgY, appImgR, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
    ctx.fillStyle = "#FFFFFF";
    ctx.fill();

    const appPhoto = (await loadCanvasImage("/pwa-512x512.png")) || (await loadCanvasImage("/my-photo.png"));
    if (appPhoto && appPhoto.naturalWidth > 0) {
      ctx.drawImage(appPhoto, appImgX - appImgR, appImgY - appImgR, appImgR * 2, appImgR * 2);
    } else {
      drawCanvasStar(ctx, appImgX, appImgY, 38, "#F59E0B");
    }
    ctx.restore();

    ctx.strokeStyle = "#F59E0B";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(appImgX, appImgY, appImgR + 2, 0, Math.PI * 2);
    ctx.stroke();

    // اسم التطبيق والشيخ بجانب الصورة
    ctx.textAlign = "right";
    ctx.fillStyle = "#FDE047";
    ctx.font = "bold 32px 'Traditional Arabic', 'Amiri', 'Cairo', 'Tahoma', serif";
    ctx.fillText("تَطْبِيقُ الْمُصْحَفِ الْمُرَتَّلِ بِرِوَايَةِ وَرْش", 930, footY + 205);

    ctx.fillStyle = "#FFFFFF";
    ctx.font = "bold 24px 'Traditional Arabic', 'Amiri', 'Cairo', 'Tahoma', serif";
    ctx.fillText("الْقَارِئُ الشَّيْخُ: حَاج أَيُّوب أَمِين", 930, footY + 250);

    ctx.fillStyle = "#A7F3D0";
    ctx.font = "18px 'Tahoma', 'Arial'";
    ctx.fillText("ركن أبطال القرآن الكريم • حفظ • تجويد • مدارسة", 930, footY + 290);

    // خط فاصل سفلي
    ctx.strokeStyle = "rgba(245, 158, 11, 0.4)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(130, footY + 340);
    ctx.lineTo(950, footY + 340);
    ctx.stroke();

    // خانة التاريخ بدون كلمة إصدار
    const today = new Date();
    const dateBoxW = 420;
    const dateBoxH = 54;
    const dateBoxX = 520;
    const dateBoxY = footY + 375;

    ctx.fillStyle = "rgba(245, 158, 11, 0.18)";
    ctx.beginPath();
    ctx.roundRect(dateBoxX, dateBoxY, dateBoxW, dateBoxH, 16);
    ctx.fill();

    ctx.strokeStyle = "#F59E0B";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.fillStyle = "#FDE047";
    ctx.font = "bold 18px 'Tahoma', 'Arial'";
    ctx.fillText(`${today.getDate()} / ${today.getMonth() + 1} / ${today.getFullYear()} م`, dateBoxX + dateBoxW / 2, dateBoxY + 35);

    // رسالة فخر في اليسار
    ctx.textAlign = "center";
    ctx.fillStyle = "#CBD5E1";
    ctx.font = "bold 16px 'Tahoma', 'Arial'";
    ctx.fillText(" فخورون بهمتك العالية وبإنجازك المستمر", 300, dateBoxY + 35);

    canvas.toBlob(async (blob) => {
      if (!blob) return;
      const file = new File([blob], `ميلستون-${milestoneData.days}يوم-${profile.name || "بطل"}.png`, { type: "image/png" });

      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({
            title: milestoneData.title,
            text: `${milestoneData.message} — ${milestoneData.days} يوماً متتالية في حفظ وتلاوة كتاب الله الكريم مع تطبيق المصحف المرتل برواية ورش`,
            files: [file],
          });
          toast({ title: "تمت المشاركة بنجاح!", description: "بارك الله في همتك القرآنية" });
          return;
        } catch {
          // Fallback to download
        }
      }

      const filename = `ميلستون-${milestoneData.days}يوم-${profile.name || "بطل"}.png`;
      await saveImageDataUrl(canvas.toDataURL("image/png"), filename);
      toast({ title: "تم حفظ الصورة الفاخرة!", description: "ابحث في مجلد التنزيلات بجهازك" });
    }, "image/png");
  };

  // تجهيز معاينة صورة الشهادة عند فتح نافذة التصدير
  useEffect(() => {
    if (!showCertificate) return;
    let cancelled = false;
    setCertificatePreview(null);
    void (async () => {
      try {
        const built = await buildProgressCertificateCanvas();
        if (!cancelled && built) setCertificatePreview(built.canvas.toDataURL("image/png"));
      } catch {
        /* ignore */
      }
    })();
    return () => { cancelled = true; };
  }, [showCertificate]);

  // نسخ ملخص الإنجاز كنص للمشاركة السريعة
  const copyProgressSummary = async () => {
    const cur = SURAHS.find(s => s.number === profile.currentSurah)?.name || "النبأ";
    const name = profile.name || "بطل القرآن";
    const text = [
      "شهادة تقدم قرآنية",
      `الاسم: ${name}`,
      `السورة الحالية: سورة ${cur}`,
      `دقائق التلاوة والمدارسة: ${progress.minutes || 0}`,
      `النجوم المكتسبة: ${formatCoins(getCoins())}`,
      `الأيام المتتالية: ${streakDays || 1}`,
      "— تطبيق المصحف المرتل برواية ورش، القارئ الشيخ حاج أيوب أمين",
    ].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      toast({ title: "تم نسخ ملخص الشهادة", description: "يمكنك لصقه في أي تطبيق للمشاركة" });
    } catch {
      toast({ title: "تعذر النسخ", description: "المتصفح لا يسمح بالوصول إلى الحافظة", variant: "destructive" });
    }
  };

  // فتح نافذة الشهادة مع معاينة
  const openCertificate = () => {
    setStreakDays(calculateStreak().currentStreak);
    setShowCertificate(true);
    setCertificateReady(false);
  };

  // شاشة تأكيد السورة الحالية — تظهر مرة واحدة كل يوم عند دخول ركن الألعاب
  if (showSurahConfirm && profile.currentSurah) {
    const cur = SURAHS.find(s => s.number === profile.currentSurah);
    return (
      <div className="min-h-screen page-nour text-foreground pb-8" dir="rtl">
        <div className="mx-auto max-w-md px-4 py-10 space-y-6 animate-fade-up">
          <div className="text-center space-y-3">
            <p className="text-muted-foreground font-bold text-lg">أهلاً بعودتك! أنت الآن في</p>
            <div className="card-nour p-8">
              <p className="text-4xl font-extrabold text-gradient-gold drop-shadow-md">سورة {cur?.name}</p>
            </div>
          </div>
          <button onClick={confirmTodaySurah} className="btn-emerald w-full p-4 rounded-2xl font-bold text-xl shadow-lg active:scale-95">
            نعم، أكمل في سورة {cur?.name}
          </button>
          <button onClick={requestSurahChange} className="w-full p-4 rounded-2xl font-bold text-lg bg-card border-2 border-border hover:border-accent/50 active:scale-95 transition-all">
            تغيير السورة {hasKidsPin() ? "(برمز ولي الأمر)" : ""}
          </button>
        </div>
      </div>
    );
  }

  if (showSurahSelector || !profile.currentSurah) {
    return (
      <div className="min-h-screen page-nour text-foreground pb-8" dir="rtl">
        <div className="mx-auto max-w-md px-4 py-8 space-y-6 animate-fade-up">
          <div className="text-center space-y-3 mb-6">
            <h1 className="text-3xl font-extrabold text-gradient-gold drop-shadow-md">بطل التحدي الأسطوري</h1>
            <p className="text-muted-foreground font-bold text-lg">أين وصلت في الحفظ؟ حدد السورة لنبدأ!</p>
          </div>
          <div className="grid grid-cols-2 gap-3 max-h-[65vh] overflow-y-auto p-1 custom-scrollbar">
            {SURAHS.filter(s => s.number !== 1).map(s => (
              <button key={s.number} onClick={() => { setCurrentSurah(s.number); setProfile({ ...profile, currentSurah: s.number }); setShowSurahSelector(false); }}
                className={`p-4 rounded-2xl border-2 font-extrabold text-xl active:scale-95 transition-all ${profile.currentSurah === s.number ? 'bg-accent/20 border-accent text-accent shadow-[0_0_15px_rgba(var(--accent),0.3)]' : 'bg-card border-border hover:border-accent/50 text-foreground'}`}>
                {s.name}
              </button>
            ))}
          </div>
          {!!profile.currentSurah && (
            <button onClick={() => setShowSurahSelector(false)} className="btn-emerald w-full p-4 rounded-2xl font-bold text-xl shadow-lg active:scale-95">متابعة اللعب</button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen-safe page-nour text-foreground w-full kids-games-wrap arena-v2" dir="rtl">
      {/* خلفية الساحة الجديدة — سماء وزمرّد */}
      <div className="arena-v2-bg" aria-hidden />

      {burst && (
        <div className="pointer-events-none fixed inset-0 z-[95] flex items-center justify-center overflow-hidden" aria-hidden>
          {burst.bits.map((b) => (
            <span
              key={`burst-${b.i}`}
              className="crazy-burst-particle absolute text-2xl sm:text-3xl"
              style={{
                ["--bx" as string]: `${b.bx}px`,
                ["--by" as string]: `${b.by}px`,
                ["--br" as string]: `${b.br}deg`,
                animationDuration: `${b.dur}s`,
              } as React.CSSProperties}
            >
              {b.emoji}
            </span>
          ))}
        </div>
      )}
      <div className={`relative z-[1] mx-auto w-full px-3 py-3 sm:px-4 sm:py-4 space-y-3 sm:space-y-4 container-mobile transition-all duration-300 ${active ? "max-w-3xl" : ""}`}>
        <header className="relative overflow-hidden rounded-[1.9rem] border border-white/25 bg-gradient-to-l from-indigo-600 via-violet-600 to-sky-500 p-3 sm:p-4 text-white shadow-[0_18px_45px_-18px_rgba(79,70,229,0.65)] flex flex-wrap items-center justify-between gap-2">
          <span aria-hidden className="pointer-events-none absolute inset-0 opacity-[0.16]" style={{ backgroundImage: "radial-gradient(circle, #fff 1.2px, transparent 1.3px)", backgroundSize: "22px 22px" }} />
          <span aria-hidden className="pointer-events-none absolute -top-12 -left-10 h-36 w-36 rounded-full bg-amber-300/25 blur-3xl" />
          <button onClick={headerBack} title={active ? "الرجوع إلى قائمة الألعاب" : "الخروج إلى التلاوات"} data-tour="games-back" className="relative flex h-9 sm:h-10 shrink-0 items-center gap-1.5 rounded-full bg-white/15 text-white px-3 sm:px-4 text-xs sm:text-sm font-extrabold hover:bg-white/25 active:scale-95 border border-white/25 shadow-sm backdrop-blur-sm">
            <ArrowRight className="h-4 w-4" /> {active ? (isGameCompleted ? "إنهاء والرجوع للألعاب" : "الرجوع للألعاب") : "الخروج للتلاوات"}
          </button>

          {active && def ? (
            <div className="relative flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/15 border border-white/25 shadow-sm backdrop-blur-sm">
              {(() => { const I = iconFor(def.icon); return <I className="w-4 h-4 text-amber-200" />; })()}
              <span className="font-extrabold text-xs sm:text-sm text-white">{def.title}</span>
            </div>
          ) : (
            <h1 className="relative font-extrabold text-base sm:text-lg text-white order-first w-full text-center sm:w-auto sm:order-none inline-flex items-center justify-center gap-1.5 drop-shadow-sm">
              <Crown className="w-4 h-4 text-amber-200 arena-crown-bob" />
              <span>ساحة ألعاب الأبطال</span>
            </h1>
          )}

          <div className="relative flex items-center gap-1.5 shrink-0">

            <span className="inline-flex items-center gap-1 rounded-full bg-white/20 border border-white/25 text-white font-extrabold text-xs sm:text-sm px-2.5 sm:px-3 h-9 sm:h-10 shrink-0 shadow-sm backdrop-blur-sm">
              <Star className="arena-coin-pop w-4 h-4 shrink-0 fill-amber-300 text-amber-300" /> <span>{formatCoins(coins)} نجمة</span>
            </span>

            <button
              onClick={() => setShowSoundPanel(true)}
              aria-label="صوت الألعاب"
              title="صوت الألعاب الحماسي"
              data-tour="games-sound"
              className={`relative w-9 h-9 sm:w-10 sm:h-10 shrink-0 rounded-2xl flex items-center justify-center active:scale-95 border shadow-md transition-all ${soundOn ? "bg-white/15 text-white hover:bg-white/25 border-white/25" : "bg-rose-500/30 text-white hover:bg-rose-500/45 border-white/40 arena-hype-pulse"}`}
            >
              {soundOn ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
            </button>

            {!active && (
              <>
                <button
                  onClick={() => setShowGamesGuide(true)}
                  aria-label="دليل الألعاب"
                  title="دليل الألعاب: طريقة اللعب وشرح كل زر"
                  data-tour="games-guide"
                  className="w-9 h-9 sm:w-10 sm:h-10 shrink-0 rounded-2xl bg-amber-300/25 text-amber-100 hover:bg-amber-300/40 flex items-center justify-center active:scale-95 border border-amber-200/50 shadow-md arena-hype-pulse"
                >
                  <HelpCircle className="w-5 h-5" />
                </button>
                <button
                  onClick={() => setShowWheelModal(true)}
                  aria-label="عجلة البركة اليومية"
                  title="عجلة البركة اليومية"
                  data-tour="games-wheel"
                  className="relative w-9 h-9 sm:w-10 sm:h-10 shrink-0 rounded-2xl bg-gradient-to-br from-emerald-300 via-amber-300 to-amber-500 text-emerald-950 hover:brightness-105 flex items-center justify-center active:scale-95 border border-white/60 shadow-md"
                >
                  <RefreshCw className="w-4 h-4 sm:w-5 sm:h-5" />
                  {!hasSpunWheelToday() && !hasSeenWheelToday() && canSpinWheelNow().canSpin && (
                    <span className="absolute -top-2 -right-2 rounded-full bg-emerald-500 px-1.5 py-0.5 text-[8px] font-black text-white shadow-md ring-2 ring-indigo-600 animate-pulse">
                      جاهزة
                    </span>
                  )}
                </button>
                <button
                  onClick={() => navigate("/profiles")}
                  aria-label="تبديل الحساب"
                  title="تبديل الحساب"
                  className="w-9 h-9 sm:w-10 sm:h-10 shrink-0 rounded-2xl bg-white/15 text-white hover:bg-white/25 flex items-center justify-center active:scale-95 border border-white/25 shadow-sm backdrop-blur-sm"
                >
                  <Sparkles className="w-4 h-4" />
                </button>
                <button                   onClick={() => setShowBadges(true)} aria-label="الأوسمة والإنجازات" title="الأوسمة والإنجازات" data-tour="games-badges" className="w-9 h-9 sm:w-10 sm:h-10 shrink-0 rounded-2xl bg-white/15 text-amber-200 hover:bg-white/25 flex items-center justify-center active:scale-95 border border-white/25 shadow-sm backdrop-blur-sm"><Trophy className="w-5 h-5" /></button>
                <button onClick={openParent} aria-label="إعدادات ولي الأمر" title="إعدادات ولي الأمر" data-tour="games-parent" className="w-9 h-9 sm:w-10 sm:h-10 shrink-0 rounded-2xl bg-white/15 text-white hover:bg-white/25 flex items-center justify-center active:scale-95 border border-white/25 shadow-sm backdrop-blur-sm"><Settings className="w-5 h-5" /></button>
                <button onClick={openCertificate} aria-label="شهادة التقدم" title="تصدير الشهادة" data-tour="games-certificate" className="w-9 h-9 sm:w-10 sm:h-10 shrink-0 rounded-2xl bg-white/15 text-amber-200 hover:bg-white/25 flex items-center justify-center active:scale-95 border border-white/25 shadow-sm backdrop-blur-sm"><Award className="w-5 h-5" /></button>
              </>
            )}
          </div>
        </header>

        {/* مساحة إعلانية تمت إزالتها بناء على طلبك */}

        {def && (def.remote || def.engine === "remote") ? (
          <RemoteGameFrame def={def} onExit={requestExitGame} />
        ) : def && Engine ? (
          <div data-game-panel className="arena-portal-open card-nour p-3.5 sm:p-6 rounded-3xl border-2 border-accent/25 bg-card/95 shadow-2xl backdrop-blur-md game-container space-y-3">
            {/* شريط تحدي الألعاب العلوي (HUD) */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-accent/25 bg-gradient-to-l from-accent/10 via-card to-emerald-500/10 px-3 py-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <Avatar name={profile.avatar} frame={profile.frame} className="w-10 h-10 shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-black text-foreground truncate">{profile.name || "بطل القرآن"}</p>
                  <p className="text-[10px] font-bold text-muted-foreground flex items-center gap-1">
                    <BookOpen className="w-3 h-3 text-accent shrink-0" />
                    <span>سورة {SURAHS.find(s => s.number === profile.currentSurah)?.name || "الفاتحة"}</span>
                    <span>•</span>
                    <span>{categoryLabel(categoryForGame(def))}</span>
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-400/30 px-2.5 py-1 text-[11px] font-black text-amber-700 dark:text-amber-300">
                  <Star className="w-3.5 h-3.5 fill-current" />
                  <span>{formatCoins(coins)}</span>
                </span>
              </div>
            </div>
            {profile.playMinutes > 0 && (
              <div className="mb-2 p-2 sm:p-2.5 rounded-2xl bg-secondary/40 border border-border/60">
                <div className="flex items-center justify-between text-[11px] font-bold text-muted-foreground mb-1">
                  <span className="inline-flex items-center gap-1 text-amber-500"><Clock className="w-3.5 h-3.5" /> وقت اللعب المتبقي</span>
                  <span>{Math.max(0, profile.playMinutes - (progress.played || 0))} دقيقة</span>
                </div>
                <div className="h-2 rounded-full bg-secondary overflow-hidden">
                  <div className={`h-full transition-all duration-500 ${playPct >= 100 ? "bg-destructive" : "bg-amber-500"}`} style={{ width: `${Math.min(100, playPct)}%` }} />
                </div>
              </div>
            )}
            <Suspense fallback={<GameBootLoader />}>
              <Engine def={def} minSurah={profile.currentSurah || 38} onBack={requestExitGame} onExit={requestExitGame} />
            </Suspense>
          </div>
        ) : gamesAgeLocked ? (
          <div className="relative overflow-hidden rounded-[2rem] border-2 border-amber-500/45 bg-card/95 backdrop-blur-md p-6 sm:p-8 text-center shadow-2xl space-y-5 animate-fade-up my-4">
            <span className="pointer-events-none absolute -top-12 -left-12 w-36 h-36 rounded-full bg-amber-400/20 blur-3xl" aria-hidden />
            <span className="pointer-events-none absolute -bottom-12 -right-12 w-36 h-36 rounded-full bg-emerald-400/15 blur-3xl" aria-hidden />

            <div className="relative mx-auto w-20 h-20 rounded-3xl bg-amber-500/15 border-2 border-amber-500/35 text-amber-600 dark:text-amber-400 flex items-center justify-center shadow-inner">
              <Lock className="w-10 h-10" />
            </div>

            <div className="relative space-y-2 max-w-md mx-auto">
              <span className="inline-block px-3 py-1 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 text-xs font-black border border-amber-500/30">
                حماية عمرية · {childAge} سنوات
              </span>
              <h2 className="font-extrabold text-xl sm:text-2xl text-foreground">
                الألعاب ممنوعة في هذا العمر
              </h2>
              <p className="text-xs sm:text-sm font-bold text-muted-foreground leading-relaxed">
                قسم الألعاب غير متاح حالياً لعمر {childAge} سنوات (يُمنع الدخول في سن ٥ سنوات فأقل حفاظاً على تركيز الطفل الصغير).
                سيُفتح ركن الألعاب تلقائياً عند بلوغ {MIN_GAMES_AGE} سنوات
                {daysToFive != null && daysToFive > 0 ? ` — متبقي ${daysToFive} يوماً` : ""}.
              </p>
            </div>

            <div className="relative flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-2">
              <button
                onClick={() => navigate("/audio")}
                className="w-full sm:w-auto px-5 py-3 rounded-2xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-white font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md active:scale-95 transition-all"
              >
                <Headphones className="w-4 h-4" />
                <span>الذهاب إلى تلاوات القرآن</span>
              </button>
              <button
                onClick={() => navigate("/mushaf")}
                className="w-full sm:w-auto px-5 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md active:scale-95 transition-all"
              >
                <BookOpen className="w-4 h-4" />
                <span>فتح المصحف الشريف</span>
              </button>
              <button
                onClick={() => navigate("/profiles")}
                className="w-full sm:w-auto px-5 py-3 rounded-2xl bg-secondary hover:bg-secondary/80 text-secondary-foreground border border-border font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-sm active:scale-95 transition-all"
              >
                <RefreshCw className="w-4 h-4" />
                <span>تبديل الحساب</span>
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* ── بطاقة البطل: ترحيب + نجوم + وقت في لوحة خضراء واحدة ── */}
            <div className="relative overflow-hidden rounded-[1.8rem] border-2 border-emerald-400/30 bg-gradient-to-br from-emerald-600 via-teal-600 to-sky-600 p-4 sm:p-5 text-white shadow-[0_18px_50px_-12px_rgba(16,185,129,0.45)] animate-fade-up">
              <span className="pointer-events-none absolute -top-3 right-10 text-3xl opacity-30 animate-float" aria-hidden></span>
              <span className="pointer-events-none absolute top-12 left-5 text-xl opacity-40 animate-kids-float" aria-hidden></span>
              <span className="pointer-events-none absolute bottom-3 left-16 text-lg opacity-30 animate-float" style={{ animationDelay: "1.2s" }} aria-hidden></span>
              <span className="pointer-events-none absolute -bottom-12 -left-12 w-44 h-44 rounded-full bg-white/10 blur-2xl" aria-hidden />
              <span className="pointer-events-none absolute -top-14 -right-14 w-40 h-40 rounded-full bg-amber-300/20 blur-2xl" aria-hidden />

              <div className="relative flex items-center gap-3 sm:gap-4">
                <button onClick={openShop} title="المتجر وتخصيص الشخصية والإطارات"
                  className="shrink-0 active:scale-95 hover:scale-105 transition-transform">
                  <Avatar name={profile.avatar} frame={profile.frame} className="w-16 h-16 sm:w-20 sm:h-20 drop-shadow-md" />
                </button>
                <div className="flex-1 min-w-0">
                  <p className="text-[11px] sm:text-xs font-bold text-emerald-50/80">مرحباً بعودتك</p>
                  <p className="font-extrabold text-lg sm:text-2xl truncate flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-amber-200 shrink-0" />
                    <span className="magical-kid-name-hero">{profile.name || "بطل القرآن"}</span>
                  </p>
                  {profile.honoraryTitle && (
                    <div className="mt-0.5 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-400/25 text-amber-200 text-[11px] font-black border border-amber-300/40">
                      {profile.honoraryTitle}
                    </div>
                  )}
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <button onClick={openShop} className="inline-flex items-center gap-1 rounded-full bg-white/20 border border-white/20 px-2.5 py-1 text-[10px] sm:text-[11px] font-black active:scale-95 transition-transform">
                      <Sparkles className="w-3 h-3" /> خصّص شخصيتك
                    </button>
                    <button onClick={() => setShowWheelModal(true)} className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-amber-400 to-orange-500 text-stone-950 font-black px-2.5 py-1 text-[10px] sm:text-[11px] shadow-sm active:scale-95 transition-transform">
                      <RefreshCw className="w-3 h-3" /> عجلة البركة اليومية
                      {!hasSpunWheelToday() && !hasSeenWheelToday() && canSpinWheelNow().canSpin && (
                        <span className="rounded-full bg-emerald-600 px-1.5 py-0.5 text-[8px] font-black text-white shadow-sm animate-pulse">
                          جاهزة
                        </span>
                      )}
                    </button>
                    <button onClick={() => navigate("/profiles")} className="inline-flex items-center gap-1 rounded-full bg-white/20 border border-white/20 px-2.5 py-1 text-[10px] sm:text-[11px] font-bold active:scale-95 transition-transform">
                      <RefreshCw className="w-3 h-3" /> تبديل الحساب
                    </button>
                  </div>
                </div>
              </div>

              <div className="relative mt-3 grid grid-cols-2 gap-2">
                <div className="rounded-2xl bg-white/15 backdrop-blur-sm border border-white/20 px-3 py-2 flex items-center gap-2">
                  <Star className="w-5 h-5 fill-current text-amber-300 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-black leading-none">{formatCoins(coins)}</p>
                    <p className="text-[10px] font-bold text-emerald-50/80 mt-0.5">نجمة في حصالتك</p>
                  </div>
                </div>
                <button onClick={() => setShowTimeModal(true)} title="تفاصيل وقت اللعب"
                  className="rounded-2xl bg-white/15 backdrop-blur-sm border border-white/20 px-3 py-2 flex items-center gap-2 text-right active:scale-95 transition-transform">
                  <Clock className="w-5 h-5 text-amber-200 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-black leading-none truncate">
                      {profile.playMinutes > 0
                        ? (progress.played || 0) >= profile.playMinutes
                          ? "انتهى ⏰"
                          : `${Math.max(0, profile.playMinutes - (progress.played || 0))} دقيقة`
                        : " مفتوح"}
                    </p>
                    <p className="text-[10px] font-bold text-emerald-50/80 mt-0.5">وقت اللعب المتبقي</p>
                  </div>
                </button>
              </div>
            </div>

            {/* ── صندوق عمري: الألعاب لا تعمل مع من هم دون ٥ سنوات ── */}
            {gamesAgeLocked && (
              <div className="relative overflow-hidden rounded-3xl border-2 border-amber-500/45 bg-gradient-to-br from-amber-500/20 via-amber-400/10 to-transparent p-4 sm:p-5 shadow-lg animate-fade-up">
                <span className="pointer-events-none absolute -top-8 -left-8 w-28 h-28 rounded-full bg-amber-400/20 blur-2xl" aria-hidden />
                <div className="relative flex items-start gap-3 sm:gap-4">
                  <span className="w-12 h-12 sm:w-14 sm:h-14 shrink-0 rounded-2xl bg-amber-500/25 text-amber-700 dark:text-amber-300 flex items-center justify-center ring-2 ring-amber-500/30">
                    <Lock className="w-6 h-6 sm:w-7 sm:h-7" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-extrabold text-sm sm:text-base text-amber-800 dark:text-amber-200 leading-relaxed">
                      الألعاب لا تعمل مع طفلك في هذا العمر
                    </p>
                    <p className="text-[11px] sm:text-xs font-bold text-amber-800/85 dark:text-amber-200/85 leading-relaxed mt-1">
                      عمره الآن {childAge} سنوات — الألعاب تفتح من عمر {MIN_GAMES_AGE} سنوات
                      {daysToFive != null && daysToFive > 0 ? `، بقي ${daysToFive} يومًا` : ""}. استماعه وتلاوته متاحان في هذا الركن.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* ── شريط قفل الدراسة أو المجانية ── */}
            {studyLocked ? (
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 rounded-2xl border-2 border-amber-500/40 bg-amber-500/15 p-3.5 animate-fade-in shadow-md">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-amber-500/25 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0">
                    <Lock className="w-5 h-5 animate-pulse" />
                  </div>
                  <div>
                    <h4 className="text-sm font-black text-amber-800 dark:text-amber-200">
                      الألعاب مقفلة حتى تكمل ورد دراستك وتلاوتك
                    </h4>
                    <p className="text-xs font-bold text-amber-700/80 dark:text-amber-300/80">
                      المتبقي: {getRemainingStudyMinutes()} دقيقة قراءة لفتح كل الألعاب
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => navigate("/audio")}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 text-white font-extrabold text-xs shadow-md hover:scale-105 active:scale-95 transition-all shrink-0"
                >
                  <Headphones className="w-4 h-4" /> إلى الدرس والتلاوة
                </button>
              </div>
            ) : !gamesAgeLocked ? (
              <div className="flex items-center gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 animate-fade-in">
                <Sparkles className="w-4 h-4 text-amber-400 animate-bounce shrink-0" />
                <span className="text-xs font-black text-emerald-600 dark:text-emerald-300 flex-1">أحسنت! أكملت دراستك وجميع الألعاب مفتوحة لك الآن</span>
                <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-extrabold text-emerald-600 dark:text-emerald-300 shrink-0">مفتوحة الآن</span>
              </div>
            ) : null}

            {/* ── ساحة تحديات القرآن الكبرى + اختيار الفئة + إطلاق تحدي عشوائي ── */}
            {(() => {
              const filteredGames = gameCategory === "all"
                ? myGames
                : myGames.filter((g) => categoryForGame(g) === gameCategory);
              const pickRandomGame = () => {
                if (tilesLocked || filteredGames.length === 0) return;
                const randomGame = filteredGames[Math.floor(Math.random() * filteredGames.length)];
                if (randomGame) tapGame(randomGame.id);
              };
              const tabIcon = (k: GameCategoryKey) => {
                if (k === "listening") return Headphones;
                if (k === "ayahs") return BookOpen;
                if (k === "challenge") return Brain;
                if (k === "numbers") return Hash;
                return Gamepad2;
              };
              return (
                <>
                  <div className="arena-rise mt-4 relative overflow-hidden rounded-[2rem] border border-indigo-400/30 arena-v2-shell p-4 sm:p-5 shadow-[0_22px_55px_-30px_rgba(79,70,229,0.6)]">
                    {/* شفق سحري متحرك خلف الساحة */}
                    <span className="arena-aurora pointer-events-none absolute inset-0 opacity-[0.14] dark:opacity-[0.22]" aria-hidden />
                    <span className="pointer-events-none absolute -top-10 -left-10 w-32 h-32 rounded-full bg-accent/20 blur-2xl" aria-hidden />
                    <span className="pointer-events-none absolute -bottom-12 -right-8 w-36 h-36 rounded-full bg-emerald-400/20 blur-2xl" aria-hidden />
                    {/* نجوم تتلألأ */}
                    <Sparkles className="arena-twinkle pointer-events-none absolute top-3 left-6 w-3.5 h-3.5 text-amber-400" style={{ animationDelay: "0.4s" }} aria-hidden />
                    <Sparkles className="arena-twinkle pointer-events-none absolute top-11 left-24 w-2.5 h-2.5 text-emerald-400" style={{ animationDelay: "1.4s" }} aria-hidden />
                    <Sparkles className="arena-twinkle pointer-events-none absolute bottom-4 left-14 w-3 h-3 text-sky-400" style={{ animationDelay: "2.2s" }} aria-hidden />
                    <div className="relative flex flex-wrap items-center justify-between gap-2.5">
                      <div className="flex items-center gap-2.5">
                        <span className="arena-badge-glow w-11 h-11 rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-stone-950 flex items-center justify-center shrink-0">
                          <Crown className="arena-crown-bob w-6 h-6" />
                        </span>
                        <div>
                          <h3 className="font-black text-base sm:text-xl text-foreground flex flex-wrap items-center gap-2">
                            <span className="arena-title-glow">تحديات القرآن الأسطورية</span>
                            <span className="rounded-full bg-accent/15 border border-accent/30 px-2 py-0.5 text-[10px] sm:text-xs font-extrabold text-accent">
                              {myGames.length} لعبة سحرية
                            </span>
                          </h3>
                          <p className="text-[11px] font-bold text-muted-foreground">
                            اختر تحدّيك، اجمع النجوم، وتوّج نفسك بلقب بطل القرآن
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <button
                          onClick={requestSurahChange}
                          className="text-[11px] font-extrabold text-accent bg-accent/15 border border-accent/30 px-3 py-1.5 rounded-full hover:bg-accent/25 transition-colors shrink-0"
                          title="تغيير سورة التحدي"
                        >
                          سورة {SURAHS.find(s => s.number === profile.currentSurah)?.name}
                        </button>
                        {!tilesLocked && filteredGames.length > 0 && (
                          <button
                            onClick={pickRandomGame}
                            title="اختر لعبة عشوائية متاحة وابدأها الآن"
                            data-tour="games-random"
                            className="arena-hype-pulse inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-emerald-500 to-teal-600 text-white px-3.5 py-1.5 text-[11px] sm:text-xs font-black shadow-md hover:brightness-105 active:scale-95 transition-all shrink-0"
                          >
                            <Sparkles className="arena-twinkle w-3.5 h-3.5" />
                            <span>تحدٍّ عشوائي الآن</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* تبويبات فئات التحدي القرآنية */}
                    <div className="relative mt-3 flex flex-wrap gap-1.5">
                      {CATEGORY_TABS.map((tab) => {
                        const TabIcon = tabIcon(tab.key);
                        const count = tab.key === "all"
                          ? myGames.length
                          : myGames.filter((g) => categoryForGame(g) === tab.key).length;
                        const activeTab = gameCategory === tab.key;
                        return (
                          <button
                            key={tab.key}
                            onClick={() => setGameCategory(tab.key)}
                            title={`عرض ألعاب فئة: ${tab.label}`}
                            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] sm:text-xs font-extrabold transition-all active:scale-95 ${activeTab
                              ? "bg-accent text-accent-foreground shadow-md ring-2 ring-accent/30"
                              : "bg-card/80 text-muted-foreground border border-border hover:border-accent/40 hover:text-foreground"
                              }`}
                          >
                            <TabIcon className="w-3.5 h-3.5 shrink-0" />
                            <span>{tab.label}</span>
                            <span className={`rounded-full px-1.5 py-0.5 text-[10px] ${activeTab ? "bg-black/15" : "bg-secondary"}`}>
                              {count}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* ── شبكة الألعاب القرآنية: بطاقات أركيد مطورة ── */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4 mt-3">
                    {filteredGames.map((g, gi) => {
                      const I = iconFor(g.icon);
                      const cat = categoryForGame(g);
                      return (
                        <button
                          key={g.id}
                          onClick={() => tapGame(g.id)}
                          title={`${g.title} — ${g.cost > 0 ? `تُفتح بـ ${g.cost} نجمة` : "مجانية"} — اضغط للعب`}
                          {...(gi === 0 ? { "data-game-entry": "" } : {})}
                          className={`arena-card arena-game-card group relative overflow-hidden rounded-[1.75rem] border bg-gradient-to-b from-card via-card to-secondary/55 p-3 sm:p-4 text-right transition-all duration-200 animate-fade-up ${tilesLocked
                            ? "opacity-65 border-border"
                            : "border-white/70 dark:border-white/10 hover:border-indigo-400/60 active:scale-95"
                            }`}
                          style={{ animationDelay: `${Math.min(gi, 10) * 50}ms` }}
                        >
                          <div className={`absolute inset-0 opacity-[0.11] group-hover:opacity-[0.18] transition-opacity ${g.tint}`} />
                          <Sparkles
                            className={`pointer-events-none absolute bottom-2 left-2 w-3 h-3 arena-twinkle ${tilesLocked ? "text-muted-foreground" : "text-amber-400"}`}
                            style={{ animationDelay: `${(gi % 6) * 0.45}s` }}
                            aria-hidden
                          />
                          <div className="relative flex flex-col items-center text-center gap-2">
                            <div className="w-full flex items-center justify-between gap-1 text-[9px] sm:text-[10px] font-black">
                              <span className="rounded-full bg-secondary/90 text-muted-foreground px-2 py-0.5 truncate max-w-[65%]">
                                {categoryLabel(cat)}
                              </span>
                              <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-400/30 px-1.5 py-0.5 shrink-0">
                                <Star className="w-2.5 h-2.5 fill-current" />
                                <span>1-3</span>
                              </span>
                            </div>

                            <span className={`mt-0.5 w-16 h-16 sm:w-[4.75rem] sm:h-[4.75rem] rounded-[1.4rem] flex items-center justify-center shadow-[0_14px_30px_-14px_rgba(0,0,0,0.55)] ring-4 ring-card/80 transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-6 ${g.tint}`}>
                              <I className="w-8 h-8 sm:w-10 sm:h-10 drop-shadow-sm" />
                            </span>

                            <span className="block w-full font-black text-foreground text-sm sm:text-base leading-snug line-clamp-2 min-h-[2.4em]">
                              {g.title}
                            </span>

                            {tilesLocked ? (
                              <span className="inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-extrabold text-amber-600 dark:text-amber-400 bg-amber-500/10 border border-amber-500/25 rounded-full px-2.5 py-0.5">
                                <Lock className="w-3 h-3 fill-current" /> مقفل
                              </span>
                            ) : (
                              <span className="arena-hype-pulse inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-extrabold text-white bg-gradient-to-l from-indigo-600 to-sky-500 shadow-sm rounded-full px-3.5 py-1 transition-all group-hover:brightness-110 group-hover:gap-1.5">
                                <Play className="w-3 h-3 fill-current" /> العب الآن
                              </span>
                            )}
                          </div>
                          {tilesLocked && (
                            <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-background/70 backdrop-blur-sm rounded-[1.5rem] sm:rounded-[1.75rem] p-2">
                              <Lock className="w-8 h-8 text-amber-500 dark:text-amber-400 animate-pulse" />
                              {studyLocked ? (
                                <span className="text-[11px] font-black text-amber-800 dark:text-amber-200 text-center">أكمل دراستك أولاً</span>
                              ) : gamesAgeLocked ? (
                                <span className="text-[10px] font-black text-muted-foreground">من {MIN_GAMES_AGE} سنوات</span>
                              ) : null}
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </>
              );
            })()}

            {/* ── بطاقة الخروج للتلاوات ── */}
            <button onClick={() => navigate("/audio")} title="الانتقال إلى تلاوات القرآن" data-tour="games-exit" className="mt-3.5 relative overflow-hidden rounded-[1.6rem] p-[2px] active:scale-[0.98] transition-transform hover:shadow-xl hover:shadow-accent/30">
              <div className="absolute inset-0 bg-gradient-to-l from-accent via-amber-500 to-emerald-500 opacity-90" />
              <div className="relative rounded-[1.55rem] bg-card/95 backdrop-blur-md p-3.5 sm:p-4 flex items-center gap-3">
                <span className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-accent/15 text-accent flex items-center justify-center shrink-0"><Headphones className="w-7 h-7" /></span>
                <span className="flex-1 text-right">
                  <span className="block font-extrabold text-foreground text-base sm:text-lg leading-tight">إلى تلاوات القرآن</span>
                  <span className="block text-[11px] font-bold text-muted-foreground mt-0.5">استمع واربح النجوم — القراءة هي الكنز الحقيقي</span>
                </span>
                <span className="w-9 h-9 rounded-full bg-accent text-accent-foreground flex items-center justify-center shrink-0"><ArrowRight className="w-5 h-5" /></span>
              </div>
            </button>
          </>
        )}
      </div>



      {/* نافذة فتح لعبة بالنجوم (المال) */}
      {unlockDef && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-background/70 backdrop-blur-sm p-4" onClick={() => setUnlockDef(null)}>
          <div className="card-nour w-full max-w-sm p-6 text-center space-y-4 animate-fade-up" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1 rounded-full bg-accent/15 text-accent font-extrabold px-3 py-1.5"><Star className="w-4 h-4 fill-current" /> {coins}</span>
              <button onClick={() => setUnlockDef(null)} aria-label="إغلاق" className="w-9 h-9 rounded-full bg-secondary flex items-center justify-center active:scale-95 transition-transform"><X className="w-4 h-4" /></button>
            </div>
            <p className="text-lg font-extrabold text-foreground">افتح لعبة «{unlockDef.title}»؟</p>
            <p className="text-sm text-muted-foreground leading-relaxed">
              التكلفة: <span className="inline-flex items-center gap-1 font-extrabold text-accent align-middle">{unlockDef.cost} <Star className="w-4 h-4 fill-current" /></span>
              <br />القراءة والاستماع يمنحانك نجوماً أكثر بكثير من الألعاب
            </p>
            <div className="flex gap-2">
              <button onClick={buyGame} className="btn-gold flex-1 py-3 rounded-xl font-bold active:scale-95 transition-transform">فتح بالنجوم</button>
              <button onClick={() => setUnlockDef(null)} className="flex-1 py-3 rounded-xl font-bold bg-secondary text-secondary-foreground border border-border active:scale-95 transition-transform">إلغاء</button>
            </div>
          </div>
        </div>
      )}

      {pinAction && (
        <ParentalGateModal
          title={
            pinAction === "setparent" || pinAction === "setread"
              ? "إعداد رمز حماية وضع الأطفال"
              : pinAction === "parent"
                ? "الدخول لمنطقة الوالدين"
                : pinAction === "setsurah"
                  ? "تغيير السورة — أدخل رمز ولي الأمر"
                  : "الخروج من ركن الأطفال"
          }
          onSuccess={onPinSuccess}
          onCancel={() => setPinAction(null)}
        />
      )}

      {showBadges && (
        <Suspense fallback={null}>
          <BadgesModal onClose={() => setShowBadges(false)} />
        </Suspense>
      )}

      {/* رسالة التشجيع بعد إنجاز وقت الدراسة (عند الدخول للألعاب) */}
      {showEncourage && !tilesLocked && !active && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-sm bg-card rounded-3xl shadow-2xl border border-border p-6 text-center space-y-4 animate-fade-up">
            <div className="mx-auto w-20 h-20 rounded-2xl bg-success/15 flex items-center justify-center text-success">
              <PartyPopper className="w-10 h-10" />
            </div>
            <h3 className="text-xl font-extrabold text-foreground">أحسنت يا بطل القرآن!</h3>
            <p className="text-muted-foreground text-sm leading-relaxed">
              أنهيتَ وقت دراستك اليوم! أنتَ مستعد للتحدي الآن.
            </p>
            <div className="flex flex-col gap-2">
              <button onClick={dismissEncourage} className="w-full p-3 rounded-xl bg-accent hover:bg-accent/90 text-accent-foreground font-bold flex items-center justify-center gap-2 active:scale-95 transition-all shadow-lg">
                <Gamepad2 className="w-5 h-5" /> دخول الألعاب
              </button>
              <button onClick={dismissEncourage} className="w-full p-2.5 rounded-xl bg-secondary text-secondary-foreground font-bold active:scale-95 transition-all">
                لاحقاً
              </button>
            </div>
          </div>
        </div>
      )}

      {/* نافذة شهادة التقدم */}
      {showCertificate && (
        <div className="fixed inset-0 z-[230] flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto" onClick={() => setShowCertificate(false)}>
          <div className="w-full max-w-md bg-card rounded-3xl shadow-2xl border border-border p-4 sm:p-6 max-h-[92vh] overflow-y-auto animate-fade-up" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-3 sm:mb-4">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-l from-amber-500 to-rose-500 text-white font-extrabold text-xs px-3 py-1.5 shadow-sm"><Award className="w-3.5 h-3.5" /> شهادة الحماس</span>
              <button onClick={() => setShowCertificate(false)} aria-label="إغلاق" className="w-8 h-8 rounded-full bg-secondary flex items-center justify-center active:scale-95 transition-transform"><X className="w-4 h-4" /></button>
            </div>

            {certificatePreview ? (
              <div className="mb-4 overflow-hidden rounded-2xl border-2 border-amber-400/40 shadow-lg bg-secondary/30">
                <img src={certificatePreview} alt="معاينة شهادة التقدم" className="w-full h-auto block" />
              </div>
            ) : (
              <div className="mb-4 rounded-2xl border border-dashed border-border bg-secondary/30 p-6 text-center text-[11px] font-bold text-muted-foreground">
                جاري تجهيز معاينة الشهادة...
              </div>
            )}

            <div className="text-center space-y-4">
              <div className="mx-auto w-24 h-24 flex items-center justify-center">
                <Avatar name={profile.avatar} frame={profile.frame} className="w-full h-full drop-shadow-xl" />
              </div>

              <div className="space-y-1">
                <p className="text-muted-foreground text-sm">تُمنح هذه الشهادة الحماسية إلى</p>
                <p className="text-2xl font-extrabold">
                  <span className="magical-kid-name">{profile.name || "بطل القرآن"}</span>
                </p>
                <p className="text-muted-foreground text-sm">لمشاركته في تعلم القرآن الكريم</p>
              </div>

              <div className="bg-secondary/50 rounded-2xl p-4 space-y-2">
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">السورة الحالية</span>
                  <span className="font-bold text-foreground">سورة {SURAHS.find(s => s.number === profile.currentSurah)?.name || "النبأ"}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">وقت الدراسة</span>
                  <span className="font-bold text-foreground">{progress.minutes} دقيقة</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">النجوم المكتسبة</span>
                  <span className="font-bold text-accent">{formatCoins(getCoins())}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">الأيام المتتالية</span>
                  <span className="font-bold text-success">{streakDays || 1} يوم</span>
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <div className="grid grid-cols-1 gap-2">
                  <button onClick={generateCertificate} className="p-3 rounded-xl bg-gradient-to-l from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 active:scale-95 transition-all shadow-lg">
                    <Download className="w-4 h-4 shrink-0" /> تصدير وتحميل الشهادة (PNG)
                  </button>
                  <div className="grid grid-cols-2 gap-2">
                    <button onClick={shareProgressCertificate} className="p-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 active:scale-95 transition-all shadow-lg">
                      <Share2 className="w-4 h-4 shrink-0" /> مشاركة الصورة
                    </button>
                    <button onClick={() => void copyProgressSummary()} className="p-3 rounded-xl bg-secondary hover:bg-secondary/80 text-secondary-foreground border border-border font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 active:scale-95 transition-all">
                      <Copy className="w-4 h-4 shrink-0" /> نسخ الملخص
                    </button>
                  </div>
                </div>
                <button onClick={() => setShowCertificate(false)} className="w-full p-2.5 rounded-xl bg-secondary text-secondary-foreground font-bold active:scale-95 transition-all">
                  إغلاق
                </button>
              </div>

              {certificateReady && (
                <p className="text-xs text-success text-center"> تم حفظ الشهادة في جهازك — ابحث في مجلد التنزيلات</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* نافذة تفاصيل الوقت المتبقي للأطفال */}
      {showTimeModal && (
        <div className="fixed inset-0 z-[230] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 animate-fade-in" onClick={() => setShowTimeModal(false)}>
          <div className="w-full max-w-sm bg-card rounded-3xl shadow-2xl border border-border p-6 text-center space-y-4 animate-fade-up" onClick={e => e.stopPropagation()}>
            <div className="mx-auto w-14 h-14 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-500">
              <Clock className="w-7 h-7 animate-bounce" />
            </div>

            <div>
              <h3 className="text-xl font-extrabold text-foreground">عداد الوقت والهمّة ⏰</h3>
              <p className="text-xs text-muted-foreground font-bold mt-1">تتبع وقت اللعب ودراسة القرآن لليوم</p>
            </div>

            <div className="bg-secondary/40 rounded-2xl p-4 space-y-3 text-right">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-muted-foreground flex items-center gap-1.5">
                  <Gamepad2 className="w-4 h-4 text-accent" /> الوقت المتبقي للعب:
                </span>
                <span className="text-accent font-black text-sm">
                  {profile.playMinutes > 0
                    ? `${Math.max(0, profile.playMinutes - (progress.played || 0))} دقيقة`
                    : "مفتوح بلا حدود"}
                </span>
              </div>

              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-muted-foreground flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-muted-foreground" /> تم اللعب اليوم:
                </span>
                <span className="text-foreground font-black">
                  {progress.played || 0} دقيقة {profile.playMinutes > 0 ? `(من أصل ${profile.playMinutes}د)` : ""}
                </span>
              </div>

              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-muted-foreground flex items-center gap-1.5">
                  <Headphones className="w-4 h-4 text-emerald-500" /> وقت مدارسة القرآن:
                </span>
                <span className="text-emerald-500 font-black">
                  {progress.minutes || 0} دقيقة {profile.goalMinutes > 0 ? `(الهدف: ${profile.goalMinutes}د)` : ""}
                </span>
              </div>

              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-muted-foreground flex items-center gap-1.5">
                  <Star className="w-4 h-4 text-amber-500 fill-amber-500" /> رصيدك من النجوم:
                </span>
                <span className="text-amber-500 font-black">
                  {formatCoins(getCoins())} نجمة
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-2 pt-2">
              <button
                onClick={() => {
                  setShowTimeModal(false);
                  navigate("/audio");
                }}
                className="w-full p-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm flex items-center justify-center gap-2 active:scale-95 transition-all shadow-md"
              >
                <Headphones className="w-4 h-4" />
                <span>الذهاب للتلاوات وحفظ القرآن</span>
              </button>
              <button
                onClick={() => setShowTimeModal(false)}
                className="w-full p-2.5 rounded-xl bg-secondary text-secondary-foreground font-bold text-xs active:scale-95 transition-all"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}

      {/* شاشة الاحتفال بالميلستون */}
      {showMilestone && (
        <div className="fixed inset-0 z-[240] flex items-center justify-center bg-black/80 backdrop-blur-md p-4 overflow-y-auto" onClick={() => setShowMilestone(false)}>
          <div className="w-full max-w-sm bg-gradient-to-br from-amber-900/90 via-yellow-900/90 to-orange-900/90 rounded-3xl shadow-2xl border-2 border-amber-400/50 p-8 text-center space-y-6 animate-fade-up" onClick={e => e.stopPropagation()}>
            {/* جزيئات احتفالية */}
            <div className="absolute inset-0 overflow-hidden rounded-3xl pointer-events-none">
              <div className="absolute top-4 left-6 text-2xl animate-bounce" style={{ animationDelay: "0s" }}></div>
              <div className="absolute top-8 right-8 text-xl animate-bounce" style={{ animationDelay: "0.2s" }}></div>
              <div className="absolute top-16 left-12 text-lg animate-bounce" style={{ animationDelay: "0.4s" }}></div>
              <div className="absolute bottom-12 right-10 text-2xl animate-bounce" style={{ animationDelay: "0.1s" }}></div>
              <div className="absolute bottom-8 left-8 text-xl animate-bounce" style={{ animationDelay: "0.3s" }}></div>
              <div className="absolute top-1/2 left-4 text-lg animate-bounce" style={{ animationDelay: "0.5s" }}></div>
              <div className="absolute top-1/3 right-6 text-lg animate-bounce" style={{ animationDelay: "0.15s" }}></div>
            </div>

            <div className="relative space-y-4">
              <div className="mx-auto w-20 h-20 rounded-full bg-amber-400/20 border border-amber-300/50 flex items-center justify-center text-amber-300 animate-bounce"><Award className="w-12 h-12" /></div>
              <h2 className="text-3xl font-extrabold text-amber-300 drop-shadow-md">{milestoneData.title}</h2>
              <p className="text-amber-100 text-lg leading-relaxed">{milestoneData.message}</p>

              <div className="bg-black/30 rounded-2xl p-4 space-y-2">
                <div className="flex justify-between text-sm">
                  <span className="text-amber-200/70">أيام متتالية</span>
                  <span className="font-bold text-amber-300 text-lg">{milestoneData.days} يوم</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-amber-200/70">السورة</span>
                  <span className="font-bold text-amber-300">سورة {SURAHS.find(s => s.number === profile.currentSurah)?.name || "النبأ"}</span>
                </div>
              </div>

              <div className="flex flex-col gap-2 pt-2">
                <button onClick={async () => {
                  try {
                    const { downloadLegendaryCertificate } = await import("../utils/certificateGenerator");

                    let totalAyahs = 0;
                    let surahsCompleted = 0;
                    const pAny = profile as any;
                    if (pAny?.stats?.history) {
                      const uniqueAyahs = new Set<string>();
                      const surahCounts: Record<number, number> = {};
                      Object.values(pAny.stats.history).forEach((day: any) => {
                        day?.ayahs?.forEach((a: string) => {
                          uniqueAyahs.add(a);
                          const surahNum = parseInt(a.split(':')[0]);
                          surahCounts[surahNum] = (surahCounts[surahNum] || 0) + 1;
                        });
                      });
                      totalAyahs = uniqueAyahs.size;
                      surahsCompleted = Object.values(surahCounts).filter(count => count >= 3).length;
                    }

                    await downloadLegendaryCertificate({
                      studentName: profile.name,
                      avatarName: profile.avatar,
                      totalAyahs,
                      surahsCompleted,
                      coins: getCoins(),
                      streakDays: streakDays || 1,
                      frameName: profile.frame,
                    });
                    toast({ title: " تم تحميل الشهادة الأسطورية!" });
                  } catch (e) {
                    toast({ title: "حدث خطأ أثناء تحميل الشهادة", variant: "destructive" });
                  }
                }} className="w-full p-3 rounded-xl bg-gradient-to-l from-amber-400 to-amber-500 hover:from-amber-500 hover:to-amber-600 text-black font-bold flex items-center justify-center gap-2 active:scale-95 transition-all shadow-lg">
                  <Camera className="w-5 h-5" /> تحميل الشهادة الأسطورية
                </button>
                <button
                  onClick={async () => {
                    const curName = SURAHS.find(s => s.number === profile.currentSurah)?.name || "النبأ";
                    const text = [
                      `إنجاز قرآني: ${milestoneData.title}`,
                      `${milestoneData.message}`,
                      `الاسم: ${profile.name || "بطل القرآن"}`,
                      `أيام متتالية: ${milestoneData.days} يوم`,
                      `السورة: سورة ${curName}`,
                      `النجوم: ${formatCoins(getCoins())}`,
                      "— تطبيق المصحف المرتل برواية ورش، القارئ الشيخ حاج أيوب أمين",
                    ].join("\n");
                    try {
                      await navigator.clipboard.writeText(text);
                      toast({ title: "تم نسخ ملخص الإنجاز", description: "يمكنك لصقه في أي تطبيق للمشاركة" });
                    } catch {
                      toast({ title: "تعذر النسخ", variant: "destructive" });
                    }
                  }}
                  className="w-full p-2.5 rounded-xl bg-white/10 text-amber-100 font-bold active:scale-95 transition-all hover:bg-white/20 flex items-center justify-center gap-2"
                >
                  <Copy className="w-4 h-4" /> نسخ ملخص الإنجاز
                </button>
                <button onClick={() => setShowMilestone(false)} className="w-full p-2.5 rounded-xl bg-white/10 text-amber-200 font-bold active:scale-95 transition-all hover:bg-white/20">
                  متابعة اللعب
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* نافذة عداد وقفل القرآن المتبقي للألعاب */}
      <QuranLockGateModal
        isOpen={showLockGateModal}
        onClose={() => setShowLockGateModal(false)}
        targetName="تحديات"
      />

      {/* لوحة صوت الألعاب */}
      {showSoundPanel && (
        <Suspense fallback={null}>
          <GameSoundPanel open={showSoundPanel} onClose={() => setShowSoundPanel(false)} />
        </Suspense>
      )}

      {/* دليل الألعاب الشامل */}
      {showGamesGuide && (
        <Suspense fallback={null}>
          <GamesGuideModal open={showGamesGuide} onClose={() => setShowGamesGuide(false)} />
        </Suspense>
      )}

      {/* عجلة البركة اليومية */}
      {showWheelModal && (
        <Suspense fallback={null}>
          <DailyRewardWheelModal
            isOpen={showWheelModal}
            onClose={() => setShowWheelModal(false)}
            onNavigateToAudio={() => navigate("/audio")}
          />
        </Suspense>
      )}

      {/* كود HTML خارجي أسفل قسم الألعاب (يُدار من admin.html) */}
      <ExternalHtmlBlock />
    </div>
  );
}

