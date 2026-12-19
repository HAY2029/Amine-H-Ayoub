import { useMemo } from "react";
import { Smartphone, Apple, Check, LayoutGrid, Sparkles, X } from "lucide-react";
import ModalLayer from "./ui/ModalLayer";
import { WIDGET_STYLES, WIDGET_SIZES, getWidgetStyle, getWidgetSize } from "@/utils/widget";
import { markWidgetPromptSeen } from "@/utils/onboarding";

interface WidgetPromptProps {
  isOpen: boolean;
  onClose: () => void;
}

/** طلب تفعيل الودجت على الهاتف — يظهر أول مرة وعند طلبه من الإعدادات. */
export default function WidgetPrompt({ isOpen, onClose }: WidgetPromptProps) {
  const styleId = useMemo(() => getWidgetStyle(), []);
  const sizeId = useMemo(() => getWidgetSize(), []);
  const style = WIDGET_STYLES.find((s) => s.id === styleId) ?? WIDGET_STYLES[0];
  const size = WIDGET_SIZES.find((s) => s.id === sizeId) ?? WIDGET_SIZES[0];

  if (!isOpen) return null;

  const close = () => {
    markWidgetPromptSeen();
    onClose();
  };

  const openPreview = () => {
    markWidgetPromptSeen();
    window.location.hash = "#/widget";
    onClose();
  };

  return (
    <ModalLayer>
      <div
        dir="rtl"
        role="dialog"
        aria-modal="true"
        aria-label="تفعيل الودجت على الهاتف"
        className="fixed inset-0 z-[125] flex items-center justify-center overflow-y-auto bg-black/75 p-4 backdrop-blur-md"
        onClick={(e) => {
          if (e.target === e.currentTarget) close();
        }}
      >
        <div className="relative w-full max-w-md overflow-hidden rounded-3xl border-2 border-amber-400/40 bg-card p-5 shadow-2xl">
          <button
            type="button"
            onClick={close}
            aria-label="إغلاق"
            className="absolute left-4 top-4 flex h-9 w-9 items-center justify-center rounded-xl bg-secondary text-muted-foreground hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>

          <div className="flex items-center gap-3 pl-10">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400 to-amber-600 text-stone-950 shadow-md">
              <LayoutGrid className="h-6 w-6" />
            </span>
            <div>
              <h2 className="text-lg font-black text-foreground">فعّل الودجت على هاتفك</h2>
              <p className="text-[11px] font-bold text-muted-foreground">ودجت قرآني أنيق على الشاشة الرئيسية</p>
            </div>
          </div>

          {/* معاينة مصغّرة للشكل المختار */}
          <div className="mt-4 flex justify-center">
            <div
              className={`flex flex-col items-center justify-center bg-gradient-to-b ${style.bg} p-4 text-center text-white shadow-lg`}
              style={{ aspectRatio: `${size.cols} / ${size.rows}`, width: 150 }}
            >
              <Sparkles className={`h-4 w-4 ${style.accent}`} />
              <p className="mt-1 text-[11px] font-black leading-relaxed text-amber-50">آية اليوم</p>
              <p className="mt-1 text-[9px] font-bold opacity-80">{size.cols}×{size.rows}</p>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-6 gap-1.5">
            {WIDGET_STYLES.map((s) => (
              <div
                key={s.id}
                title={s.label}
                className={`h-7 rounded-lg bg-gradient-to-br ${s.bg} ${s.id === style.id ? "ring-2 ring-amber-400" : "opacity-70"}`}
              />
            ))}
          </div>
          <p className="mt-1.5 text-center text-[10px] font-bold text-muted-foreground">
            6 أشكال وأحجام متعددة: 3×3، 4×3، 3×4، 4×4، 4×2، 5×3
          </p>

          <div className="mt-4 space-y-2 rounded-2xl border border-border/70 bg-secondary/40 p-3 text-[11px] font-bold leading-relaxed text-foreground/85">
            <p className="flex items-start gap-2">
              <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
              <span>أندرويد: اضغط مطولاً على الشاشة الرئيسية ← «الودجت» ← اختر «آية اليوم» أو «ذكر اليوم».</span>
            </p>
            <p className="flex items-start gap-2">
              <Apple className="mt-0.5 h-4 w-4 shrink-0 text-foreground" />
              <span>آيفون / آيباد: اضغط مطولاً على الشاشة الرئيسية ← زر + ← اختر ودجت «مصحف أيوب أمين».</span>
            </p>
            <p className="flex items-start gap-2">
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
              <span>يمكنك تغيير الشكل والحجم في أي وقت من الإعدادات ← الودجت.</span>
            </p>
          </div>

          <div className="mt-4 flex gap-2">
            <button
              type="button"
              onClick={openPreview}
              className="flex-1 rounded-2xl bg-gradient-to-l from-amber-500 to-amber-400 px-3 py-3 text-sm font-black text-stone-950 shadow-md active:scale-[0.98]"
            >
              معاينة الودجت
            </button>
            <button
              type="button"
              onClick={close}
              className="rounded-2xl border border-border bg-secondary px-4 py-3 text-sm font-black text-foreground active:scale-[0.98]"
            >
              حسناً
            </button>
          </div>
        </div>
      </div>
    </ModalLayer>
  );
}
