import React, { useState, useEffect, useRef } from "react";
import "./Intro3DCarousel.css";
import { Sparkles, BookOpen, Headphones, BookmarkCheck, ShieldCheck } from "lucide-react";

export const INTRO_SEEN_KEY = "app_intro_seen_session_v3";
export const INTRO_SEEN_PERMANENT_KEY = "app_intro_seen_device_v3";

export const hasSeenIntro = (): boolean => {
  try {
    if (localStorage.getItem(INTRO_SEEN_PERMANENT_KEY) === "true") return true;
    return sessionStorage.getItem(INTRO_SEEN_KEY) === "true";
  } catch {
    return false;
  }
};

export const markIntroSeen = () => {
  try {
    sessionStorage.setItem(INTRO_SEEN_KEY, "true");
    localStorage.setItem(INTRO_SEEN_PERMANENT_KEY, "true");
  } catch {
    /* ignore */
  }
};

export const resetIntroSeen = () => {
  try {
    sessionStorage.removeItem(INTRO_SEEN_KEY);
    localStorage.removeItem(INTRO_SEEN_PERMANENT_KEY);
    localStorage.removeItem("app_intro_seen_v1");
  } catch {
    /* ignore */
  }
};

export interface CardConfig {
  index: number;
  colorCard: string;
  name: string;
  targetTag: string;
  fallback: { xRatio: number; yRatio: number };
}

export const CARDS_DATA: CardConfig[] = [
  { index: 0, colorCard: "34, 211, 238", name: "تلاوات", targetTag: "cyan-audio", fallback: { xRatio: 0.62, yRatio: 0.22 } },
  { index: 1, colorCard: "16, 185, 129", name: "المصحف", targetTag: "emerald-mushaf", fallback: { xRatio: 0.56, yRatio: 0.22 } },
  { index: 2, colorCard: "245, 158, 11", name: "جزء عمّ", targetTag: "gold-filter", fallback: { xRatio: 0.59, yRatio: 0.34 } },
  { index: 3, colorCard: "168, 85, 247", name: "الألعاب", targetTag: "purple-games", fallback: { xRatio: 0.51, yRatio: 0.22 } },
];

export const Intro3DCarousel: React.FC<{
  forceShow?: boolean;
  onFinish?: () => void;
}> = ({ forceShow = false, onFinish }) => {
  const [visible, setVisible] = useState(() => {
    if (forceShow) return true;
    if (typeof window !== "undefined" && window.matchMedia("(max-width: 768px), (prefers-reduced-motion: reduce)").matches) return false;
    return !hasSeenIntro();
  });

  const [fadingOut, setFadingOut] = useState(false);
  const [progress, setProgress] = useState(0);
  const finishTriggeredRef = useRef(false);

  const completeIntro = () => {
    if (finishTriggeredRef.current) return;
    finishTriggeredRef.current = true;
    markIntroSeen();
    setFadingOut(true);
    setTimeout(() => {
      setVisible(false);
      onFinish?.();
    }, 450);
  };

  useEffect(() => {
    if (!visible) return;
    const totalMs = 1500;
    const intervalMs = 35;
    const step = (intervalMs / totalMs) * 100;

    const pTimer = setInterval(() => {
      setProgress((prev) => Math.min(100, prev + step));
    }, intervalMs);

    const endTimer = setTimeout(completeIntro, totalMs);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" || e.key === "Enter" || e.key === " ") {
        completeIntro();
      }
    };
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      clearInterval(pTimer);
      clearTimeout(endTimer);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [visible]);

  if (!visible) return null;

  return (
    <div
      onClick={completeIntro}
      className={`intro-3d-overlay ${fadingOut ? "flying-out" : ""}`}
      dir="rtl"
      title="انقر للدخول المباشر"
    >
      {/* خلفية هادئة بتوهج ناعم */}
      <div className="intro-stars-backdrop">
        <div className="intro-glow-orb intro-glow-gold" />
        <div className="intro-glow-orb intro-glow-emerald" />
      </div>

      {/* المنطقة العلوية: البسملة والهوية القرآنية */}
      <div className={`intro-quran-header ${fadingOut ? "header-fade-out" : ""}`}>
        <div className="intro-badge-pill">
          <BookOpen className="w-4 h-4 text-amber-300" />
          <span>المصحف المرتل الشريف</span>
          <Sparkles className="w-3.5 h-3.5 text-amber-400" />
        </div>

        <div className="intro-bismillah">بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ</div>
        <h1 className="intro-quran-title">الْقُرْآنُ الْكَرِيمُ</h1>
        <p className="intro-ayah">﴿ وَرَتِّلِ الْقُرْآنَ تَرْتِيلًا ﴾</p>
      </div>

      {/* المنطقة الوسطى: بطاقة الترحيب المتزنة ذات المعالم الواضحة */}
      <div className="intro-center-stage">
        <div className="intro-emblem-ring">
          <div className="intro-emblem-core">
            <BookOpen className="w-12 h-12 text-amber-300" />
          </div>
        </div>

        <p className="intro-reciter-line">
          برواية ورش عن نافع — بصوت القارئ الشيخ حاج أيوب أمين
        </p>

        <div className="intro-zones-row">
          <div className="intro-zone-chip">
            <Headphones className="w-4 h-4 text-amber-300" />
            <span>تلاوات نقية</span>
          </div>
          <div className="intro-zone-chip">
            <BookmarkCheck className="w-4 h-4 text-emerald-300" />
            <span>تحفيظ وتظليل</span>
          </div>
          <div className="intro-zone-chip">
            <ShieldCheck className="w-4 h-4 text-sky-300" />
            <span>بيئة آمنة للأسرة</span>
          </div>
        </div>
      </div>

      {/* المنطقة السفلية: شريط التقدم الهادئ */}
      <div className={`intro-loading-footer ${fadingOut ? "footer-fade-out" : ""}`}>
        <div className="flex items-center justify-center gap-2 mb-2">
          <span className="w-2 h-2 rounded-full bg-amber-400" />
          <span className="text-xs sm:text-sm font-semibold text-amber-100/90">
            جارٍ تجهيز المصحف والتلاوات...
          </span>
        </div>

        <div className="intro-progress-track">
          <div className="intro-progress-bar" style={{ width: `${progress}%` }} />
        </div>

        <button
          type="button"
          onClick={completeIntro}
          className="mt-3 text-xs text-amber-200/80 hover:text-amber-100 transition-colors underline underline-offset-4 cursor-pointer"
        >
          انقر للدخول المباشر
        </button>
      </div>
    </div>
  );
};

export default Intro3DCarousel;
