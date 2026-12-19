import { useState, useEffect, useRef } from "react";
import { X, Star, Sparkles, Award, RotateCw } from "lucide-react";
import {
  WHEEL_SEGMENTS,
  WHEEL_OPEN_FOR_TESTING,
  WheelSegment,
  canSpinWheelNow,
  claimWheelPrize,
  getDailyWheelItems,
  markWheelSeenToday,
  pickWeightedWheelSegment,
} from "../data/dailyWheel";
import { getCoins, getProfile, formatCoins, type ShopItem } from "../data/kidsProfile";
import Avatar, { AvatarFrame, getAvatarSrc } from "./Avatar";
import { cn } from "../lib/utils";
import { playWheelSpinSfx, playVictoryFanfareSfx } from "../utils/gameSfx";

/** لون معاينة حلقة الإطار حسب نوعه — يعطي شكل الإطار داخل العجلة. */
const FRAME_RING_COLORS: Array<[string, string]> = [
  ["rose", "#FB7185"],
  ["silver", "#C9D3DE"],
  ["bronze", "#CD7F32"],
  ["gold", "#F4C63B"],
  ["emerald", "#34D399"],
  ["ruby", "#F43F5E"],
  ["sapphire", "#60A5FA"],
  ["amethyst", "#A78BFA"],
  ["galaxy", "#8B5CF6"],
  ["diamond", "#7DD3FC"],
  ["crescent", "#FACC15"],
  ["crown", "#F59E0B"],
  ["supernova", "#FB7185"],
  ["sultan", "#EAB308"],
  ["mihrab", "#10B981"],
  ["aurora", "#22D3EE"],
  ["mushaf", "#8B5CF6"],
  ["fajr", "#FDBA74"],
  ["kaaba", "#D4AF37"],
  ["aqua", "#2DD4BF"],
  ["phoenix", "#F97316"],
  ["wings", "#F5D0A9"],
  ["andalus", "#2DD4BF"],
  ["starter", "#FDE047"],
];

const frameRingColor = (value?: string): string => {
  if (!value) return "#F4C63B";
  const v = value.toLowerCase();
  const hit = FRAME_RING_COLORS.find(([key]) => v.includes(key));
  return hit ? hit[1] : "#F4C63B";
};

interface DailyRewardWheelModalProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigateToAudio?: () => void;
}

export default function DailyRewardWheelModal({ isOpen, onClose }: DailyRewardWheelModalProps) {
  const [isSpinning, setIsSpinning] = useState(false);
  const [rotation, setRotation] = useState(0);
  const [wonPrize, setWonPrize] = useState<WheelSegment | null>(null);
  const [wonRewardItem, setWonRewardItem] = useState<ShopItem | undefined>(undefined);
  const [wonBonusStars, setWonBonusStars] = useState<number>(0);
  const [showCelebration, setShowCelebration] = useState(false);
  const [, setSyncTick] = useState(0);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const wheelSoundRef = useRef<{ stop: () => void } | null>(null);

  useEffect(() => {
    const bump = () => setSyncTick((t) => t + 1);
    const events = [
      "mushaf:day_changed",
      "mushaf:wheel_spun",
      "mushaf:reading_progress",
      "mushaf:coins",
      "mushaf:activeprofile",
      "focus",
    ];
    events.forEach((ev) => window.addEventListener(ev, bump));
    return () => {
      events.forEach((ev) => window.removeEventListener(ev, bump));
    };
  }, []);

  const profile = getProfile();
  const coins = getCoins();
  // جوائز اليوم — صور الأفاتار/الإطار الحقيقية التي ستُمنح عند الوقوف عليها، وتتبدل تلقائياً كل يوم.
  const dailyItems = getDailyWheelItems();
  // صورة معاينة آمنة للإطار: صورة الطفل إن كانت صورة فعلية، وإلا شخصية افتراضية حسب النوع.
  const framePreviewAvatar = /^(data:|blob:|https?:|\/uploads\/|img-)/.test(profile.avatar || "")
    ? getAvatarSrc(profile.avatar)
    : `/avatars/img-${profile.gender === "girl" ? "girl" : "boy"}-1.jpg`;
  const spinStatus = WHEEL_OPEN_FOR_TESTING
    ? { canSpin: true, reason: "ready" as const }
    : canSpinWheelNow();

  useEffect(() => {
    if (isOpen) markWheelSeenToday();
    if (!isOpen && wheelSoundRef.current) {
      wheelSoundRef.current.stop();
      wheelSoundRef.current = null;
    }
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      try {
        if (!audioCtxRef.current) {
          audioCtxRef.current = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
        }
      } catch {
        /* ignore */
      }
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const segmentAngle = 360 / WHEEL_SEGMENTS.length; // 45 deg per segment

  const spinWheel = () => {
    if (isSpinning || !spinStatus.canSpin) return;

    if (audioCtxRef.current && audioCtxRef.current.state === "suspended") {
      audioCtxRef.current.resume();
    }

    setIsSpinning(true);
    setShowCelebration(false);
    setWonRewardItem(undefined);
    setWonBonusStars(0);

    const { index: prizeIndex, segment: selectedPrize } = pickWeightedWheelSegment();

    const fullRotations = 5 + Math.floor(Math.random() * 3); // 5 إلى 7 دورات كاملة
    const targetOffset = 270 - (prizeIndex * segmentAngle + segmentAngle / 2);
    const totalTargetRotation = rotation + (fullRotations * 360) + targetOffset - (rotation % 360);

    const spinDuration = 5600;
    const startTime = performance.now();
    const startRotation = rotation;

    wheelSoundRef.current?.stop();
    wheelSoundRef.current = playWheelSpinSfx();

    const animateSpin = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / spinDuration);

      const ease = 1 - Math.pow(1 - progress, 3.8);
      const currentRotation = startRotation + (totalTargetRotation - startRotation) * ease;

      setRotation(currentRotation);

      if (progress < 1) {
        requestAnimationFrame(animateSpin);
      } else {
        setIsSpinning(false);
        setWonPrize(selectedPrize);
        const claimed = claimWheelPrize(selectedPrize);
        setWonRewardItem(claimed.rewardItem);
        setWonBonusStars(claimed.bonusStars);
        setSyncTick((t) => t + 1);
        setShowCelebration(true);
        playVictoryFanfareSfx();
      }
    };

    requestAnimationFrame(animateSpin);
  };

  return (
    <div 
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-lg p-3 sm:p-4 animate-in fade-in overflow-y-auto"
      onClick={onClose}
      dir="rtl"
    >
      <div 
        className="relative my-auto bg-gradient-to-b from-[#06302b] via-[#042421] to-[#021714] text-white border-2 border-emerald-300/45 rounded-[2.5rem] p-4 sm:p-7 max-w-2xl w-full text-center space-y-5 shadow-[0_0_90px_-18px_rgba(16,185,129,0.55)] overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        {/* وهج وأشعة خلفية سينمائية للعجلة */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[520px] h-[520px] rounded-full opacity-30 blur-2xl animate-[spin_28s_linear_infinite]"
          style={{
            background:
              "conic-gradient(from 0deg, rgba(52,211,153,0.4), transparent 22%, rgba(253,224,71,0.3) 45%, transparent 65%, rgba(45,212,191,0.42) 85%, transparent)",
          }}
        />
        {/* زر الإغلاق */}
        <button
          onClick={onClose}
          aria-label="إغلاق عجلة البركة"
          className="absolute top-4 left-4 p-2 rounded-full bg-white/10 text-stone-300 hover:bg-white/20 hover:text-white active:scale-95 transition-all z-20 border border-white/10"
        >
          <X className="w-5 h-5" />
        </button>

        {/* رأس النافذة */}
        <div className="relative z-10 space-y-2 pt-1">
          <div className="inline-flex items-center gap-2 px-4 py-1 rounded-full bg-emerald-400/15 border border-emerald-300/40 text-emerald-200 text-xs font-black shadow-sm">
            <Sparkles className="w-4 h-4 fill-current animate-pulse" />
            <span>عجلة البركة اليومية للأبطال</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-black text-transparent bg-clip-text bg-gradient-to-l from-emerald-200 via-amber-200 to-yellow-300 drop-shadow-sm">
            عجلة البركة
          </h2>
          <p className="text-xs text-emerald-50/75 max-w-md mx-auto">
            دوّر العجلة اليومية؛ كل جائزة تربحها تُضاف فوراً إلى حسابك
          </p>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-white/10 border border-emerald-300/30 px-3.5 py-1 text-xs font-black text-amber-200">
            <Star className="w-3.5 h-3.5 fill-amber-300 text-amber-300" />
            <span>رصيد حسابك: {formatCoins(coins)} نجمة</span>
          </div>
        </div>

        {showCelebration && wonPrize ? (
          /* بطاقة الاحتفال بالجائزة المحصودة */
          <div className="relative z-10 rounded-[2rem] bg-gradient-to-br from-emerald-500/25 via-teal-500/10 to-amber-400/20 border-2 border-emerald-300/60 p-6 space-y-4 animate-fade-up shadow-xl overflow-hidden">
            <span className="absolute -top-10 -right-10 w-32 h-32 rounded-full bg-yellow-400/25 blur-xl pointer-events-none" />
            <div className="w-28 h-28 mx-auto relative flex items-center justify-center">
              {wonRewardItem?.type === "frame" ? (
                <AvatarFrame frame={wonRewardItem.value} className="w-full h-full drop-shadow-xl">
                  <Avatar name={profile.avatar} className="w-full h-full" />
                </AvatarFrame>
              ) : wonRewardItem?.type === "avatar" ? (
                <Avatar name={wonRewardItem.value} frame={profile.frame} className="w-full h-full drop-shadow-xl" />
              ) : (
                <Avatar name={profile.avatar} frame={profile.frame} className="w-full h-full drop-shadow-xl" />
              )}
            </div>

            <div className="space-y-2">
              <span className="inline-block font-black text-xs px-4 py-1 rounded-full shadow-md bg-amber-500 text-stone-950">
                مبارك يا بطل!
              </span>
              <h3 className="text-2xl font-black text-white">
                {wonRewardItem
                  ? `ربحت: ${wonRewardItem.label}`
                  : `حصلت على: ${formatCoins(wonBonusStars || wonPrize.stars)} نجمة`}
              </h3>
              {wonRewardItem && (
                <p className="text-sm font-extrabold text-emerald-300 flex items-center justify-center gap-1.5">
                  <Award className="w-4 h-4 text-amber-300" />
                  <span>
                    تم فتح {wonRewardItem.type === "frame" ? "الإطار" : "الشخصية"} وإضافته إلى حسابك في المتجر بنجاح!
                  </span>
                </p>
              )}
              <p className="text-xs text-stone-200">
                {wonRewardItem
                  ? "يمكنك تجهيز هديتك الجديدة فوراً من صفحة المتجر!"
                  : `تمت إضافة ${formatCoins(wonBonusStars || wonPrize.stars)} نجمة إلى حسابك (رصيدك الآن: ${formatCoins(coins)} نجمة).`}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                onClick={() => setShowCelebration(false)}
                className="flex-1 py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-stone-950 font-black text-sm shadow-lg active:scale-95 transition-all cursor-pointer flex items-center justify-center gap-1.5"
              >
                <RotateCw className="w-4 h-4" />
                <span>تدوير مرة أخرى</span>
              </button>
              <button
                onClick={() => {
                  setShowCelebration(false);
                  onClose();
                }}
                className="flex-1 py-3 rounded-2xl bg-gradient-to-r from-amber-500 to-amber-600 hover:brightness-110 text-stone-950 font-black text-sm shadow-lg active:scale-95 transition-all cursor-pointer"
              >
                الحمد لله، إغلاق
              </button>
            </div>
          </div>
        ) : (
          /* العجلة الملكية الكبيرة التفاعلية */
          <div className="relative z-10 flex flex-col items-center justify-center py-1 space-y-5">
            {/* مؤشر التاج الذهبي العلوي */}
            <div className="relative z-30 -mb-6 flex flex-col items-center">
              <div className="w-10 h-10 rounded-2xl rotate-45 bg-gradient-to-br from-emerald-200 to-emerald-500 border-2 border-white shadow-[0_0_22px_rgba(52,211,153,0.9)] flex items-center justify-center">
                <Star className="w-4 h-4 -rotate-45 fill-emerald-950 text-emerald-950" />
              </div>
              <div className="w-0 h-0 -mt-1 border-l-[15px] border-l-transparent border-r-[15px] border-r-transparent border-t-[26px] border-t-emerald-300 drop-shadow-[0_4px_10px_rgba(0,0,0,0.8)]" />
            </div>

            {/* غلاف العجلة الضخم مع هالة دوارة وإضاءات مهرجان */}
            <div className="relative flex items-center justify-center">
              <div
                aria-hidden="true"
                className={cn(
                  "pointer-events-none absolute -inset-4 rounded-full blur-2xl transition-opacity duration-500",
                  isSpinning
                    ? "bg-gradient-to-tr from-amber-500/60 via-emerald-500/45 to-yellow-400/60 opacity-100 animate-pulse"
                    : "bg-gradient-to-tr from-amber-500/35 via-emerald-500/20 to-yellow-500/35 opacity-80"
                )}
              />

              {/* العجلة الكبيرة */}
              <div className="relative w-[300px] h-[300px] sm:w-[400px] sm:h-[400px] rounded-full p-2.5 sm:p-3 bg-gradient-to-b from-emerald-200 via-emerald-400 to-teal-700 shadow-[0_20px_70px_-12px_rgba(16,185,129,0.65),inset_0_2px_10px_rgba(255,255,255,0.65)] flex items-center justify-center">
                {/* 24 مصباحاً مضيئاً على الإطار الخارجي */}
                {Array.from({ length: 24 }).map((_, i) => {
                  const deg = (i * 360) / 24;
                  const rad = (deg * Math.PI) / 180;
                  const rPct = 47.6;
                  const x = 50 + rPct * Math.cos(rad);
                  const y = 50 + rPct * Math.sin(rad);
                  const isEven = i % 2 === 0;
                  return (
                    <span
                      key={i}
                      style={{ left: `${x}%`, top: `${y}%` }}
                      className={cn(
                        "pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full border border-amber-950/60 shadow-sm",
                        isEven
                          ? "bg-yellow-200 shadow-[0_0_8px_#fef08a] animate-pulse"
                          : "bg-emerald-300 shadow-[0_0_8px_#6ee7b7]",
                        isSpinning && (isEven ? "animate-ping" : "animate-pulse")
                      )}
                    />
                  );
                })}

                <div className="relative w-full h-full rounded-full overflow-hidden bg-emerald-950 ring-4 ring-emerald-950/90 shadow-inner flex items-center justify-center">
                  <svg
                    viewBox="0 0 360 360"
                    className="w-full h-full"
                    style={{
                      transform: `rotate(${rotation}deg)`,
                      transformOrigin: "center center",
                    }}
                  >
                    <defs>
                      <radialGradient id="wheelSheen" cx="50%" cy="40%" r="60%">
                        <stop offset="0%" stopColor="rgba(255,255,255,0.22)" />
                        <stop offset="70%" stopColor="rgba(255,255,255,0)" />
                        <stop offset="100%" stopColor="rgba(0,0,0,0.32)" />
                      </radialGradient>
                    </defs>

                    {WHEEL_SEGMENTS.map((seg, i) => {
                      const angle = 360 / WHEEL_SEGMENTS.length;
                      const startA = i * angle * (Math.PI / 180);
                      const endA = (i + 1) * angle * (Math.PI / 180);
                      const midA = (startA + endA) / 2;

                      const x1 = 180 + 174 * Math.cos(startA);
                      const y1 = 180 + 174 * Math.sin(startA);
                      const x2 = 180 + 174 * Math.cos(endA);
                      const y2 = 180 + 174 * Math.sin(endA);

                      const pathData = `M 180 180 L ${x1} ${y1} A 174 174 0 0 1 ${x2} ${y2} Z`;

                      const dailyItem = dailyItems[seg.id];
                      const avatarSrc = dailyItem
                        ? dailyItem.type === "avatar"
                          ? getAvatarSrc(dailyItem.value)
                          : dailyItem.type === "frame"
                            ? framePreviewAvatar
                            : null
                        : null;

                      const medR = 24;
                      const medDist = 126;
                      const mx = 180 + medDist * Math.cos(midA);
                      const my = 180 + medDist * Math.sin(midA);
                      const clipId = `wheelPrize-${seg.id}`;
                      const ringColor = seg.type === "frame" ? frameRingColor(dailyItem?.value) : "#fef3c7";

                      return (
                        <g key={seg.id}>
                          <path d={pathData} fill={seg.color} stroke="#fef3c7" strokeWidth="2.2" />

                          {avatarSrc ? (
                            <g>
                              <defs>
                                <clipPath id={clipId}>
                                  <circle cx={mx} cy={my} r={medR} />
                                </clipPath>
                              </defs>
                              <circle cx={mx} cy={my} r={medR + 3.5} fill="rgba(0,0,0,0.3)" />
                              <image
                                href={avatarSrc}
                                x={mx - medR}
                                y={my - medR}
                                width={medR * 2}
                                height={medR * 2}
                                preserveAspectRatio="xMidYMid slice"
                                clipPath={`url(#${clipId})`}
                              />
                              <circle
                                cx={mx}
                                cy={my}
                                r={medR}
                                fill="none"
                                stroke={ringColor}
                                strokeWidth={seg.type === "frame" ? 4.5 : 2.5}
                              />
                              {seg.type === "frame" && (
                                <circle cx={mx} cy={my} r={medR + 3.5} fill="none" stroke="#fde047" strokeWidth="1.4" opacity="0.9" />
                              )}
                            </g>
                          ) : (
                            <g>
                              <circle cx={mx} cy={my} r={medR} fill="rgba(0,0,0,0.25)" stroke="#fde047" strokeWidth="3" />
                              <text
                                x={mx}
                                y={my - 2}
                                textAnchor="middle"
                                dominantBaseline="middle"
                                fill="#FFFFFF"
                                fontSize={seg.type === "jackpot" ? 11.5 : 14}
                                fontWeight="900"
                                fontFamily="Cairo, Tahoma, sans-serif"
                              >
                                {seg.stars}
                              </text>
                              <text
                                x={mx}
                                y={my + 13}
                                textAnchor="middle"
                                fill="#FEF08A"
                                fontSize="9"
                                fontWeight="900"
                                fontFamily="Cairo, Tahoma, sans-serif"
                              >
                               
                              </text>
                            </g>
                          )}
                        </g>
                      );
                    })}

                    {/* لمعة زجاجية فوق العجلة */}
                    <circle cx="180" cy="180" r="174" fill="url(#wheelSheen)" pointerEvents="none" />

                    {/* مسامير ذهبية دقيقة على الفواصل */}
                    {WHEEL_SEGMENTS.map((_, i) => {
                      const a = (i * 2 * Math.PI) / WHEEL_SEGMENTS.length;
                      const cx = 180 + 166 * Math.cos(a);
                      const cy = 180 + 166 * Math.sin(a);
                      return <circle key={`peg-${i}`} cx={cx} cy={cy} r="4.5" fill="#fef08a" stroke="#78350f" strokeWidth="1.2" />;
                    })}
                  </svg>

                  {/* المركز الذهبي الضخم للعجلة */}
                  <button
                    type="button"
                    disabled={isSpinning}
                    onClick={spinWheel}
                    className={cn(
                      "absolute z-30 w-24 h-24 sm:w-28 sm:h-28 rounded-full bg-gradient-to-b from-emerald-100 via-emerald-400 to-teal-700 border-4 border-white shadow-[0_0_30px_rgba(16,185,129,0.85),inset_0_3px_8px_rgba(255,255,255,0.85)] flex flex-col items-center justify-center text-emerald-950 font-black text-xs sm:text-sm transition-transform hover:scale-105 active:scale-95 cursor-pointer",
                      isSpinning && "opacity-90 scale-95"
                    )}
                  >
                    <RotateCw className={cn("w-6 h-6 sm:w-7 sm:h-7 mb-0.5", isSpinning && "animate-spin")} />
                    <span>{isSpinning ? "تدور..." : "دَوِّرْ!"}</span>
                  </button>
                </div>
              </div>
            </div>

            {/* زر تدوير سفلي كبير متوهج */}
            <button
              type="button"
              disabled={isSpinning}
              onClick={spinWheel}
              className={cn(
                "w-full py-3.5 sm:py-4 px-6 rounded-2xl font-black text-sm sm:text-base text-white shadow-xl flex items-center justify-center gap-2 transition-all active:scale-95 cursor-pointer border",
                isSpinning
                  ? "bg-emerald-900 border-emerald-800 text-emerald-200/70"
                  : "bg-gradient-to-l from-emerald-500 via-teal-500 to-emerald-600 border-emerald-200/60 hover:brightness-110 shadow-[0_10px_30px_-5px_rgba(16,185,129,0.55)]"
              )}
            >
              <Sparkles className="w-5 h-5 fill-white text-white" />
              <span>{isSpinning ? "العجلة الملكية تدور الآن... ترقّب جائزتك!" : "أطلق دوران عجلة البركة الآن"}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
