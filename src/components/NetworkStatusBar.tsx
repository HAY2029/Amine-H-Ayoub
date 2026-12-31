import CompanionHost from "./companions/CompanionHost";

/**
 * شريط حالة الشبكة صار جزءاً من الشخصيات الثلاث:
 * - «سِراج» عند انقطاع الإنترنت (مع زر فحص الاتصال والانتقال للمتاح أوفلاين).
 * - «وِئام» عند عودة الإنترنت وبعد المزامنة.
 * - «حَكيم» عند وقوع عطل فعلي.
 * هذا الغلاف يحافظ على نفس نقطة التركيب في App.tsx بدون تغييرها.
 */
export default function NetworkStatusBar() {
  return <CompanionHost />;
}
