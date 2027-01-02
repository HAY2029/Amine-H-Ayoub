/**
 * إعدادات Supabase العامة فقط — بلا استيراد لحزمة @supabase/supabase-js.
 *
 * السبب: كل من يستورد `@/lib/supabase` يجذب معه الحزمة كاملة (~210 كيلوبايت خام)،
 * وكان ذلك يحدث في الشاشة الأولى. أما الوحدات التي تحتاج «هل المفتاح صالح؟»
 * فقط فتقدر تستورد من هنا بلا أي تكلفة في التحميل الأول.
 */

function readEnv(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/** قراءة عنوان المشروع مع إزالة الشرطة المائلة الأخيرة */
export const supabaseUrl = readEnv(import.meta.env.VITE_SUPABASE_URL)
  .replace(/\/+$/, "");

/** المفتاح العام: ندعم الاسمين القديم والجديد */
export const supabaseAnonKey =
  readEnv(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY) ||
  readEnv(import.meta.env.VITE_SUPABASE_ANON_KEY);

/** True when a real Supabase anon key is configured. */
export const hasValidSupabaseKey = (): boolean =>
  !!supabaseUrl &&
  !!supabaseAnonKey &&
  supabaseAnonKey !== "placeholder" &&
  /^https?:\/\//i.test(supabaseUrl);

/**
 * رسالة عربية واضحة تشرح سبب تعذّر استخدام السحابة، أو null إن كان الإعداد صالحاً.
 * تُعرض للمستخدم في شاشات الحساب/المزامنة بدل أخطاء تقنية غامضة.
 */
export function supabaseConfigError(): string | null {
  if (hasValidSupabaseKey()) return null;
  if (!supabaseUrl) return "خدمة السحابة غير مهيّأة: متغير VITE_SUPABASE_URL غير موجود.";
  if (!/^https?:\/\//i.test(supabaseUrl)) return "عنوان مشروع Supabase غير صالح — تحقق من VITE_SUPABASE_URL.";
  if (!supabaseAnonKey) return "خدمة السحابة غير مهيّأة: مفتاح VITE_SUPABASE_PUBLISHABLE_KEY غير موجود.";
  return "مفتاح Supabase غير صالح — استبدل القيمة التجريبية بمفتاح حقيقي.";
}

/** رسالة موحّدة لتعذّر الاتصال بالخادم (تُستخدم في الواجهة) */
export const CLOUD_CONNECTION_ERROR = "تعذّر الاتصال بالخادم — تحقق من الإنترنت وأعد المحاولة.";
