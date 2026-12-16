package __ANDROID_PACKAGE__

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews
import java.util.Calendar

/** ودجت «ذكر اليوم» على الشاشة الرئيسية لأندرويد. */
class QuranDhikrWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        for (appWidgetId in appWidgetIds) {
            updateWidget(context, appWidgetManager, appWidgetId)
        }
    }

    companion object {
        private val ADHKAR = arrayOf(
            Pair("سُبْحَانَ اللَّهِ وَبِحَمْدِهِ، سُبْحَانَ اللَّهِ الْعَظِيمِ", "كلمتان خفيفتان على اللسان"),
            Pair("لَا إِلَٰهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ", "خير ما نقول في يومنا"),
            Pair("اللَّهُ أَكْبَرُ كَبِيرًا وَالْحَمْدُ لِلَّهِ كَثِيرًا", "ذكر يملأ الميزان"),
            Pair("أَسْتَغْفِرُ اللَّهَ وَأَتُوبُ إِلَيْهِ", "مفتاح الفرج والرزق"),
            Pair("لَا حَوْلَ وَلَا قُوَّةَ إِلَّا بِاللَّهِ", "كنز من كنوز الجنة"),
            Pair("اللَّهُمَّ صَلِّ وَسَلِّمْ عَلَى نَبِيِّنَا مُحَمَّدٍ", "من صلّى عليّ صلاة صلّى الله عليه عشراً"),
            Pair("رَبِّ اغْفِرْ لِي وَلِوَالِدَيَّ", "دعاء البرّ بوالديك"),
            Pair("حَسْبِيَ اللَّهُ وَنِعْمَ الْوَكِيلُ", "طمأنينة القلب")
        )

        fun updateWidget(context: Context, appWidgetManager: AppWidgetManager, appWidgetId: Int) {
            val views = RemoteViews(context.packageName, R.layout.quran_dhikr_widget)
            val day = Calendar.getInstance().get(Calendar.DAY_OF_YEAR)
            val dhikr = ADHKAR[Math.abs(day) % ADHKAR.size]
            views.setTextViewText(R.id.widget_dhikr_text, dhikr.first)
            views.setTextViewText(R.id.widget_dhikr_hint, dhikr.second)

            val launch = context.packageManager.getLaunchIntentForPackage(context.packageName)
                ?: Intent()
            launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            val pending = PendingIntent.getActivity(
                context,
                1,
                launch,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            views.setOnClickPendingIntent(R.id.widget_dhikr_root, pending)
            appWidgetManager.updateAppWidget(appWidgetId, views)
        }
    }
}
