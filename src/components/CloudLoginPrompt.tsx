import { Cloud, X } from "lucide-react";
import CloudAuthCard from "./CloudAuthCard";

/**
 * نافذة عرض تسجيل الدخول في اللحظة المناسبة: أول دخول لوضع وليّ الأمر،
 * وعند اختيار ملف طفل — كي لا يضيع التقدّم قبل أن يُحفظ في حساب.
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
      <div className="relative my-auto w-full max-w-sm space-y-3.5 rounded-3xl border border-accent/35 bg-card p-5 shadow-soft animate-scale-up">
        <button
          type="button"
          onClick={onClose}
          aria-label="إغلاق"
          className="absolute left-3 top-3 rounded-lg p-1 text-muted-foreground hover:text-foreground"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="space-y-1.5 text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-accent/15 text-accent ring-1 ring-accent/30">
            <Cloud className="h-7 w-7" />
          </span>
          <h3 className="font-extrabold text-lg text-gradient-gold">احفظ التقدّم في حسابك</h3>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {kind === "child"
              ? "اخترت ملف الطفل — سجّل حساباً ليُحفظ النجوم والآيات المسموعة والشارات، وتُستعاد على أي جهاز."
              : "سجّل حسابك ليُحفظ تقدّم أطفالك في السحابة ويُستعاد على أي جهاز بدل أن يبقى على هذا الجهاز وحده."}
          </p>
        </div>

        <CloudAuthCard note="الدخول مباشر من هنا — بالبريد وكلمة السر، أو أنشئ حساباً جديداً." onSignedIn={() => onClose()} />

        <button
          type="button"
          onClick={onClose}
          className="w-full rounded-2xl border border-border bg-secondary p-2.5 text-sm font-bold text-muted-foreground hover:brightness-95"
        >
          لاحقاً
        </button>
      </div>
    </div>
  );
}
