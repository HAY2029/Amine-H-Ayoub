import { useNavigate } from "react-router-dom";
import { Baby, Lock, Sparkles, Headphones, Users, ArrowLeft } from "lucide-react";

/**
 * بوابة حساب الطفل: تمنع فتح الألعاب أو إعدادات وليّ الأمر قبل تسجيل
 * حساب طفل واحد على الأقل، وتوجّه لإنشائه بدل ما تسيب المستخدم في طريق مسدود.
 */
export default function ChildProfileGate({ routeLabel }: { routeLabel?: string }) {
  const navigate = useNavigate();

  return (
    <div
      className="min-h-screen page-nour text-foreground flex items-center justify-center p-4"
      dir="rtl"
    >
      <div className="relative w-full max-w-md overflow-hidden rounded-[1.8rem] border-2 border-amber-500/40 bg-card p-6 text-center shadow-[0_18px_50px_-20px_rgba(0,0,0,0.45)] animate-fade-up">
        <span
          aria-hidden
          className="pointer-events-none absolute -top-16 -left-10 h-40 w-40 rounded-full bg-amber-400/20 blur-3xl"
        />
        <span
          aria-hidden
          className="pointer-events-none absolute -bottom-16 -right-10 h-40 w-40 rounded-full bg-emerald-400/15 blur-3xl"
        />

        <div className="relative mx-auto mb-4 flex h-20 w-20 items-center justify-center rounded-3xl bg-gradient-to-br from-amber-500 to-orange-600 text-white shadow-lg">
          <Baby className="h-10 w-10" strokeWidth={2.2} />
          <span className="absolute -bottom-2 -right-2 flex h-8 w-8 items-center justify-center rounded-full bg-stone-950 text-amber-300 ring-2 ring-card">
            <Lock className="h-4 w-4" />
          </span>
        </div>

        <h1 className="relative text-xl font-black text-foreground sm:text-2xl">
          سجّل حساب طفل أولاً
        </h1>
        <p className="relative mt-2 text-[13px] font-bold leading-relaxed text-muted-foreground">
          {routeLabel ? `«${routeLabel}» ` : "هذا القسم "}
          لا يفتح إلا بعد تسجيل حساب طفل واحد على الأقل، حتى تبقى التجربة مخصّصة ومتابَعة
          من أول يوم.
        </p>

        <div className="relative mt-4 rounded-2xl border border-border/60 bg-secondary/40 p-3 text-right text-[11.5px] font-bold leading-relaxed text-muted-foreground">
          <span className="mb-1 flex items-center gap-1.5 text-foreground">
            <Sparkles className="h-3.5 w-3.5 text-amber-500" />
            بعده تُفتح لك:
          </span>
          <ul className="list-disc space-y-1 pr-4">
            <li>مملكة الألعاب والتحديات والمتجر بالنجوم.</li>
            <li>إعدادات وليّ الأمر كاملة (الأوقات، الورد، الحماية، النسخ الاحتياطي).</li>
          </ul>
        </div>

        <div className="relative mt-5 flex flex-col gap-2">
          <button
            type="button"
            onClick={() => navigate("/parent")}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-l from-amber-500 to-amber-400 px-4 py-3 text-sm font-black text-stone-950 shadow-md transition-all hover:brightness-105 active:scale-[0.99]"
          >
            <Baby className="h-4 w-4" />
            تسجيل حساب طفل الآن
            <ArrowLeft className="h-4 w-4" />
          </button>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => navigate("/profiles")}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-2xl border border-border/70 bg-card px-3 py-2.5 text-xs font-black text-foreground transition-all hover:border-accent/40 active:scale-[0.99]"
            >
              <Users className="h-4 w-4 text-accent" />
              ملفات الأطفال
            </button>
            <button
              type="button"
              onClick={() => navigate("/audio")}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-2xl border border-border/70 bg-card px-3 py-2.5 text-xs font-black text-foreground transition-all hover:border-accent/40 active:scale-[0.99]"
            >
              <Headphones className="h-4 w-4 text-emerald-500" />
              الرجوع للتلاوات
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
