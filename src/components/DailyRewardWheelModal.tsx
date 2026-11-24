import { useState, useEffect, useRef } from "react";
import { X, Star, Lock, Sparkles, Award, Gift, ArrowRight, RotateCw, CheckCircle2, Headphones } from "lucide-react";
import { 
  WHEEL_SEGMENTS, 
  WheelSegment, 
  hasSpunWheelToday, 
  getTodayWheelPrize, 
  claimWheelPrize 
} from "../data/dailyWheel";
import { getProfile, isGamesLocked, getRemainingStudyMinutes, formatCoins } from "../data/kidsProfile";
import Avatar from "./Avatar";
import { cn } from "../lib/utils";

interface DailyRewardWheelModalProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigateToAudio?: () => void;
}

// تشغيل نغمة النقر عند دوران العجلة عبر أوتاد التوقف
function playWheelTick(audioCtx: AudioContext | null) {
  if (!audioCtx) return;
  try {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(800, audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(300, audioCtx.currentTime + 0.04);
    gain.gain.setValueAtTime(0.12, audioCtx.currentTime);
    gain.gain.linearRampToValueAtTime(0.001, audioCtx.currentTime + 0.04);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.045);
  } catch {
    /* ignore audio error */
  }
}

// نغمة الفوز والبهجة عند استقرار العجلة على الجائزة
function playWinFanfare(audioCtx: AudioContext | null) {
  if (!audioCtx) return;
  try {
    const notes = [523.25, 659.25, 783.99, 1046.50, 1318.51];
    notes.forEach((freq, idx) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, audioCtx.currentTime + idx * 0.1);
      gain.gain.setValueAtTime(0, audioCtx.currentTime + idx * 0.1);
      gain.gain.linearRampToValueAtTime(0.3, audioCtx.currentTime + idx * 0.1 + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + idx * 0.1 + 0.5);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(audioCtx.currentTime + idx * 0.1);
      osc.stop(audioCtx.currentTime + idx * 0.1 + 0.55);
    });
  } catch {
    /* ignore audio error */
  }
}

export default function DailyRewardWheelModal({ isOpen, onClose, onNavigateToAudio }: DailyRewardWheelModalProps) {
  const profile = getProfile();
  const [isSpinning, setIsSpinning] = useState(false);
  const [rotation, setRotation] = useState(0);
  const [wonPrize, setWonPrize] = useState<WheelSegment | null>(null);
  const [showCelebration, setShowCelebration] = useState(false);
  const [dayTick, setDayTick] = useState(0);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const lastTickAngleRef = useRef(0);

  useEffect(() => {
    const bump = () => setDayTick((t) => t + 1);
    window.addEventListener("mushaf:day_changed", bump);
    window.addEventListener("mushaf:wheel_spun", bump);
    window.addEventListener("mushaf:reading_progress", bump);
    window.addEventListener("focus", bump);
    return () => {
      window.removeEventListener("mushaf:day_changed", bump);
      window.removeEventListener("mushaf:wheel_spun", bump);
      window.removeEventListener("mushaf:reading_progress", bump);
      window.removeEventListener("focus", bump);
    };
  }, []);

  const locked = isGamesLocked();
  const remainingMins = getRemainingStudyMinutes();
  const alreadySpun = hasSpunWheelToday();
  const previousPrize = getTodayWheelPrize();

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
    if (isSpinning || alreadySpun || locked) return;

    if (audioCtxRef.current && audioCtxRef.current.state === "suspended") {
      audioCtxRef.current.resume();
    }

    setIsSpinning(true);
    setShowCelebration(false);

    // اختيار الجائزة عشوائياً (مع وزن لطيف نحو الجوائز الرائعة)
    const prizeIndex = Math.floor(Math.random() * WHEEL_SEGMENTS.length);
    const selectedPrize = WHEEL_SEGMENTS[prizeIndex];

    // حساب زاوية الاستقرار:
    // رأس المؤشر في أعلى العجلة (الساعة 12 = -90 درجة أو 270 درجة).
    // نريد أن تستقر الشريحة المختارة تحت المؤشر بدقة.
    const fullRotations = 5 + Math.floor(Math.random() * 3); // 5 إلى 7 دورات كاملة
    // الشريحة i تبدأ من i * 45 إلى (i + 1) * 45، منتصفها (i + 0.5) * 45.
    // لكي يأتي منتصف الشريحة إلى 270 درجة (الأعلى):
    const targetOffset = 270 - (prizeIndex * segmentAngle + segmentAngle / 2);
    const totalTargetRotation = rotation + (fullRotations * 360) + targetOffset - (rotation % 360);

    const spinDuration = 4800; // 4.8 ثوانٍ
    const startTime = performance.now();
    const startRotation = rotation;

    lastTickAngleRef.current = startRotation;

    const animateSpin = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / spinDuration);

      // خوارزمية تباطؤ فيزيائي ناعم (cubic-bezier ease-out)
      const ease = 1 - Math.pow(1 - progress, 3.8);
      const currentRotation = startRotation + (totalTargetRotation - startRotation) * ease;

      setRotation(currentRotation);

      // إصدار صوت نقرة كلما مر وتر العجلة تحت المؤشر
      if (Math.abs(currentRotation - lastTickAngleRef.current) >= segmentAngle / 1.5) {
        playWheelTick(audioCtxRef.current);
        lastTickAngleRef.current = currentRotation;
      }

      if (progress < 1) {
        requestAnimationFrame(animateSpin);
      } else {
        // انتهى الدوران
        setIsSpinning(false);
        setWonPrize(selectedPrize);
        setShowCelebration(true);
        claimWheelPrize(selectedPrize);
        playWinFanfare(audioCtxRef.current);
      }
    };

    requestAnimationFrame(animateSpin);
  };

  return (
    <div 
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4 animate-in fade-in"
      onClick={onClose}
      dir="rtl"
    >
      <div 
        className="relative bg-card border-2 border-amber-400/50 rounded-3xl p-5 sm:p-7 max-w-lg w-full text-center space-y-5 shadow-2xl overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        {/* زر الإغلاق */}
        <button
          onClick={onClose}
          className="absolute top-4 left-4 p-2 rounded-full bg-secondary text-muted-foreground hover:text-foreground active:scale-95 transition-all z-20"
        >
          <X className="w-5 h-5" />
        </button>

        {/* رأس النافذة */}
        <div className="space-y-1 pt-1">
          <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-amber-500/15 border border-amber-400/30 text-amber-600 dark:text-amber-400 text-xs font-black">
            <Sparkles className="w-4 h-4 fill-current animate-pulse" />
            عجلة البركة والهمة القرآنية
          </div>
          <h2 className="text-2xl sm:text-3xl font-black text-foreground">
            عجلة البركة اليومية للأبطال
          </h2>
          <p className="text-xs text-muted-foreground max-w-sm mx-auto">
            دوّر العجلة كل يوم بعد إتمام ورد التلاوة لتحصد نجوماً وألقاباً ملكية فخرية تزين ملفك الشخصي!
          </p>
        </div>

        {/* حالة القفل بسبب عدم إكمال ورد التلاوة */}
        {locked ? (
          <div className="p-5 rounded-3xl bg-amber-500/10 border-2 border-dashed border-amber-400/40 space-y-4 animate-fade-in">
            <div className="w-16 h-16 mx-auto rounded-full bg-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <Lock className="w-8 h-8 animate-pulse" />
            </div>
            <div className="space-y-1.5">
              <h3 className="font-black text-base sm:text-lg text-foreground">
                العجلة مقفلة بورد القرآن اليومي
              </h3>
              <p className="text-xs text-muted-foreground leading-relaxed">
                بقي لك <span className="font-extrabold text-amber-600 dark:text-amber-400 text-sm">{remainingMins}</span> دقيقة تلاوة واستماع لكتاب الله لفتح وتدوير عجلة البركة اليومية!
              </p>
            </div>
            <div className="flex flex-col sm:flex-row items-center gap-2 pt-1">
              <button
                onClick={() => {
                  onClose();
                  onNavigateToAudio?.();
                }}
                className="w-full py-3 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs sm:text-sm shadow-md flex items-center justify-center gap-2 active:scale-95 transition-all cursor-pointer"
              >
                <Headphones className="w-4 h-4" />
                <span>استمع واقرأ الآن ({remainingMins} دقيقة)</span>
              </button>
            </div>
          </div>
        ) : alreadySpun && !showCelebration ? (
          /* حالة تم تدوير العجلة اليوم مسبقاً */
          <div className="p-5 rounded-3xl bg-card border border-border space-y-4 animate-fade-in shadow-inner">
            <div className="w-16 h-16 mx-auto rounded-full bg-emerald-500/15 text-emerald-500 flex items-center justify-center">
              <CheckCircle2 className="w-9 h-9" />
            </div>
            <div className="space-y-1.5">
              <h3 className="font-black text-base sm:text-lg text-foreground">
                تم استلام بركة اليوم بنجاح!
              </h3>
              {previousPrize && (
                <div className="inline-flex items-center gap-1.5 px-4 py-2 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-300 font-extrabold text-sm border border-amber-400/30">
                  <Star className="w-4 h-4 fill-amber-400" />
                  <span>جائزتك اليوم: {previousPrize.label}</span>
                </div>
              )}
              <p className="text-xs text-muted-foreground pt-1">
                بارك الله في همتك! موعدك القادم غداً إن شاء الله مع جوائز جديدة بعد إتمام ورد التلاوة.
              </p>
            </div>
          </div>
        ) : showCelebration && wonPrize ? (
          /* بطاقة الاحتفال بالجائزة المحصودة */
          <div className="p-5 rounded-3xl bg-gradient-to-br from-amber-500/20 via-yellow-500/15 to-emerald-500/20 border-2 border-amber-400 p-6 space-y-4 animate-fade-up shadow-xl relative overflow-hidden">
            <span className="absolute -top-10 -right-10 w-32 h-32 rounded-full bg-yellow-400/20 blur-xl pointer-events-none" />
            <div className="w-24 h-24 mx-auto relative flex items-center justify-center">
              <Avatar name={profile.avatar} frame={profile.frame} className="w-full h-full drop-shadow-xl" />
            </div>

            <div className="space-y-2">
              <span className="inline-block bg-amber-500 text-white font-black text-xs px-3.5 py-1 rounded-full shadow-md animate-bounce">
                مبارك يا بطل!
              </span>
              <h3 className="text-2xl font-black text-foreground">
                حصلت على: {wonPrize.label}
              </h3>
              {wonPrize.title && (
                <p className="text-sm font-extrabold text-emerald-600 dark:text-emerald-400 flex items-center justify-center gap-1">
                  <Award className="w-4 h-4 text-amber-500" />
                  <span>تم منحك لقب: «{wonPrize.title}» لملفك الشخصي اليوم!</span>
                </p>
              )}
              <p className="text-xs text-muted-foreground">
                تمت إضافة {formatCoins(wonPrize.stars)} نجمة إلى رصيدك الملكي بنجاح!
              </p>
            </div>

            <button
              onClick={() => {
                setShowCelebration(false);
                onClose();
              }}
              className="w-full py-3 rounded-2xl bg-gradient-to-r from-amber-500 to-amber-600 hover:brightness-110 text-white font-black text-sm shadow-lg active:scale-95 transition-all cursor-pointer"
            >
              الحمد لله، استمرار
            </button>
          </div>
        ) : (
          /* العجلة التفاعلية الجاهزة للدوران */
          <div className="relative flex flex-col items-center justify-center py-2 space-y-4">
            {/* المؤشر العلوي */}
            <div className="relative z-20 -mb-5 flex flex-col items-center">
              <div className="w-0 h-0 border-l-[14px] border-l-transparent border-r-[14px] border-r-transparent border-t-[24px] border-t-amber-500 filter drop-shadow-md" />
            </div>

            {/* قماش / إطار العجلة الدوارة */}
            <div className="relative w-64 h-64 sm:w-72 sm:h-72 rounded-full ring-8 ring-amber-400/60 shadow-2xl overflow-hidden bg-stone-900 border-4 border-amber-500 flex items-center justify-center">
              <svg
                viewBox="0 0 300 300"
                className="w-full h-full"
                style={{
                  transform: `rotate(${rotation}deg)`,
                  transformOrigin: "center center",
                }}
              >
                {WHEEL_SEGMENTS.map((seg, i) => {
                  const angle = (360 / WHEEL_SEGMENTS.length);
                  const startA = (i * angle) * (Math.PI / 180);
                  const endA = ((i + 1) * angle) * (Math.PI / 180);
                  const midA = (startA + endA) / 2;

                  const x1 = 150 + 145 * Math.cos(startA);
                  const y1 = 150 + 145 * Math.sin(startA);
                  const x2 = 150 + 145 * Math.cos(endA);
                  const y2 = 150 + 145 * Math.sin(endA);

                  // مسار قطاع الشريحة
                  const pathData = `M 150 150 L ${x1} ${y1} A 145 145 0 0 1 ${x2} ${y2} Z`;

                  // موضع وميلان النص العربي في الشريحة
                  const textR = 98;
                  const tx = 150 + textR * Math.cos(midA);
                  const ty = 150 + textR * Math.sin(midA);
                  const textRot = (midA * (180 / Math.PI)) + 90;

                  return (
                    <g key={seg.id}>
                      <path d={pathData} fill={seg.color} stroke="#FFFFFF" strokeWidth="1.5" />
                      <g transform={`translate(${tx}, ${ty}) rotate(${textRot})`}>
                        <text
                          textAnchor="middle"
                          fill={seg.textColor}
                          fontSize="11"
                          fontWeight="bold"
                          fontFamily="Cairo, Tahoma, sans-serif"
                        >
                          {seg.label}
                        </text>
                      </g>
                    </g>
                  );
                })}

                {/* حلقة خارجية بمسامير ذهبية للأوتاد */}
                {Array.from({ length: 16 }).map((_, i) => {
                  const a = (i * 2 * Math.PI) / 16;
                  const cx = 150 + 140 * Math.cos(a);
                  const cy = 150 + 140 * Math.sin(a);
                  return <circle key={i} cx={cx} cy={cy} r="3" fill="#FEF08A" stroke="#78350F" strokeWidth="0.8" />;
                })}
              </svg>

              {/* المركز الذهبي للعجلة مع زر الدوران */}
              <button
                type="button"
                disabled={isSpinning}
                onClick={spinWheel}
                className={cn(
                  "absolute z-30 w-20 h-20 rounded-full bg-gradient-to-tr from-amber-600 via-amber-400 to-yellow-200 border-4 border-amber-700 shadow-xl flex flex-col items-center justify-center text-black font-black text-xs transition-transform active:scale-95 cursor-pointer",
                  isSpinning && "opacity-80 scale-95"
                )}
              >
                <RotateCw className={cn("w-5 h-5 mb-0.5", isSpinning && "animate-spin")} />
                <span>{isSpinning ? "تدور..." : "دَوِّرْ!"}</span>
              </button>
            </div>

            {/* زر تدوير سفلي كبير وواضح */}
            <button
              type="button"
              disabled={isSpinning}
              onClick={spinWheel}
              className={cn(
                "w-full py-3.5 px-6 rounded-2xl font-black text-sm text-white shadow-xl flex items-center justify-center gap-2 transition-all active:scale-95 cursor-pointer",
                isSpinning
                  ? "bg-muted text-muted-foreground"
                  : "bg-gradient-to-r from-amber-500 via-yellow-500 to-amber-600 hover:brightness-110 shadow-amber-500/30"
              )}
            >
              <Sparkles className="w-5 h-5 fill-white text-white" />
              <span>{isSpinning ? "العجلة تدور الآن... ترقّب جائزتك!" : "اضغط هنا لتدوير عجلة البركة"}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
