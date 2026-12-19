import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { AlertCircle, CheckCircle2, LogIn, UserPlus } from "lucide-react";
import { signIn, signUp } from "@/services/tidbAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/hooks/use-toast";

function sanitizeNext(raw: string | null): string {
  if (!raw) return "/";
  try {
    if (!raw.startsWith("/") || raw.startsWith("//")) return "/";
    return raw;
  } catch {
    return "/";
  }
}

const ACCOUNT_BENEFITS = [
  {
    title: "حفظ دائم لتقدّم الطفل",
    text: "النجوم، السور المتقنة، والآيات المسموعة لا تضيع عند مسح الكاش أو تغيير الهاتف.",
  },
  {
    title: "مزامنة بين الأجهزة",
    text: "ادخل بنفس البريد وكلمة السر من أي هاتف أو حاسوب لمتابعة الحفظ من نفس النقطة.",
  },
  {
    title: "يعمل بدون إنترنت أيضاً",
    text: "يمكن للطفل المواصلة أوفلاين، ويُرفع التقدّم تلقائياً عند توفر الاتصال.",
  },
];

export default function Login() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = sanitizeNext(params.get("next"));
  const [mode, setMode] = useState<"sign_in" | "sign_up">("sign_in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // If already logged in, redirect.
    const token = localStorage.getItem("mushaf:tidbAuthToken:v1");
    if (token) navigate(next, { replace: true });
  }, [navigate, next]);

  function switchMode(value: "sign_in" | "sign_up") {
    setMode(value);
    setError(null);
  }

  async function submitEmail(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = mode === "sign_in" ? await signIn(email, password) : await signUp(email, password);
      if (!r.ok) throw new Error((r as { error?: string }).error || "تعذّر إكمال العملية. أعد المحاولة.");
      navigate(next, { replace: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : "تعذّر إكمال العملية. أعد المحاولة.";
      setError(message);
      toast({ title: "خطأ", description: message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <main dir="rtl" className="min-h-screen flex items-center justify-center p-4 bg-[#F5F5DC]">
      <div className="w-full max-w-sm bg-white rounded-2xl shadow-lg p-6 border border-[#D2B48C]/40">
        <h1 className="text-2xl font-bold text-center mb-1 text-[#5b4636]">
          {mode === "sign_in" ? "تسجيل الدخول" : "إنشاء حساب مجاني"}
        </h1>
        <p className="text-center text-sm text-gray-600 mb-4">
          {mode === "sign_in" ? "سجّل الدخول للاستمرار" : "بريد وكلمة سر… ويُحفظ كل تقدّم طفلك"}
        </p>

        {/* بطاقة ترحيبية: فائدة الحساب المجاني في 3 نقاط */}
        <div className="mb-4 rounded-2xl border border-[#D2B48C]/60 bg-[#FDF8EC] px-3 py-2.5">
          <p className="mb-1.5 text-[12px] font-bold text-[#5b4636]">
            مرحباً بك! لماذا تنشئ حساباً مجانياً؟
          </p>
          <ul className="grid gap-1.5">
            {ACCOUNT_BENEFITS.map((item) => (
              <li key={item.title} className="flex items-start gap-1.5 text-[11px] leading-relaxed text-[#5b4636]/90">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#a07a4f]" />
                <span>
                  <span className="font-bold">{item.title}:</span> {item.text}
                </span>
              </li>
            ))}
          </ul>
        </div>

        {/* تبويبان واضحان: دخول / إنشاء حساب */}
        <div role="tablist" aria-label="اختر الدخول أو إنشاء حساب" className="mb-4 flex gap-1 rounded-xl bg-[#F5F5DC] p-1">
          <button
            type="button"
            role="tab"
            aria-selected={mode === "sign_in"}
            onClick={() => switchMode("sign_in")}
            className={`flex flex-1 flex-col items-center justify-center gap-0.5 rounded-lg px-2 py-2 text-xs font-bold transition-all ${
              mode === "sign_in"
                ? "bg-white text-[#5b4636] shadow-sm ring-2 ring-[#D2B48C]"
                : "text-[#5b4636]/60 hover:text-[#5b4636]"
            }`}
          >
            <span className="flex items-center gap-1.5">
              <LogIn className="h-4 w-4" /> دخول
            </span>
            <span className="text-[10px] font-normal opacity-70">لديّ حساب بالفعل</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "sign_up"}
            onClick={() => switchMode("sign_up")}
            className={`flex flex-1 flex-col items-center justify-center gap-0.5 rounded-lg px-2 py-2 text-xs font-bold transition-all ${
              mode === "sign_up"
                ? "bg-white text-[#5b4636] shadow-sm ring-2 ring-[#D2B48C]"
                : "text-[#5b4636]/60 hover:text-[#5b4636]"
            }`}
          >
            <span className="flex items-center gap-1.5">
              <UserPlus className="h-4 w-4" /> إنشاء حساب
            </span>
            <span className="text-[10px] font-normal opacity-70">حساب جديد مجاني</span>
          </button>
        </div>

        <form onSubmit={submitEmail} className="space-y-3">
          <Input
            type="email"
            placeholder="البريد الإلكتروني"
            required
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setError(null);
            }}
          />
          <Input
            type="password"
            placeholder="كلمة السر (٦ أحرف على الأقل)"
            required
            minLength={6}
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              setError(null);
            }}
          />
          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-red-300/70 bg-red-50 px-3 py-2">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600" />
              <p className="text-[11px] font-bold leading-relaxed text-red-700">{error}</p>
            </div>
          )}
          <Button type="submit" disabled={busy} className="w-full bg-[#D2B48C] hover:bg-[#c1a479] text-white">
            {busy ? "جارٍ…" : mode === "sign_in" ? "دخول" : "إنشاء حساب"}
          </Button>
        </form>

        <button
          type="button"
          onClick={() => navigate(next, { replace: true })}
          className="mt-4 w-full rounded-xl border border-dashed border-[#D2B48C] px-3 py-2.5 text-center text-[#5b4636] transition-colors hover:bg-[#FDF8EC]"
        >
          <span className="block text-xs font-bold">متابعة بدون حساب الآن (حفظ على هذا الجهاز فقط)</span>
          <span className="mt-0.5 block text-[10px] text-[#5b4636]/70">
            يمكنك إنشاء الحساب لاحقاً من الإعدادات
          </span>
        </button>
      </div>
    </main>
  );
}
