import { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Cloud,
  Eye,
  EyeOff,
  LogIn,
  Loader2,
  Mail,
  ShieldCheck,
  UserPlus,
} from "lucide-react";
import { getCloudUser, signInCloud, signUpCloud } from "../data/cloudBackup";
import { hasKidsPin } from "../data/kidsLock";
import { toast } from "../hooks/use-toast";
import PinModal from "./PinModal";

type Mode = "in" | "up";

/**
 * نموذج الدخول/إنشاء الحساب للنسخة السحابية — مباشر بالبريد وكلمة السر، بلا رمز بريد.
 *
 * ترتيب الخطوات: رمز وليّ الأمر (إن وُجد) ← ثم طلب واحد إلى Supabase للدخول أو
 * لإنشاء الحساب. لا يُرسَل أي رمز إلى البريد ولا يُنتظر تحقق منه.
 */
export default function CloudAuthCard({
  onSignedIn,
  onSkip,
  note = "سجّل ليُحفظ تقدّمك في السحابة ويُستعاد على أي جهاز.",
}: {
  onSignedIn?: (email: string) => void;
  /** متابعة بدون حساب — الحفظ على هذا الجهاز فقط */
  onSkip?: () => void;
  note?: string;
}) {
  const [mode, setMode] = useState<Mode>("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState<Mode | null>(null);
  const [askPin, setAskPin] = useState<Mode | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [doneEmail, setDoneEmail] = useState<string | null>(null);
  const pinRequired = hasKidsPin();

  /** رسالة فشل موحّدة (tsconfig بلا strict، فلا يعمل تضييق الاتحاد على !result.ok). */
  const errorOf = (result: { ok: true } | { ok: false; error: string }): string =>
    "error" in result ? result.error : "تعذّر إتمام العملية — أعد المحاولة.";

  const finish = async (m: Mode, usedEmail: string) => {
    setPassword("");
    setShowPassword(false);
    setError(null);
    let email = usedEmail;
    try {
      const user = await getCloudUser();
      email = user?.email ?? usedEmail;
    } catch {
      /* استخدم البريد المُدخل إن تعذّرت قراءة بيانات المستخدم */
    }
    setDoneEmail(email);
    toast({
      title: m === "in" ? "تم تسجيل الدخول" : "أُنشئ الحساب",
      description: email,
    });
    onSignedIn?.(email);
  };

  const run = async (m: Mode) => {
    const mail = email.trim();
    setBusy(m);
    setError(null);

    try {
      if (m === "in") {
        const result = await signInCloud(mail, password);
        if (!result.ok) {
          setError(errorOf(result));
          return;
        }
        await finish("in", mail);
        return;
      }

      const result = await signUpCloud(mail, password);
      if (!result.ok) {
        setError(errorOf(result));
        return;
      }

      if (result.value.needsConfirm) {
        // الخادم يطلب تأكيد البريد؛ نحاول الدخول فوراً (ينجح إن كان التأكيد معطّلاً فعلياً).
        const retry = await signInCloud(mail, password);
        if (retry.ok) {
          await finish("up", mail);
          return;
        }
        setError("أُنشئ الحساب. افتح رسالة التأكيد في بريدك ثم اضغط «تسجيل الدخول».");
        return;
      }

      await finish("up", mail);
    } catch {
      // أي خطأ غير متوقع (شبكة/خادم) يظهر برسالة عربية ولا يُبقي الزر معلّقاً
      setError("تعذّر الاتصال بالخادم — تحقق من الإنترنت وأعد المحاولة.");
    } finally {
      setBusy(null);
    }
  };

  const submit = (m: Mode) => {
    if (busy) return;
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setError("اكتب بريداً إلكترونياً صحيحاً.");
      return;
    }
    if (password.length < 6) {
      setError("كلمة السر ٦ أحرف على الأقل.");
      return;
    }
    // رمز وليّ الأمر أولاً (إن وُجد) لحماية الحساب من الأطفال.
    if (pinRequired) {
      setAskPin(m);
      return;
    }
    void run(m);
  };

  const tab = (value: Mode, label: string, hint: string, Icon: typeof LogIn) => (
    <button
      type="button"
      role="tab"
      aria-selected={mode === value}
      onClick={() => {
        setMode(value);
        setError(null);
      }}
      className={`flex flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-2 text-xs font-extrabold transition-all ${
        mode === value
          ? value === "up"
            ? "bg-white text-amber-800 shadow-sm ring-2 ring-amber-500/50 dark:bg-stone-800 dark:text-amber-300"
            : "bg-white text-emerald-800 shadow-sm ring-2 ring-emerald-600/40 dark:bg-stone-800 dark:text-emerald-300"
          : "text-emerald-900/55 hover:text-emerald-900 dark:text-stone-400 dark:hover:text-stone-200"
      }`}
    >
      <span className="flex items-center gap-1.5">
        <Icon className="h-4 w-4" /> {label}
      </span>
      <span className={`text-[9.5px] font-bold ${mode === value ? "opacity-75" : "opacity-60"}`}>{hint}</span>
    </button>
  );

  const field =
    "flex items-center gap-2.5 rounded-2xl border border-emerald-700/15 bg-white px-3.5 py-3 transition-colors focus-within:border-emerald-600 focus-within:ring-2 focus-within:ring-emerald-500/20 dark:border-stone-700 dark:bg-stone-900";

  // «إنشاء حساب» له هويّة دافئة (عسليّة) مختلفة عن الدخول، وبنفس ألوان التطبيق.
  const signUp = mode === "up" && !doneEmail;

  return (
    <div
      className={`overflow-hidden rounded-3xl border shadow-[0_10px_30px_-16px_rgba(4,120,87,0.45)] transition-colors ${
        signUp
          ? "border-amber-500/35 bg-[#fffdf6] dark:border-amber-400/25 dark:bg-stone-950"
          : "border-emerald-700/20 bg-white dark:border-stone-700 dark:bg-stone-950"
      }`}
    >
      {/* ترويسة زمردية للدخول / عسليّة دافئة للحساب الجديد */}
      <div
        className={`relative overflow-hidden px-4 pb-4 pt-4 text-white transition-colors ${
          signUp
            ? "bg-[linear-gradient(100deg,#0f766e_0%,#15803d_22%,#ca8a04_62%,#f59e0b_100%)]"
            : "bg-gradient-to-l from-emerald-800 via-teal-700 to-emerald-600"
        }`}
      >
        <span className="pointer-events-none absolute -left-8 -top-10 h-24 w-24 rounded-full bg-white/10" />
        <span className="pointer-events-none absolute -bottom-12 right-6 h-24 w-24 rounded-full bg-white/5" />

        <div className="relative flex items-center gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-white/15 ring-1 ring-white/30">
            {doneEmail ? <CheckCircle2 className="h-5 w-5" /> : <Cloud className="h-5 w-5" />}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-black leading-tight">
              {doneEmail ? "حسابك متصل" : signUp ? "حساب جديد في دقيقة" : "حسابك السحابي"}
            </p>
            <p className={`mt-0.5 truncate text-[11px] font-bold ${signUp ? "text-amber-50/95" : "text-emerald-50/90"}`}>
              {doneEmail
                ? doneEmail
                : signUp
                  ? "بريد وكلمة سر… ويُحفظ كل تقدّم أطفالك"
                  : "تقدّم أطفالك محفوظ ومُستعاد على أي جهاز"}
            </p>
          </div>
          <span className="shrink-0 rounded-full bg-white/15 px-2 py-1 text-[10px] font-black ring-1 ring-white/20">
            {signUp ? "مجاني" : "مزامنة فورية"}
          </span>
        </div>
      </div>

      <div className="space-y-3 p-3.5">
        {doneEmail ? (
          <div className="flex items-start gap-2 rounded-2xl border border-emerald-600/25 bg-emerald-50 px-3 py-2.5 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <p className="text-[11px] font-bold leading-relaxed">
              تم تسجيل الدخول بنجاح. أي تغيير في التقدّم سيُرفع تلقائياً إلى حسابك.
            </p>
          </div>
        ) : (
          <>
            {note ? (
              <p className="px-0.5 text-[11px] leading-relaxed text-stone-500 dark:text-stone-400">{note}</p>
            ) : null}

            {/* بطاقة ترحيبية لأول مرة: فائدة الحساب المجاني في 3 نقاط */}
            <div className="rounded-2xl border border-emerald-700/15 bg-emerald-50/70 px-3 py-2.5 dark:border-stone-700 dark:bg-stone-900/60">
              <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-black text-emerald-900 dark:text-emerald-200">
                <Cloud className="h-3.5 w-3.5 text-emerald-600" /> مرحباً بك! لماذا تنشئ حساباً مجانياً؟
              </p>
              <ul className="grid gap-1.5">
                {[
                  { title: "حفظ دائم لتقدّم الطفل", text: "النجوم، السور المتقنة، والآيات المسموعة لا تضيع عند مسح الكاش أو تغيير الهاتف." },
                  { title: "مزامنة بين الأجهزة", text: "ادخل بنفس البريد وكلمة السر من أي هاتف أو حاسوب لمتابعة الحفظ من نفس النقطة." },
                  { title: "يعمل بدون إنترنت أيضاً", text: "يمكن للطفل المواصلة أوفلاين، ويُرفع التقدّم تلقائياً عند توفر الاتصال." },
                ].map((item) => (
                  <li key={item.title} className="flex items-start gap-1.5 text-[10.5px] leading-relaxed text-emerald-900/85 dark:text-emerald-100/85">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    <span><span className="font-black">{item.title}:</span> {item.text}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div
              role="tablist"
              aria-label="اختر الدخول أو إنشاء حساب"
              className={`flex gap-1 rounded-2xl p-1 transition-colors ${
                signUp ? "bg-amber-100/70 dark:bg-stone-900" : "bg-emerald-50 dark:bg-stone-900"
              }`}
            >
              {tab("in", "تسجيل الدخول", "لديّ حساب بالفعل", LogIn)}
              {tab("up", "إنشاء حساب", "حساب جديد مجاني", UserPlus)}
            </div>

            <form
              onSubmit={(event) => {
                event.preventDefault();
                submit(mode);
              }}
              className="space-y-2.5"
            >
              <label className={field}>
                <Mail className="h-4 w-4 shrink-0 text-emerald-600" />
                <input
                  type="email"
                  value={email}
                  onChange={(event) => {
                    setEmail(event.target.value);
                    setError(null);
                  }}
                  placeholder="البريد الإلكتروني"
                  dir="ltr"
                  autoComplete="email"
                  inputMode="email"
                  enterKeyHint="next"
                  className="w-full bg-transparent text-sm text-stone-900 outline-none placeholder:text-stone-400 dark:text-stone-100"
                />
              </label>

              <label className={field}>
                <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" />
                <input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    setError(null);
                  }}
                  placeholder="كلمة السر"
                  autoComplete={mode === "in" ? "current-password" : "new-password"}
                  enterKeyHint="go"
                  className="w-full bg-transparent text-sm text-stone-900 outline-none placeholder:text-stone-400 dark:text-stone-100"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "إخفاء كلمة السر" : "إظهار كلمة السر"}
                  title={showPassword ? "إخفاء كلمة السر" : "إظهار كلمة السر"}
                  className="shrink-0 rounded-lg p-1 text-stone-400 transition-colors hover:text-emerald-700"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </label>

              {error && (
                <div className="flex items-start gap-2 rounded-xl border border-red-300/70 bg-red-50 px-3 py-2 dark:border-red-500/30 dark:bg-red-500/10">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600 dark:text-red-400" />
                  <p className="text-[11px] font-bold leading-relaxed text-red-700 dark:text-red-300">{error}</p>
                </div>
              )}

              <button
                type="submit"
                disabled={busy !== null}
                className={`flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-l py-3.5 text-sm font-black shadow-md transition-all active:scale-[0.99] disabled:opacity-60 disabled:active:scale-100 ${
                  signUp
                    ? "from-amber-500 to-amber-400 text-amber-950 shadow-amber-600/25 dark:from-amber-400 dark:to-amber-300"
                    : "from-emerald-700 to-teal-600 text-white shadow-emerald-700/20 dark:from-emerald-600 dark:to-teal-500"
                }`}
              >
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : mode === "in" ? (
                  <LogIn className="h-4 w-4" />
                ) : (
                  <UserPlus className="h-4 w-4" />
                )}
                {busy === "in" ? "جارٍ الدخول…" : busy === "up" ? "جارٍ إنشاء الحساب…" : mode === "in" ? "دخول" : "إنشاء الحساب"}
              </button>
            </form>

            <p className="flex items-start gap-1.5 px-0.5 text-[10px] leading-relaxed text-stone-500 dark:text-stone-400">
              <ShieldCheck className="mt-0.5 h-3 shrink-0 text-emerald-600" />
              <span>
                {mode === "in"
                  ? "اكتب نفس البريد وكلمة السر التي استخدمتها عند إنشاء الحساب."
                  : "كلمة السر ٦ أحرف على الأقل. احفظها لتدخل بها من أي جهاز."}
              </span>
            </p>

            {onSkip && (
              <button
                type="button"
                onClick={onSkip}
                className="w-full rounded-2xl border border-dashed border-stone-300 bg-white px-3 py-2.5 text-center transition-colors hover:border-emerald-500/50 dark:border-stone-700 dark:bg-stone-900"
              >
                <span className="block text-xs font-extrabold text-stone-700 dark:text-stone-200">متابعة بدون حساب الآن</span>
                <span className="mt-0.5 block text-[10px] font-bold text-stone-500 dark:text-stone-400">
                  حفظ على هذا الجهاز فقط — يمكنك إنشاء الحساب لاحقاً من الإعدادات
                </span>
              </button>
            )}
          </>
        )}
      </div>

      {askPin && (
        <PinModal
          mode="verify"
          title="رمز وليّ الأمر لحماية الحساب"
          onSuccess={() => {
            const pending = askPin;
            setAskPin(null);
            void run(pending);
          }}
          onCancel={() => setAskPin(null)}
        />
      )}
    </div>
  );
}
