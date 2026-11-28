import { Cloud, ShieldCheck, X } from "lucide-react";
import CloudAuthCard from "./CloudAuthCard";

/**
 * نافذة عرض تسجيل الدخول في اللحظة المناسبة: أول دخول لوضع وليّ الأمر،
 * وعند اختيار ملف طفل — كي لا يضيع التقدّم قبل أن يُحفظ في حساب.
 *
 * التصميم مختصر: أيقونة + سطر واحد يشرح الفائدة، ثم النموذج مباشرة.
 */
export default function CloudLoginPrompt({
  kind,
  onClose,
}: {
  kind: "parent" | "child";
  onClose: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-[130] flex items-start justify-center overflow-y-auto overscroll-contain bg-background/70 p-4 backdrop-blur-sm sm:items-center animate-fade-in"
      dir="rtl"
    >
      <div className="relative my-auto w-full max-w-sm overflow-hidden rounded-3xl border border-accent/25 bg-card shadow-soft animate-scale-up">
        <div className="relative bg-gradient-to-b from-accent/15 via-accent/5 to-transparent px-5 pb-4 pt-5 text-center">
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="absolute left-3 top-3 rounded-full bg-card/70 p-1.5 text-muted-foreground transition-colors hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>

          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-accent/15 text-accent ring-1 ring-accent/30">
            <Cloud className="h-6 w-6" />
          </span>
          <h3 className="mt-2.5 text-lg font-extrabold text-gradient-gold">تسجيل الدخول</h3>
          <p className="mt-1 text-[11px] font-bold text-muted-foreground">
            {kind === "child"
              ? "احفظ نجوم الطفل وتقدّمه على أي جهاز."
              : "احفظ تقدّم أطفالك على أي جهاز."}
          </p>
        </div>

        <div className="px-4 pb-4">
          <CloudAuthCard note="" onSignedIn={() => onClose()} />

          <div className="mt-2.5 flex items-center justify-center gap-1.5 text-[10px] font-bold text-muted-foreground">
            <ShieldCheck className="h-3.5 w-3.5 text-accent" />
            <span>بياناتك في حسابك الخاص فقط</span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="mt-2 w-full rounded-2xl py-2 text-xs font-bold text-muted-foreground transition-colors hover:text-foreground"
          >
            المتابعة بدون حساب
          </button>
        </div>
      </div>
    </div>
  );
}
