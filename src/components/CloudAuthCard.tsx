import { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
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
  note = "سجّل بحسابك ليُحفظ تقدّم الأطفال في السحابة ويُستعاد على أي جهاز.",
}: {
  onSignedIn?: (email: string) => void;
  note?: string;
}) {
  const [mode, setMode] = useState<Mode>("up");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState<Mode | null>(null);
  const [askPin, setAskPin] = useState<Mode | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pinRequired = hasKidsPin();

  /** رسالة فشل موحّدة (tsconfig بلا strict، فلا يعمل تضييق الاتحاد على !result.ok). */
  const errorOf = (result: { ok: true } | { ok: false; error: string }): string =>
    "error" in result ? result.error : "تعذّر إتمام العملية — أعد المحاولة.";

  const finish = async (m: Mode, usedEmail: string) => {
    setPassword("");
    setError(null);
    const user = await getCloudUser();
    toast({
      title: m === "in" ? "تم تسجيل الدخول" : "أُنشئ الحساب",
      description: user?.email ?? usedEmail,
    });
    onSignedIn?.(user?.email ?? usedEmail);
  };

  const run = async (m: Mode) => {
    const mail = email.trim();
    setBusy(m);
    setError(null);

    if (m === "in") {
      const result = await signInCloud(mail, password);
      setBusy(null);
      if (!result.ok) {
        setError(errorOf(result));
        return;
      }
      await finish("in", mail);
      return;
    }

    const result = await signUpCloud(mail, password);
    if (!result.ok) {
      setBusy(null);
      setError(errorOf(result));
      return;
    }

    if (result.value.needsConfirm) {
      // الخادم يطلب تأكيد البريد؛ نحاول الدخول فوراً (ينجح إن كان التأكيد معطّلاً فعلياً).
      const retry = await signInCloud(mail, password);
      setBusy(null);
      if (retry.ok) {
        await finish("up", mail);
        return;
      }
      setError(
        "أُنشئ الحساب، لكن خادم Supabase يطلب تأكيد البريد قبل السماح بالدخول. أوقف «Confirm email» في Authentication ← Sign In / Providers ← Email، يصبح الدخول مباشراً بلا أي رمز.",
      );
      return;
    }

    setBusy(null);
    await finish("up", mail);
  };

  const submit = (m: Mode) => {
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

  const tab = (value: Mode, label: string, Icon: typeof LogIn) => (
    <button
      type="button"
      onClick={() => {
        setMode(value);
        setError(null);
      }}
      aria-pressed={mode === value}
      className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl px-2 py-2.5 text-xs font-extrabold transition-all ${
        mode === value
          ? "bg-card text-accent shadow-sm ring-1 ring-accent/40"
          : "text-muted-foreground active:scale-[0.98]"
      }`}
    >
      <Icon className="h-4 w-4" /> {label}
    </button>
  );

  return (
    <div className="space-y-3 rounded-2xl border border-accent/30 bg-gradient-to-b from-accent/10 via-card to-card p-3.5 shadow-soft">
      <p className="text-[11px] leading-relaxed text-muted-foreground">{note}</p>

      <div className="flex gap-1 rounded-2xl bg-secondary/70 p-1">
        {tab("up", "إنشاء حساب", UserPlus)}
        {tab("in", "تسجيل الدخول", LogIn)}
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          submit(mode);
        }}
        className="space-y-2.5"
      >
        <label className="flex items-center gap-2 rounded-xl border border-border bg-background px-3 py-2.5 focus-within:border-accent focus-within:ring-1 focus-within:ring-accent/40">
          <Mail className="h-4 w-4 shrink-0 text-accent" />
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
            className="w-full bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
          />
        </label>

        <label className="flex items-center gap-2 rounded-xl border border-border bg-background px-3 py-2.5 focus-within:border-accent focus-within:ring-1 focus-within:ring-accent/40">
          <ShieldCheck className="h-4 w-4 shrink-0 text-accent" />
          <input
            type="password"
            value={password}
            onChange={(event) => {
              setPassword(event.target.value);
              setError(null);
            }}
            placeholder="كلمة السر (٦ أحرف على الأقل)"
            autoComplete={mode === "in" ? "current-password" : "new-password"}
            className="w-full bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
          />
        </label>

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/10 p-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
            <p className="text-[11px] font-bold leading-relaxed text-destructive">{error}</p>
          </div>
        )}

        <button
          type="submit"
          disabled={busy !== null}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 py-3.5 text-sm font-extrabold text-accent-foreground shadow-sm disabled:opacity-50 active:scale-[0.99]"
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

      <div className="flex items-start gap-1.5 rounded-xl bg-secondary/60 p-2">
        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" />
        <p className="text-[10px] leading-relaxed text-muted-foreground">
          دخول مباشر بلا رمز بريد: البريد وكلمة السر فقط
          {pinRequired ? "، ويُطلب رمز وليّ الأمر أولاً" : ""}.
        </p>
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
