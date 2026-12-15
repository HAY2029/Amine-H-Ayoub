/**
 * نطاق سيرفر Supabase: بيانات التظليل فقط.
 *
 * عند تفعيل هذا العلم:
 * - لا يُرفع أي ملف صوت أو صورة إلى Supabase Storage.
 * - تبقى مزامنة التظليل والتوقيتات كما هي (جدول store).
 * - لا تُحذف أي حسابات ولا أي بيانات موجودة.
 *
 * لتفعيل رفع الصوت للسحابة مرة أخرى اجعل القيمة false.
 */
export const CLOUD_STORAGE_SHADING_ONLY = true;

/**
 * مفاتيح Supabase المسموح بها: بيانات التظليل، وربط التظليل بالصوت.
 * أي مفتاح آخر يُحفظ محلياً ولا يُرسل إلى السحابة.
 */
const SHADING_CLOUD_KEY_PREFIXES = [
  "mushaf:ayahCoordinates", // مربعات التظليل
  "mushaf:ayahTimings", // توقيتات الآيات المرتبطة بالتظليل
  "mushaf:surahLink", // ربط السورة بالصوت
  "mushaf:surahTiming", // توقيت السورة
  "mushaf:calibrationBackupCjs", // نسخة التظليل/الصوت
  "mushaf:shading", // إعدادات شكل التظليل
];

export const isShadingCloudKey = (key: unknown): boolean => {
  if (typeof key !== "string") return false;
  return SHADING_CLOUD_KEY_PREFIXES.some((prefix) => key.startsWith(prefix));
};
