import { useEffect, useState, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, Star, Lock, Sparkles, Palette, Check, Crown, Eye, Volume2, ShieldCheck, Award, Headphones, Clock, Upload, Camera, Gem, BookOpen, ZoomIn, ZoomOut, Move, RotateCcw, X } from "lucide-react";
import {
  getCoins,
  getProfile,
  getProgress,
  ownItem,
  unlockItem,
  spendCoins,
  equipAvatar,
  equipColor,
  equipFrame,
  saveProfile,
  kidsRouteBlocked,
  formatCoins,
  isGamesLocked,
  SHOP_AVATARS_BOY,
  SHOP_AVATARS_GIRL,
  SHOP_COLORS,
  SHOP_FRAMES,
  type ShopItem
} from "../data/kidsProfile";

const CUSTOM_PHOTO_UPLOAD_COST = 100;

import Avatar from "../components/Avatar";
import TreasureBox from "../components/TreasureBox";
import QuranLockGateModal from "../components/QuranLockGateModal";
import DailyRewardWheelModal from "../components/DailyRewardWheelModal";
import { hasSpunWheelToday, hasSeenWheelToday, canSpinWheelNow } from "../data/dailyWheel";
import { toast } from "../hooks/use-toast";
import { cn } from "../lib/utils";
import { playCardFlipSfx, playStarCollectSfx } from "../utils/gameSfx";

// نغمة احتفالية عند الشراء أو فتح عنصر جديد في المتجر
function playTriumphantSound() {
  playStarCollectSfx();
}

export default function KidsShop() {
  const navigate = useNavigate();
  useEffect(() => { if (kidsRouteBlocked()) navigate("/audio", { replace: true }); }, [navigate]);
  const [, force] = useState(0);
  const refresh = () => force(x => x + 1);

  const [filterTier, setFilterTier] = useState<string>("all");
  const [filterFrameTier, setFilterFrameTier] = useState<string>("all");
  const [previewItem, setPreviewItem] = useState<ShopItem | null>(null);
  const [showLockGate, setShowLockGate] = useState(false);
  const [showWheelModal, setShowWheelModal] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  // محرر التحريك والتكبير (Crop & Zoom) عند رفع صورة الطفل
  const [cropDraft, setCropDraft] = useState<{
    src: string;
    imgWidth: number;
    imgHeight: number;
  } | null>(null);
  const [cropZoom, setCropZoom] = useState(1);
  const [cropPan, setCropPan] = useState({ x: 0, y: 0 });
  const dragStartRef = useRef<{ px: number; py: number; ox: number; oy: number } | null>(null);

  const profileForUpload = getProfile();
  const hasUnlockedCustomPhoto =
    ownItem("custom-photo-slot") ||
    (typeof profileForUpload.avatar === "string" && profileForUpload.avatar.startsWith("data:"));

  const handleCustomPhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (!hasUnlockedCustomPhoto && getCoins() < CUSTOM_PHOTO_UPLOAD_COST) {
      toast({
        title: `تحتاج إلى ${CUSTOM_PHOTO_UPLOAD_COST} نجمة لفتح ميزة رفع صورتك`,
        description: "اقرأ القرآن والعب الألعاب لجمع 100 نجمة أولاً!",
        variant: "destructive",
      });
      return;
    }

    if (!file.type.startsWith("image/")) {
      toast({
        title: "نوع الملف غير مدعوم",
        description: "يرجى اختيار ملف صورة صالح (JPG أو PNG أو WebP).",
        variant: "destructive",
      });
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const result = event.target?.result;
      if (typeof result !== "string") return;
      const img = new Image();
      img.onload = () => {
        setCropZoom(1);
        setCropPan({ x: 0, y: 0 });
        setCropDraft({
          src: result,
          imgWidth: img.naturalWidth || img.width || 256,
          imgHeight: img.naturalHeight || img.height || 256,
        });
      };
      img.onerror = () => {
        toast({ title: "تعذّرت قراءة الصورة المختارة", variant: "destructive" });
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
  };

  const handleConfirmCropSave = () => {
    if (!cropDraft) return;
    if (!hasUnlockedCustomPhoto && getCoins() < CUSTOM_PHOTO_UPLOAD_COST) {
      toast({
        title: `تحتاج إلى ${CUSTOM_PHOTO_UPLOAD_COST} نجمة لفتح رفع الصورة`,
        variant: "destructive",
      });
      return;
    }

    const img = new Image();
    img.onload = () => {
      try {
        const size = 256;
        const viewSize = 240;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;

        // حساب نسبة التغطية الأساسية للمعاينة الدائرية + التكبير والتحريك المختار
        const iw = img.naturalWidth || img.width;
        const ih = img.naturalHeight || img.height;
        const baseScale = Math.max(viewSize / iw, viewSize / ih);
        const totalScale = baseScale * cropZoom * (size / viewSize);
        const drawW = iw * totalScale;
        const drawH = ih * totalScale;
        const cx = size / 2 + cropPan.x * (size / viewSize) - drawW / 2;
        const cy = size / 2 + cropPan.y * (size / viewSize) - drawH / 2;

        ctx.fillStyle = "#1c1917";
        ctx.fillRect(0, 0, size, size);
        ctx.drawImage(img, cx, cy, drawW, drawH);

        const dataUrl = canvas.toDataURL("image/jpeg", 0.84);
        const current = getProfile();
        const nextInventory = Array.isArray(current.inventory) && current.inventory.includes("custom-photo-slot")
          ? current.inventory
          : [...(current.inventory || []), "custom-photo-slot"];

        // حفظ الصورة محلياً أولاً والتأكد من نجاح الحفظ قبل خصم أي نجوم
        saveProfile({ ...current, avatar: dataUrl, inventory: nextInventory });

        if (!hasUnlockedCustomPhoto) {
          spendCoins(CUSTOM_PHOTO_UPLOAD_COST);
        }

        setCropDraft(null);
        refresh();
        playTriumphantSound();
        toast({
          title: hasUnlockedCustomPhoto
            ? "تم تحديث صورتك وحفظها على جهازك بنجاح"
            : `تم تفعيل صورتك (خصم ${CUSTOM_PHOTO_UPLOAD_COST} نجمة لمرة واحدة)`,
          description: "تُحفظ الصورة محلياً على جهازك فقط لحماية الطفل ولا تُرفع إلى أي سيرفر.",
        });
      } catch {
        toast({
          title: "تعذّر حفظ الصورة محلياً",
          description: "حاول اختيار صورة أصغر حجماً (لم يُخصم أي رصيد).",
          variant: "destructive",
        });
      }
    };
    img.src = cropDraft.src;
  };

  useEffect(() => {
    window.addEventListener("mushaf:coins", refresh);
    window.addEventListener("mushaf:gam", refresh);
    window.addEventListener("mushaf:activeprofile", refresh);
    window.addEventListener("mushaf:wheel_spun", refresh);
    window.addEventListener("mushaf:day_changed", refresh);
    return () => { 
      window.removeEventListener("mushaf:coins", refresh); 
      window.removeEventListener("mushaf:gam", refresh); 
      window.removeEventListener("mushaf:activeprofile", refresh); 
      window.removeEventListener("mushaf:wheel_spun", refresh);
      window.removeEventListener("mushaf:day_changed", refresh);
    };
  }, []);

  const coins = getCoins();
  const profile = getProfile();

  const equipAv = (value: string, label: string) => { 
    equipAvatar(value); 
    playCardFlipSfx();
    refresh(); 
    toast({ title: `تم تفعيل شخصية «${label}» بنجاح` }); 
  };

  const buyAv = (item: ShopItem) => {
    if (ownItem(item.id)) { 
      equipAv(item.value, item.label); 
      return; 
    }
    if (coins < item.cost) { 
      toast({ 
        title: "النجوم غير كافية!", 
        description: `تحتاج إلى ${formatCoins(item.cost - coins)} نجمة إضافية لفتح هذه الشخصية الملكية. ثابر على القراءة والحفظ!`, 
        variant: "destructive" 
      }); 
      return; 
    }
    if (unlockItem(item.id, item.cost)) { 
      equipAvatar(item.value); 
      playTriumphantSound();
      refresh(); 
      toast({ 
        title: `مبارك! فتحت شخصية «${item.label}»`, 
        description: "تم تفعيلها لشخصيتك بنجاح! بارك الله في همتك القرآنية." 
      }); 
    }
  };

  const equipFrm = (value: string, label: string) => { 
    equipFrame(value); 
    playCardFlipSfx();
    refresh(); 
    toast({ title: `تم تفعيل إطار «${label}» لملفك الشخصي` }); 
  };

  const buyFrm = (item: ShopItem) => {
    if (ownItem(item.id)) { 
      equipFrm(item.value, item.label); 
      return; 
    }
    if (coins < item.cost) { 
      toast({ 
        title: "النجوم غير كافية!", 
        description: `تحتاج إلى ${formatCoins(item.cost - coins)} نجمة إضافية لفتح هذا الإطار المرصع بالنجوم. استمر في التلاوة والحفظ!`, 
        variant: "destructive" 
      }); 
      return; 
    }
    if (unlockItem(item.id, item.cost)) { 
      equipFrame(item.value); 
      playTriumphantSound();
      refresh(); 
      toast({ 
        title: `مبارك! فتحت «${item.label}»`, 
        description: `تم تتويج ملفك الشخصي بإطار يحتوي على ${item.starsCount || "كثير من"} نجوم!`,
      }); 
    }
  };

  const equipCol = (value: string, label: string) => { 
    equipColor(value); 
    playCardFlipSfx();
    refresh(); 
    toast({ title: `تم اختيار ثيم «${label}»` }); 
  };

  const buyCol = (item: typeof SHOP_COLORS[number]) => {
    if (ownItem(item.id)) { 
      equipCol(item.value, item.label); 
      return; 
    }
    if (coins < item.cost) { 
      toast({ 
        title: "النجوم غير كافية!", 
        description: `تحتاج إلى ${formatCoins(item.cost - coins)} نجمة إضافية.`, 
        variant: "destructive" 
      }); 
      return; 
    }
    if (unlockItem(item.id, item.cost)) { 
      equipColor(item.value); 
      playTriumphantSound();
      refresh(); 
      toast({ 
        title: `مبارك! فتحت ثيم «${item.label}»` 
      }); 
    }
  };

  const starterAvatars = profile.gender === 'girl' ? [
    { id: "free-girl-scholar", label: "طالبة العلم الصغيرة", value: "img-girl-scholar", description: "الشخصية الأساسية المجانية لجميع بطلات القرآن." },
  ] : [
    { id: "free-boy-scholar", label: "طالب العلم الصغير", value: "img-boy-scholar", description: "الشخصية الأساسية المجانية لجميع أبطال القرآن." },
  ];

  // تصفية الشخصيات حسب الفئة
  const shopAvatars = profile.gender === 'girl' ? SHOP_AVATARS_GIRL : SHOP_AVATARS_BOY;
  const filteredAvatars = shopAvatars.filter(item => {
    if (filterTier === "all") return true;
    if (filterTier === "legendary") return item.tier === "legendary";
    if (filterTier === "diamond") return item.tier === "diamond";
    if (filterTier === "gold") return item.tier === "gold";
    if (filterTier === "girls") return item.value.includes("girl");
    return true;
  });

  // الإطار المفعل حالياً للملف الشخصي
  const currentFrame = SHOP_FRAMES.find(f => f.value === profile.frame) || SHOP_FRAMES[0];

  // تصفية إطارات الملف الشخصي المرصعة بالنجوم
  const filteredFrames = SHOP_FRAMES.filter(item => {
    if (filterFrameTier === "all") return true;
    if (filterFrameTier === "legendary") return item.tier === "legendary";
    if (filterFrameTier === "diamond") return item.tier === "diamond";
    if (filterFrameTier === "gold") return item.tier === "gold";
    if (filterFrameTier === "silver_bronze") return item.tier === "silver" || item.tier === "bronze" || item.tier === "starter";
    return true;
  });

  return (
    <div className="min-h-screen page-nour text-foreground pb-16" dir="rtl">
      <div className="mx-auto max-w-4xl px-4 py-5 space-y-6">
        
        {/* شريط الرأس */}
        <header className="flex items-center justify-between gap-3 bg-card/80 backdrop-blur-md p-3.5 rounded-3xl border border-border shadow-sm">
          <button 
            onClick={() => {
              if (isGamesLocked()) navigate("/audio");
              else navigate("/games");
            }} 
            className="flex h-11 items-center gap-1.5 rounded-2xl bg-secondary text-secondary-foreground px-4 text-sm font-bold hover:brightness-95 active:scale-95 transition-all"
          >
            <ArrowRight className="h-4 w-4" /> {isGamesLocked() ? "إلى التلاوة والدراسة" : "تحديات"}
          </button>
          
          <h1 className="font-extrabold text-xl sm:text-2xl text-gradient-gold flex items-center gap-2">
            <Crown className="w-6 h-6 text-amber-500 fill-amber-400" />
            متجر شخصيات القرآن الملكية
          </h1>
          
          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowWheelModal(true)}
              title="عجلة البركة اليومية"
              className="relative inline-flex items-center gap-1.5 rounded-2xl bg-gradient-to-r from-emerald-400 via-amber-300 to-amber-500 text-emerald-950 font-black text-xs sm:text-sm px-3 sm:px-4 h-11 border border-white/60 shadow-md active:scale-95 transition-transform"
            >
              <Sparkles className="w-4 h-4 fill-stone-950 text-stone-950" />
              <span>عجلة البركة</span>
              {!hasSpunWheelToday() && !hasSeenWheelToday() && canSpinWheelNow().canSpin && (
                <span className="rounded-full bg-emerald-600 px-1.5 py-0.5 text-[9px] font-black text-white shadow-sm animate-pulse">
                  جاهزة
                </span>
              )}
            </button>
            <div className="inline-flex items-center gap-1.5 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400 font-black text-base px-4 h-11 border border-amber-500/30 shadow-inner">
              <Star className="w-5 h-5 fill-amber-400 text-amber-400 animate-pulse" />
              <span>{formatCoins(coins)} نجمة</span>
            </div>
          </div>
        </header>

        {/* شريط تنبيه عداد القرآن لفتح الألعاب إن كانت مقفلة */}
        {(() => {
          const prog = getProgress();
          const isLocked = !prog.unlocked && profile.goalMinutes > 0 && (prog.minutes || 0) < profile.goalMinutes;
          const rem = Math.max(0, Math.round((profile.goalMinutes - (prog.minutes || 0)) * 10) / 10);
          if (!isLocked) return null;
          return (
            <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex flex-wrap items-center justify-between gap-2 text-xs animate-fade-in shadow-sm">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-amber-500/20 text-amber-500 flex items-center justify-center shrink-0">
                  <Lock className="w-4 h-4 animate-pulse" />
                </div>
                <div>
                  <span className="font-extrabold text-foreground block">
                    الألعاب مقفلة بالقرآن: بقي لك {rem} دقيقة قراءة لفتح جميع الألعاب!
                  </span>
                  <span className="text-[10px] text-muted-foreground flex items-center gap-1">
                    أكمل ورد الاستماع والتلاوة لتفتح الألعاب وتكسب المزيد من النجوم الملكية
                    <Star className="w-3 h-3 text-amber-500 fill-amber-400 inline" />
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  onClick={() => setShowLockGate(true)}
                  className="px-3 py-2 rounded-xl bg-card border border-border hover:border-accent/40 font-bold text-xs text-foreground shrink-0 active:scale-95 transition-all flex items-center gap-1 shadow-sm cursor-pointer"
                >
                  <Clock className="w-3.5 h-3.5 text-accent" />
                  <span>تفاصيل العداد</span>
                </button>
                <button
                  onClick={() => navigate("/audio")}
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs shrink-0 active:scale-95 transition-all shadow-md flex items-center gap-1.5"
                >
                  <Headphones className="w-3.5 h-3.5" />
                  <span>استمع الآن</span>
                </button>
              </div>
            </div>
          );
        })()}

        {/* بطاقة العرض الحالية الكبيرة (Hero Preview) */}
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-amber-500/15 via-emerald-500/10 to-sky-500/15 border-2 border-amber-400/30 p-5 sm:p-7 flex flex-col sm:flex-row items-center gap-6 sm:gap-8 shadow-xl">
          <div className="relative shrink-0">
            <div className="w-32 h-32 sm:w-40 sm:h-40 relative flex items-center justify-center">
              <Avatar name={profile.avatar} frame={profile.frame} className="w-full h-full drop-shadow-2xl" />
            </div>
            <span className="absolute -bottom-2 -left-2 bg-gradient-to-r from-amber-500 to-amber-600 text-white text-xs font-black px-3.5 py-1 rounded-full shadow-lg flex items-center gap-1 border border-amber-300/40">
              <Crown className="w-3.5 h-3.5" /> مفعّل لملفك
            </span>
          </div>

          <div className="flex-1 text-center sm:text-right space-y-2.5">
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
              <div className="inline-flex items-center gap-1.5 text-xs font-black text-amber-600 dark:text-amber-400 bg-amber-500/15 px-3.5 py-1 rounded-full border border-amber-500/20">
                <Sparkles className="w-4 h-4 fill-current" /> شخصيتك وإطارك المختار
              </div>
              {currentFrame && (
                <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-700 dark:text-amber-300 bg-amber-500/20 px-3 py-1 rounded-full border border-amber-400/40">
                  <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" /> {currentFrame.label} ({currentFrame.badge})
                </span>
              )}
            </div>
            <h2 className="text-2xl sm:text-3xl font-black text-foreground">
              {profile.name ? (
                <>
                  بطل القرآن:{" "}
                  <span className="magical-kid-name">{profile.name}</span>
                </>
              ) : (
                "بطل القرآن الكريم"
              )}
            </h2>
            <p className="text-sm text-muted-foreground leading-relaxed max-w-lg">
              زيّن ملفك الشخصي بأفخم الإطارات المرصعة بالنجوم اللامعة وشخصيات القرآن الملكية، واجعل صورتك تتألق في كل الألعاب والشهادات!
            </p>
          </div>
        </div>

        {/* أزرار التنقل السريع بين أقسام المتجر */}
        <div className="flex items-center justify-center gap-2 sm:gap-3 p-1.5 bg-card/70 backdrop-blur-sm rounded-2xl border border-border shadow-sm">
          <button
            type="button"
            onClick={() => {
              document.getElementById("frames-section")?.scrollIntoView({ behavior: "smooth" });
            }}
            className="flex-1 py-2.5 px-3 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-500 hover:brightness-110 text-white font-black text-xs sm:text-sm shadow-md flex items-center justify-center gap-1.5 transition-all active:scale-95"
          >
            <Star className="w-4 h-4 fill-white text-white" />
            <span>إطاراتي بالنجوم</span>
          </button>
          <button
            type="button"
            onClick={() => {
              document.getElementById("avatars-section")?.scrollIntoView({ behavior: "smooth" });
            }}
            className="flex-1 py-2.5 px-3 rounded-xl bg-secondary text-secondary-foreground hover:bg-secondary/80 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-all active:scale-95"
          >
            <Crown className="w-4 h-4 text-amber-500" />
            <span>الشخصيات الملكية</span>
          </button>
          <button
            type="button"
            onClick={() => {
              document.getElementById("colors-section")?.scrollIntoView({ behavior: "smooth" });
            }}
            className="flex-1 py-2.5 px-3 rounded-xl bg-secondary text-secondary-foreground hover:bg-secondary/80 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-all active:scale-95"
          >
            <Palette className="w-4 h-4 text-indigo-500" />
            <span>ثيمات البطاقة</span>
          </button>
        </div>

        {/* صندوق الكنز اليومي */}
        <TreasureBox />

        {/* قسم الشخصية المجانية الأساسية */}
        <section className="space-y-4 animate-fade-up">
          <div className="flex items-center justify-between">
            <h2 className="font-black text-lg sm:text-xl text-foreground flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-emerald-500" />
              الشخصية الأساسية (هدية مجانية للجميع)
            </h2>
            <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-500/15 px-3 py-1 rounded-full">
              مجاناً (0 نجمة)
            </span>
          </div>

          <div className="max-w-md">
            {starterAvatars.map(item => {
              const isEquipped = profile.avatar === item.value;
              return (
                <div 
                  key={item.id} 
                  onClick={() => equipAv(item.value, item.label)}
                  className={cn(
                    "cursor-pointer group relative rounded-3xl bg-card border-2 p-4 flex items-center text-right gap-4 transition-all duration-300 hover:shadow-xl hover:-translate-y-0.5 active:scale-95",
                    isEquipped 
                      ? "border-emerald-500 ring-2 ring-emerald-500/50 bg-emerald-500/5 shadow-md shadow-emerald-500/20" 
                      : "border-border hover:border-emerald-400/40"
                  )}
                >
                  <div className="relative w-20 h-20 sm:w-24 sm:h-24 rounded-2xl overflow-hidden p-1 shrink-0 transition-transform group-hover:scale-105">
                    <Avatar name={item.value} className="w-full h-full rounded-2xl drop-shadow-md" />
                  </div>
                  
                  <div className="space-y-1.5 flex-1">
                    <span className="block font-black text-base sm:text-lg text-foreground leading-tight">
                      {item.label}
                    </span>
                    <p className="text-xs text-muted-foreground">{item.description}</p>
                    {isEquipped ? (
                      <span className="inline-flex items-center gap-1 text-xs font-black text-emerald-600 dark:text-emerald-400 bg-emerald-500/15 px-3 py-0.5 rounded-full">
                        <Check className="w-3.5 h-3.5" /> مُفعّل حالياً
                      </span>
                    ) : (
                      <span className="inline-flex items-center text-xs font-bold text-muted-foreground bg-secondary px-3 py-1 rounded-full group-hover:bg-emerald-500/20 group-hover:text-emerald-600 transition-colors">
                        اختيار للشخصية
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* قسم إطاراتي المرصعة بالنجوم للملف الشخصي (إطارات فخمة) */}
        <section id="frames-section" className="space-y-4 animate-fade-up scroll-mt-20">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-gradient-to-r from-amber-500/10 via-yellow-500/10 to-transparent p-4 rounded-3xl border border-amber-400/20 shadow-sm">
            <div>
              <h2 className="font-black text-lg sm:text-xl text-foreground flex items-center gap-2">
                <Star className="w-6 h-6 text-amber-500 fill-amber-400 animate-pulse" />
                إطاراتي بالنجوم للملف الشخصي (إطارات فخمة)
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                زيّن ملفك الشخصي بأفخم الإطارات المرصعة بالنجوم لتظهر صورتك محاطة بالنجوم في كل ألعاب وتحديات القرآن الكريم!
              </p>
            </div>

            {/* أزرار تصفية الإطارات */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {[
                { id: "all", label: "الكل" },
                { id: "legendary", label: "الأساطير" },
                { id: "diamond", label: "الماسي" },
                { id: "gold", label: "الذهبي" },
                { id: "silver_bronze", label: "الفضي والبرونزي" }
              ].map(t => (
                <button
                  key={t.id}
                  onClick={() => setFilterFrameTier(t.id)}
                  className={cn(
                    "px-3 py-1.5 rounded-xl text-xs font-black whitespace-nowrap transition-all",
                    filterFrameTier === t.id
                      ? "bg-amber-500 text-white shadow-md shadow-amber-500/30"
                      : "bg-secondary text-muted-foreground hover:text-foreground"
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredFrames.map(item => {
              const owned = ownItem(item.id);
              const isEquipped = profile.frame === item.value;
              const canAfford = coins >= item.cost;

              return (
                <div 
                  key={item.id} 
                  className={cn(
                    "group relative rounded-3xl bg-card border-2 p-4 flex flex-col justify-between text-center gap-3.5 transition-all duration-300 hover:shadow-xl hover:-translate-y-1",
                    isEquipped 
                      ? "border-amber-500 ring-2 ring-amber-500/50 bg-amber-500/5 shadow-md shadow-amber-500/20" 
                      : owned 
                      ? "border-border hover:border-amber-400/50" 
                      : "border-border/80 bg-card/60 hover:border-amber-400/50"
                  )}
                >
                  {/* شارة عدد النجوم والندرة */}
                  <div className="flex items-center justify-between w-full">
                    {item.badge && (
                      <span className={cn(
                        "text-[11px] font-black px-2.5 py-0.5 rounded-full shadow-sm flex items-center gap-1",
                        item.tier === "legendary" 
                          ? "bg-gradient-to-r from-amber-500 to-yellow-400 text-black font-black"
                          : item.tier === "diamond"
                          ? "bg-sky-500/20 text-sky-600 dark:text-sky-300 border border-sky-400/30"
                          : item.tier === "gold"
                          ? "bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-400/30"
                          : "bg-secondary text-foreground border border-border"
                      )}>
                        {item.badge}
                      </span>
                    )}
                    
                    <button
                      type="button"
                      onClick={() => setPreviewItem(item)}
                      className="p-1 rounded-full text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
                      title="معاينة كبيرة"
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                  </div>

                  {/* معاينة صورة الطفل الشخصية الحالية وهي ترتدي هذا الإطار بالنجوم! */}
                  <div 
                    onClick={() => buyFrm(item)}
                    className="relative mx-auto w-32 h-32 sm:w-36 sm:h-36 flex items-center justify-center transition-transform group-hover:scale-105 cursor-pointer"
                  >
                    <Avatar 
                      name={profile.avatar} 
                      frame={item.value} 
                      className={cn(
                        "w-full h-full drop-shadow-md transition-all duration-300", 
                        !owned && "opacity-95"
                      )} 
                    />
                    
                    {!owned && item.cost > 0 && (
                      <div className="absolute top-2 left-2 bg-black/75 text-white rounded-full p-1.5 backdrop-blur-md shadow-md z-30">
                        <Lock className="w-4 h-4 text-amber-300" />
                      </div>
                    )}
                  </div>
                  
                  {/* بيانات الإطار */}
                  <div className="space-y-1.5 w-full">
                    <span className="block font-black text-base text-foreground leading-snug">
                      {item.label}
                    </span>
                    
                    {item.description && (
                      <p className="text-[11px] text-muted-foreground line-clamp-2 px-1">
                        {item.description}
                      </p>
                    )}

                    {/* زر الإجراء */}
                    <div className="pt-2">
                      {isEquipped ? (
                        <span className="inline-flex items-center gap-1 text-xs font-black text-amber-600 dark:text-amber-400 bg-amber-500/15 px-3 py-1 rounded-full border border-amber-500/30 w-full justify-center">
                          <Check className="w-4 h-4" /> مُفعّل لملفك حالياً
                        </span>
                      ) : owned ? (
                        <button
                          type="button"
                          onClick={() => equipFrm(item.value, item.label)}
                          className="w-full text-xs font-black text-amber-600 dark:text-amber-400 bg-amber-500/15 hover:bg-amber-500 hover:text-white px-3 py-2 rounded-2xl transition-all shadow-sm"
                        >
                          تفعيل هذا الإطار
                        </button>
                      ) : item.cost === 0 ? (
                        <button
                          type="button"
                          onClick={() => equipFrm(item.value, item.label)}
                          className="w-full text-xs font-black text-emerald-600 bg-emerald-500/15 hover:bg-emerald-500 hover:text-white px-3 py-2 rounded-2xl transition-all shadow-sm"
                        >
                          مجاني — تفعيل الآن
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => buyFrm(item)}
                          className={cn(
                            "w-full inline-flex items-center justify-center gap-1.5 text-xs font-black px-4 py-2.5 rounded-2xl shadow-sm transition-all",
                            canAfford 
                              ? "bg-gradient-to-r from-amber-500 to-amber-600 text-white hover:brightness-110 shadow-amber-500/25 active:scale-95" 
                              : "bg-secondary text-muted-foreground hover:bg-secondary/80"
                          )}
                        >
                          <Star className="w-4 h-4 fill-amber-300 text-amber-300" />
                          <span>{formatCoins(item.cost)} نجمة</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* قسم الشخصيات الفاخرة والملكية (تُفتح بالنجوم) */}
        <section id="avatars-section" className="space-y-4 animate-fade-up scroll-mt-20">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-black text-lg sm:text-xl text-foreground flex items-center gap-2">
                <Crown className="w-5 h-5 text-amber-500 fill-amber-400" />
                الشخصيات الملكية وحملة المصحف (3D)
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">شخصيات أسطورية ثلاثية الأبعاد تُفتح بالهمة العالية وجمع النجوم</p>
            </div>

            {/* أزرار التصفية الفاخرة */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {[
                { id: "all", label: "الكل" },
                { id: "legendary", label: "الأساطير" },
                { id: "diamond", label: "الماسي" },
                { id: "gold", label: "الذهبي" }
              ].map(t => (
                <button
                  key={t.id}
                  onClick={() => setFilterTier(t.id)}
                  className={cn(
                    "px-3 py-1.5 rounded-xl text-xs font-black whitespace-nowrap transition-all",
                    filterTier === t.id
                      ? "bg-amber-500 text-white shadow-md shadow-amber-500/30"
                      : "bg-secondary text-muted-foreground hover:text-foreground"
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {/* بطاقة رفع الصورة الشخصية الخاصة بالطفل (تكلفة 100 نجمة) */}
          <div className="relative rounded-3xl bg-gradient-to-br from-amber-500/10 via-primary/5 to-secondary border-2 border-dashed border-amber-500/40 p-4 sm:p-5 flex flex-col sm:flex-row items-center justify-between gap-4 shadow-sm hover:border-amber-500 transition-all">
            <div className="flex items-center gap-3.5 text-right w-full sm:w-auto">
              <div className="w-14 h-14 rounded-2xl bg-amber-500/20 text-amber-500 flex items-center justify-center shrink-0 border border-amber-500/30 overflow-hidden">
                {typeof profile.avatar === "string" && profile.avatar.startsWith("data:") ? (
                  <img src={profile.avatar} alt="صورتك المرفوعة" className="w-full h-full object-cover" />
                ) : (
                  <Camera className="w-7 h-7" />
                )}
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-black text-sm sm:text-base text-foreground flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-amber-500" />
                    {hasUnlockedCustomPhoto ? "صورتك الشخصية المخصصة" : "رفع صورتك أو شخصيتك الخاصة"}
                  </h3>
                  <span className="inline-flex items-center gap-1 text-[11px] font-black px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-600 dark:text-amber-300 border border-amber-500/35">
                    {hasUnlockedCustomPhoto ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-500" />
                        <span>مفتوحة — تغيير مجاني</span>
                      </>
                    ) : (
                      <>
                        <Star className="w-3 h-3 fill-amber-500 text-amber-500" />
                        <span>{CUSTOM_PHOTO_UPLOAD_COST} نجمة (مرة واحدة)</span>
                      </>
                    )}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {hasUnlockedCustomPhoto
                    ? "يمكنك اختيار صورة جديدة وتحريكها وتكبيرها (زوم) لتظهر داخل إطارك الملكي مجاناً."
                    : coins >= CUSTOM_PHOTO_UPLOAD_COST
                      ? `ارفع صورتك الحقيقية مع أداة التحريك والتكبير (تُدفع ${CUSTOM_PHOTO_UPLOAD_COST} نجمة مرة واحدة فقط).`
                      : `يتطلب فتح الميزة ${CUSTOM_PHOTO_UPLOAD_COST} نجمة — متبقي لك ${formatCoins(CUSTOM_PHOTO_UPLOAD_COST - coins)} نجمة فقط!`}
                </p>
                <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 mt-1 flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>خصوصية الطفل: تُحفظ الصورة على جهازك فقط ولا تُرفع إلى أي سيرفر إطلاقاً.</span>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto shrink-0">
              <button
                type="button"
                onClick={() => {
                  if (!hasUnlockedCustomPhoto && getCoins() < CUSTOM_PHOTO_UPLOAD_COST) {
                    toast({
                      title: `تحتاج إلى ${CUSTOM_PHOTO_UPLOAD_COST} نجمة لفتح رفع الصورة`,
                      description: `رصيدك الحالي ${formatCoins(getCoins())} نجمة — اجمع النجوم من التلاوة والألعاب أولاً.`,
                      variant: "destructive",
                    });
                    return;
                  }
                  fileInputRef.current?.click();
                }}
                className={`flex-1 sm:flex-initial px-4 py-2.5 rounded-2xl font-black text-xs sm:text-sm shadow-md active:scale-95 transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                  hasUnlockedCustomPhoto || coins >= CUSTOM_PHOTO_UPLOAD_COST
                    ? "bg-gradient-to-r from-amber-500 to-amber-600 text-stone-950 hover:brightness-105"
                    : "bg-secondary text-muted-foreground border border-border"
                }`}
              >
                {hasUnlockedCustomPhoto || coins >= CUSTOM_PHOTO_UPLOAD_COST ? <Upload className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                <span>
                  {hasUnlockedCustomPhoto
                    ? "من المعرض"
                    : coins >= CUSTOM_PHOTO_UPLOAD_COST
                      ? `معرض الصور (${CUSTOM_PHOTO_UPLOAD_COST})`
                      : `تحتاج ${CUSTOM_PHOTO_UPLOAD_COST}`}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (!hasUnlockedCustomPhoto && getCoins() < CUSTOM_PHOTO_UPLOAD_COST) {
                    toast({
                      title: `تحتاج إلى ${CUSTOM_PHOTO_UPLOAD_COST} نجمة لفتح التقاط الصورة`,
                      description: `رصيدك الحالي ${formatCoins(getCoins())} نجمة — اجمع النجوم من التلاوة والألعاب أولاً.`,
                      variant: "destructive",
                    });
                    return;
                  }
                  cameraInputRef.current?.click();
                }}
                className={`flex-1 sm:flex-initial px-4 py-2.5 rounded-2xl font-black text-xs sm:text-sm shadow-md active:scale-95 transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                  hasUnlockedCustomPhoto || coins >= CUSTOM_PHOTO_UPLOAD_COST
                    ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                    : "bg-secondary text-muted-foreground border border-border"
                }`}
              >
                <Camera className="w-4 h-4" />
                <span>التقاط بالكاميرا</span>
              </button>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleCustomPhotoUpload}
              className="hidden"
            />
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="user"
              onChange={handleCustomPhotoUpload}
              className="hidden"
            />
          </div>

          {/* نافذة تحديد وتحريك وتكبير (زوم) صورة الطفل محلياً */}
          {cropDraft && (
            <div
              className="fixed inset-0 z-[130] flex items-center justify-center bg-black/80 backdrop-blur-md p-4 animate-fade-in"
              dir="rtl"
              onClick={() => setCropDraft(null)}
            >
              <div
                className="w-full max-w-sm rounded-3xl bg-card border-2 border-amber-500/40 p-5 space-y-4 shadow-2xl animate-scale-up text-center"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-black text-foreground flex items-center gap-2">
                    <Move className="w-4 h-4 text-amber-500" />
                    <span>اضبط موضع الصورة والتكبير</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => setCropDraft(null)}
                    aria-label="إغلاق"
                    className="w-8 h-8 rounded-full bg-secondary text-muted-foreground hover:text-foreground flex items-center justify-center"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* معاينة دائرية تفاعلية بالسحب والإفلات */}
                <div className="flex flex-col items-center gap-2">
                  <div
                    className="relative w-[240px] h-[240px] rounded-full overflow-hidden border-4 border-amber-400 shadow-[0_0_30px_rgba(245,158,11,0.35)] bg-stone-900 cursor-grab active:cursor-grabbing touch-none select-none"
                    onPointerDown={(e) => {
                      e.currentTarget.setPointerCapture(e.pointerId);
                      dragStartRef.current = {
                        px: e.clientX,
                        py: e.clientY,
                        ox: cropPan.x,
                        oy: cropPan.y,
                      };
                    }}
                    onPointerMove={(e) => {
                      if (!dragStartRef.current) return;
                      const dx = e.clientX - dragStartRef.current.px;
                      const dy = e.clientY - dragStartRef.current.py;
                      const maxOffset = Math.max(80, 140 * cropZoom);
                      setCropPan({
                        x: Math.max(-maxOffset, Math.min(maxOffset, dragStartRef.current.ox + dx)),
                        y: Math.max(-maxOffset, Math.min(maxOffset, dragStartRef.current.oy + dy)),
                      });
                    }}
                    onPointerUp={() => {
                      dragStartRef.current = null;
                    }}
                    onPointerCancel={() => {
                      dragStartRef.current = null;
                    }}
                  >
                    {(() => {
                      const viewSize = 240;
                      const baseScale = Math.max(viewSize / cropDraft.imgWidth, viewSize / cropDraft.imgHeight);
                      const w = cropDraft.imgWidth * baseScale * cropZoom;
                      const h = cropDraft.imgHeight * baseScale * cropZoom;
                      return (
                        <img
                          src={cropDraft.src}
                          alt="معاينة الصورة"
                          draggable={false}
                          style={{
                            position: "absolute",
                            width: `${w}px`,
                            height: `${h}px`,
                            maxWidth: "none",
                            maxHeight: "none",
                            left: `${viewSize / 2 + cropPan.x - w / 2}px`,
                            top: `${viewSize / 2 + cropPan.y - h / 2}px`,
                          }}
                        />
                      );
                    })()}
                    <div className="pointer-events-none absolute inset-0 rounded-full ring-2 ring-inset ring-white/40" />
                  </div>
                  <p className="text-[11px] font-bold text-muted-foreground">
                    اسحب الصورة بالإصبع أو الفأرة لتوسيط الوجه داخل الدائرة
                  </p>
                </div>

                {/* شريط الزوم والتكبير */}
                <div className="p-3 rounded-2xl bg-secondary/50 border border-border/70 space-y-2">
                  <div className="flex items-center justify-between text-xs font-black text-foreground">
                    <span>التكبير (زوم)</span>
                    <span className="text-amber-600 dark:text-amber-400 font-mono">{cropZoom.toFixed(1)}×</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setCropZoom((z) => Math.max(0.8, Number((z - 0.15).toFixed(2))))}
                      className="w-8 h-8 rounded-xl bg-card border border-border flex items-center justify-center active:scale-95"
                      title="تصغير"
                    >
                      <ZoomOut className="w-4 h-4" />
                    </button>
                    <input
                      type="range"
                      min={0.8}
                      max={3}
                      step={0.05}
                      value={cropZoom}
                      onChange={(e) => setCropZoom(parseFloat(e.target.value))}
                      className="flex-1 accent-amber-500 cursor-pointer"
                    />
                    <button
                      type="button"
                      onClick={() => setCropZoom((z) => Math.min(3, Number((z + 0.15).toFixed(2))))}
                      className="w-8 h-8 rounded-xl bg-card border border-border flex items-center justify-center active:scale-95"
                      title="تكبير"
                    >
                      <ZoomIn className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCropZoom(1);
                        setCropPan({ x: 0, y: 0 });
                      }}
                      className="w-8 h-8 rounded-xl bg-card border border-border flex items-center justify-center active:scale-95"
                      title="إعادة ضبط التمركز"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleConfirmCropSave}
                    className="flex-1 py-3 rounded-2xl bg-gradient-to-l from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-black text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow-md active:scale-95 transition-all"
                  >
                    <Check className="w-4 h-4 stroke-[3]" />
                    <span>
                      {hasUnlockedCustomPhoto
                        ? "حفظ وتفعيل الصورة"
                        : `حفظ وتفعيل (${CUSTOM_PHOTO_UPLOAD_COST} نجمة)`}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCropDraft(null)}
                    className="px-4 py-3 rounded-2xl bg-secondary text-secondary-foreground font-bold text-xs sm:text-sm"
                  >
                    إلغاء
                  </button>
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredAvatars.map(item => {
              const owned = ownItem(item.id);
              const isEquipped = profile.avatar === item.value;
              const canAfford = coins >= item.cost;

              return (
                <div 
                  key={item.id} 
                  className={cn(
                    "group relative rounded-3xl bg-card border-2 p-4 flex flex-col justify-between text-center gap-3.5 transition-all duration-300 hover:shadow-xl hover:-translate-y-1",
                    isEquipped 
                      ? "border-amber-500 ring-2 ring-amber-500/50 bg-amber-500/5 shadow-md shadow-amber-500/20" 
                      : owned 
                      ? "border-border hover:border-amber-400/50" 
                      : "border-border/80 bg-card/60 hover:border-amber-400/50"
                  )}
                >
                  {/* شارة الندرة العلوية */}
                  <div className="flex items-center justify-between w-full">
                    {item.badge && (
                      <span className={cn(
                        "text-[11px] font-black px-2.5 py-0.5 rounded-full shadow-sm",
                        item.tier === "legendary" 
                          ? "bg-gradient-to-r from-amber-500 to-yellow-400 text-black font-black"
                          : item.tier === "diamond"
                          ? "bg-sky-500/20 text-sky-600 dark:text-sky-300 border border-sky-400/30"
                          : "bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-400/30"
                      )}>
                        {item.badge}
                      </span>
                    )}
                    
                    <button
                      type="button"
                      onClick={() => setPreviewItem(item)}
                      className="p-1 rounded-full text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
                      title="معاينة كبيرة"
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                  </div>

                  {/* صورة الأفاتار */}
                  <div 
                    onClick={() => buyAv(item)}
                    className="relative mx-auto w-32 h-32 sm:w-36 sm:h-36 rounded-3xl overflow-hidden p-1 transition-transform group-hover:scale-105 cursor-pointer"
                  >
                    <Avatar 
                      name={item.value} 
                      className={cn(
                        "w-full h-full rounded-3xl drop-shadow-md transition-all duration-300", 
                        !owned && "opacity-95 contrast-100"
                      )} 
                    />
                    
                    {!owned && (
                      <div className="absolute top-2 left-2 bg-black/70 text-white rounded-full p-1.5 backdrop-blur-md shadow-md">
                        <Lock className="w-4 h-4 text-amber-300" />
                      </div>
                    )}
                  </div>
                  
                  {/* بيانات الشخصية */}
                  <div className="space-y-1.5 w-full">
                    <span className="block font-black text-base text-foreground leading-snug">
                      {item.label}
                    </span>
                    
                    {item.description && (
                      <p className="text-[11px] text-muted-foreground line-clamp-2 px-1">
                        {item.description}
                      </p>
                    )}

                    {/* زر الإجراء */}
                    <div className="pt-2">
                      {isEquipped ? (
                        <span className="inline-flex items-center gap-1 text-xs font-black text-amber-600 dark:text-amber-400 bg-amber-500/15 px-3 py-1 rounded-full border border-amber-500/30 w-full justify-center">
                          <Check className="w-4 h-4" /> مُفعّل حالياً
                        </span>
                      ) : owned ? (
                        <button
                          type="button"
                          onClick={() => equipAv(item.value, item.label)}
                          className="w-full text-xs font-black text-amber-600 dark:text-amber-400 bg-amber-500/15 hover:bg-amber-500 hover:text-white px-3 py-2 rounded-2xl transition-all"
                        >
                          تفعيل هذه الشخصية
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => buyAv(item)}
                          className={cn(
                            "w-full inline-flex items-center justify-center gap-1.5 text-xs font-black px-4 py-2.5 rounded-2xl shadow-sm transition-all",
                            canAfford 
                              ? "bg-gradient-to-r from-amber-500 to-amber-600 text-white hover:brightness-110 shadow-amber-500/25 active:scale-95" 
                              : "bg-secondary text-muted-foreground hover:bg-secondary/80"
                          )}
                        >
                          <Star className="w-4 h-4 fill-amber-300 text-amber-300" />
                          <span>{formatCoins(item.cost)} نجمة</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* قسم ألوان وثيمات البطاقة */}
        <section id="colors-section" className="space-y-4 animate-fade-up scroll-mt-20">
          <div className="flex items-center justify-between">
            <h2 className="font-black text-lg sm:text-xl text-foreground flex items-center gap-2">
              <Palette className="w-5 h-5 text-indigo-500" />
              ألوان وخلفيات البطاقة الشخصية
            </h2>
            <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-500/15 px-3 py-1 rounded-full">
              ثيمات بطاقتك
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
            {SHOP_COLORS.map(item => {
              const owned = ownItem(item.id);
              const isEquipped = profile.color === item.value;

              return (
                <button
                  key={item.id}
                  onClick={() => buyCol(item)}
                  className={cn(
                    "group relative p-3 rounded-2xl border-2 flex flex-col items-center gap-2 transition-all duration-200 active:scale-95",
                    isEquipped ? "border-accent ring-2 ring-accent/50" : "border-border hover:border-accent/40 bg-card"
                  )}
                >
                  <div className={cn("w-full h-12 rounded-xl bg-gradient-to-r shadow-inner", item.value)} />
                  <span className="text-xs font-bold text-foreground truncate w-full text-center">{item.label}</span>
                  {isEquipped ? (
                    <span className="text-[10px] font-black text-emerald-600 bg-emerald-500/15 px-2 py-0.5 rounded-full">مُفعّل</span>
                  ) : owned ? (
                    <span className="text-[10px] font-bold text-accent bg-accent/15 px-2 py-0.5 rounded-full">اختيار</span>
                  ) : (
                    <span className="text-[10px] font-bold text-amber-600 bg-amber-500/15 px-2 py-0.5 rounded-full flex items-center gap-0.5">
                      <Star className="w-2.5 h-2.5 fill-current" /> {formatCoins(item.cost)}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </section>

      </div>

      {/* نافذة المعاينة الكبيرة (Preview Modal) */}
      {previewItem && (
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-in fade-in"
          onClick={() => setPreviewItem(null)}
        >
          <div 
            className="bg-card border-2 border-amber-400/40 rounded-3xl p-6 max-w-sm w-full text-center space-y-4 shadow-2xl relative"
            onClick={e => e.stopPropagation()}
          >
            <div className="w-48 h-48 mx-auto relative flex items-center justify-center">
              {previewItem.type === "frame" ? (
                <Avatar name={profile.avatar} frame={previewItem.value} className="w-full h-full drop-shadow-2xl" />
              ) : (
                <div className="w-full h-full rounded-3xl overflow-hidden ring-4 ring-amber-400/50 shadow-2xl p-1 bg-gradient-to-tr from-amber-500 to-yellow-300">
                  <Avatar name={previewItem.value} frame={profile.frame} className="w-full h-full rounded-2xl shadow-inner" />
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              {previewItem.badge && (
                <span className="inline-block bg-amber-500 text-white text-xs font-black px-3 py-0.5 rounded-full">
                  {previewItem.badge}
                </span>
              )}
              <h3 className="text-xl font-black text-foreground">{previewItem.label}</h3>
              {previewItem.description && (
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {previewItem.description}
                </p>
              )}
            </div>

            <div className="pt-2 flex flex-col gap-2">
              {ownItem(previewItem.id) ? (
                <button
                  type="button"
                  onClick={() => {
                    if (previewItem.type === "frame") {
                      equipFrm(previewItem.value, previewItem.label);
                    } else {
                      equipAv(previewItem.value, previewItem.label);
                    }
                    setPreviewItem(null);
                  }}
                  className="w-full rounded-2xl bg-amber-500 hover:bg-amber-600 text-white font-black py-3 shadow-lg transition-all"
                >
                  {previewItem.type === "frame" ? "تفعيل هذا الإطار لملفك الشخصي" : "تفعيل هذه الشخصية الآن"}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    if (previewItem.type === "frame") {
                      buyFrm(previewItem);
                    } else {
                      buyAv(previewItem);
                    }
                    setPreviewItem(null);
                  }}
                  className="w-full rounded-2xl bg-gradient-to-r from-amber-500 to-amber-600 hover:brightness-110 text-white font-black py-3 shadow-lg flex items-center justify-center gap-2 transition-all"
                >
                  <Star className="w-5 h-5 fill-amber-300 text-amber-300" />
                  <span>فتح بـ {formatCoins(previewItem.cost)} نجمة</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                className="w-full rounded-2xl bg-secondary text-secondary-foreground font-bold py-2 text-xs hover:bg-secondary/80 transition-all"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}
      <QuranLockGateModal
        isOpen={showLockGate}
        onClose={() => setShowLockGate(false)}
        targetName="المتجر"
      />
      <DailyRewardWheelModal
        isOpen={showWheelModal}
        onClose={() => setShowWheelModal(false)}
        onNavigateToAudio={() => navigate("/audio")}
      />
    </div>
  );
}
