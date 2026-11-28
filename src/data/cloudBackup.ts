/**
 * حساب المستخدم + النسخة الاحتياطية على الإنترنت.
 *
 * يعتمد على Supabase (نفس مشروع التزامن المستخدم في التطبيق) وعلى جدول `store`
 * الموجود أصلاً، فتُحفظ نسخة التقدّم تحت مفتاح يخصّ حساب المستخدم:
 *   mushaf:cloudBackup:v1:<user-id>
 * وبذلك تنتقل النسخة بين الأجهزة بمجرّد تسجيل الدخول، بدل ملف يُنقل يدوياً.
 */
import {
  buildKidsBackup,
  parseKidsBackup,
  summarizeBackupEntries,
  type KidsBackupFile,
  type KidsBackupSummary,
} from "./kidsBackup";
import { hasValidSupabaseKey } from "../lib/supabaseEnv";

const keyFor = (uid: string) => `mushaf:cloudBackup:v1:${uid}`;

export interface CloudUser {
  id: string;
  email: string;
}

export type CloudResult<T = null> = { ok: true; value: T } | { ok: false; error: string };

/** هل السحابة مهيّأة في هذه النسخة من التطبيق؟ */
export const cloudAvailable = (): boolean => hasValidSupabaseKey();

const client = async () => (await import("../lib/supabase")).supabase;

/** رسالة عربية مفهومة لأخطاء المصادقة الشائعة. */
function arabicAuthError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("invalid login credentials")) return "البريد أو كلمة السر غير صحيحة.";
  if (m.includes("email not confirmed")) return "لم تُؤكَّد رسالة البريد بعد — افتح رابط التأكيد ثم أعد المحاولة.";
  if (m.includes("already registered") || m.includes("already been registered")) return "هذا البريد مسجّل بالفعل — استخدم «دخول».";
  if (m.includes("password should be at least")) return "كلمة السر قصيرة — ٦ أحرف على الأقل.";
  if (m.includes("rate limit") || m.includes("too many")) return "محاولات كثيرة — انتظر قليلاً ثم أعد المحاولة.";
  if (m.includes("failed to fetch") || m.includes("network")) return "تعذّر الاتصال بالإنترنت.";
  return message;
}

export async function getCloudUser(): Promise<CloudUser | null> {
  if (!cloudAvailable()) return null;
  try {
    const supabase = await client();
    const { data } = await supabase.auth.getUser();
    const user = data?.user;
    return user ? { id: user.id, email: user.email ?? "" } : null;
  } catch {
    return null;
  }
}

export async function signInCloud(email: string, password: string): Promise<CloudResult> {
  if (!cloudAvailable()) return { ok: false, error: "السحابة غير مهيّأة في هذه النسخة." };
  try {
    const supabase = await client();
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) return { ok: false, error: arabicAuthError(error.message) };
    return { ok: true, value: null };
  } catch (error) {
    return { ok: false, error: arabicAuthError(error instanceof Error ? error.message : String(error)) };
  }
}

/** ينشئ حساباً جديداً. عند تفعيل تأكيد البريد لا تكون هناك جلسة قبل التأكيد. */
export async function signUpCloud(
  email: string,
  password: string,
): Promise<CloudResult<{ needsConfirm: boolean }>> {
  if (!cloudAvailable()) return { ok: false, error: "السحابة غير مهيّأة في هذه النسخة." };
  try {
    const supabase = await client();
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: { emailRedirectTo: `${window.location.origin}/settings` },
    });
    if (error) return { ok: false, error: arabicAuthError(error.message) };
    return { ok: true, value: { needsConfirm: !data?.session } };
  } catch (error) {
    return { ok: false, error: arabicAuthError(error instanceof Error ? error.message : String(error)) };
  }
}

export async function signOutCloud(): Promise<void> {
  if (!cloudAvailable()) return;
  try {
    const supabase = await client();
    await supabase.auth.signOut();
  } catch {
    /* ignore */
  }
}

export interface CloudBackupMeta {
  savedAt: string;
  email: string;
  summary: KidsBackupSummary;
}

/** يرفع نسخة التقدّم الحالية إلى حساب المستخدم ويستبدل النسخة السابقة. */
export async function saveCloudBackup(): Promise<CloudResult<{ savedAt: string }>> {
  const user = await getCloudUser();
  if (!user) return { ok: false, error: "سجّل الدخول بحسابك أولاً." };

  try {
    const file = buildKidsBackup();
    const savedAt = new Date().toISOString();
    const meta: CloudBackupMeta = {
      savedAt,
      email: user.email,
      summary: summarizeBackupEntries(file.entries),
    };
    const supabase = await client();
    const { error } = await supabase
      .from("store")
      .upsert({ key: keyFor(user.id), value: { file, meta } });
    if (error) {
      return {
        ok: false,
        error: error.message.includes("duplicate")
          ? "تعذّر تحديث النسخة السحابية — أعد المحاولة."
          : error.message,
      };
    }
    return { ok: true, value: { savedAt } };
  } catch (error) {
    return { ok: false, error: arabicAuthError(error instanceof Error ? error.message : String(error)) };
  }
}

/** معلومات النسخة المحفوظة في الحساب (بلا تنزيلها كاملة). */
export async function getCloudBackupMeta(): Promise<CloudBackupMeta | null> {
  const user = await getCloudUser();
  if (!user) return null;
  try {
    const supabase = await client();
    const { data } = await supabase.from("store").select("value").eq("key", keyFor(user.id)).maybeSingle();
    const meta = (data?.value as { meta?: CloudBackupMeta } | null)?.meta;
    return meta && typeof meta.savedAt === "string" ? meta : null;
  } catch {
    return null;
  }
}

/** ينزّل نسخة الحساب ويعيد ملفاً صالحاً للاستعادة (بعد التحقق). */
export async function loadCloudBackup(): Promise<CloudResult<{ file: KidsBackupFile; meta: CloudBackupMeta | null }>> {
  const user = await getCloudUser();
  if (!user) return { ok: false, error: "سجّل الدخول بحسابك أولاً." };

  try {
    const supabase = await client();
    const { data, error } = await supabase.from("store").select("value").eq("key", keyFor(user.id)).maybeSingle();
    if (error) return { ok: false, error: "تعذّر جلب النسخة من السحابة." };

    const raw = (data?.value as { file?: unknown; meta?: CloudBackupMeta } | null)?.file;
    if (!raw) return { ok: false, error: "لا توجد نسخة محفوظة في هذا الحساب بعد." };

    // نفس مدقّق ملف النسخة يُستخدم هنا أيضاً قبل لمس أي بيانات محلية.
    const parsed = parseKidsBackup(JSON.stringify(raw));
    if (!parsed.ok) return { ok: false, error: "error" in parsed ? parsed.error : "ملف غير صالح." };
    return { ok: true, value: { file: parsed.file, meta: (data?.value as { meta?: CloudBackupMeta }).meta ?? null } };
  } catch (error) {
    return { ok: false, error: arabicAuthError(error instanceof Error ? error.message : String(error)) };
  }
}
