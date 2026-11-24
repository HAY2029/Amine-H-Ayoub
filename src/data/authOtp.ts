/**
 * طلب رمز الدخول بالبريد والتحقق منه عبر دالة Supabase Edge Function «auth-otp».
 * الإرسال يتم من الخادم بمفتاح Resend هناك، فلا يحتاج جهاز المستخدم أي مفتاح.
 */
import { hasValidSupabaseKey } from "../lib/supabaseEnv";

export type OtpPurpose = "signin" | "signup";
export type OtpResult = { ok: true } | { ok: false; error: string };

async function call(body: Record<string, unknown>): Promise<OtpResult> {
  if (!hasValidSupabaseKey()) return { ok: false, error: "السحابة غير مهيّأة في هذه النسخة." };
  try {
    const { supabase } = await import("../lib/supabase");
    const { data, error } = await supabase.functions.invoke("auth-otp", { body });
    if (error) return { ok: false, error: "تعذّر الاتصال بخدمة البريد — تحقّق من الإنترنت." };
    const message = (data as { error?: string } | null)?.error;
    if (message) return { ok: false, error: message };
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

/** يرسل رمزاً من ٦ أرقام إلى البريد. */
export const sendLoginCode = (email: string, purpose: OtpPurpose): Promise<OtpResult> =>
  call({ action: "send", email: email.trim(), purpose });

/** يتحقق من الرمز المُرسَل (يُستهلك مرة واحدة). */
export const verifyLoginCode = (email: string, code: string): Promise<OtpResult> =>
  call({ action: "verify", email: email.trim(), code: code.replace(/\D/g, "") });
