package __ANDROID_PACKAGE__

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews
import java.util.Calendar

/** ودجت «آية اليوم» على الشاشة الرئيسية لأندرويد. */
class QuranWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        for (appWidgetId in appWidgetIds) {
            updateWidget(context, appWidgetManager, appWidgetId)
        }
    }

    companion object {
        val VERSES = arrayOf(
            Pair("بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ", "الفاتحة • 1"),
            Pair("وَقُل رَّبِّ زِدْنِي عِلْمًا", "طه • 114"),
            Pair("إِنَّ مَعَ الْعُسْرِ يُسْرًا", "الشرح • 6"),
            Pair("وَرَتِّلِ الْقُرْآنَ تَرْتِيلًا", "المزمل • 4"),
            Pair("فَاذْكُرُونِي أَذْكُرْكُمْ", "البقرة • 152"),
            Pair("قُلْ هُوَ اللَّهُ أَحَدٌ", "الإخلاص • 1"),
            Pair("رَبِّ اشْرَحْ لِي صَدْرِي", "طه • 25"),
            Pair("إِنَّ اللَّهَ مَعَ الصَّابِرِينَ", "البقرة • 153"),
            Pair("وَمَن يَتَّقِ اللَّهَ يَجْعَل لَّهُ مَخْرَجًا", "الطلاق • 2"),
            Pair("وَبَشِّرِ الصَّابِرِينَ", "البقرة • 155"),
            Pair("لَا يُكَلِّفُ اللَّهُ نَفْسًا إِلَّا وُسْعَهَا", "البقرة • 286"),
            Pair("الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ", "الفاتحة • 2")
        )

        fun updateWidget(context: Context, appWidgetManager: AppWidgetManager, appWidgetId: Int) {
            val views = RemoteViews(context.packageName, R.layout.quran_widget)
            val day = Calendar.getInstance().get(Calendar.DAY_OF_YEAR)
            val verse = VERSES[Math.abs(day) % VERSES.size]
            views.setTextViewText(R.id.widget_verse, verse.first)
            views.setTextViewText(R.id.widget_ref, verse.second)
            attachClicks(context, views, R.id.widget_root)
            appWidgetManager.updateAppWidget(appWidgetId, views)
        }

        /** يفتح التطبيق مع تحديد الإجراء المطلوب (null = الصفحة الرئيسية). */
        fun buildPending(context: Context, requestCode: Int, action: String?): PendingIntent {
            val launch = context.packageManager.getLaunchIntentForPackage(context.packageName)
                ?: Intent()
            launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            if (action != null) launch.putExtra("widget_action", action)
            return PendingIntent.getActivity(
                context,
                requestCode,
                launch,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
        }

        /** أزرار الودجت: البطاقة تفتح التطبيق، و«افتح المصحف» و«اسمع الآية» أزرار تفاعلية. */
        fun attachClicks(context: Context, views: RemoteViews, rootId: Int) {
            views.setOnClickPendingIntent(rootId, buildPending(context, 0, null))
            views.setOnClickPendingIntent(R.id.widget_btn_mushaf, buildPending(context, 2, "mushaf"))
            views.setOnClickPendingIntent(R.id.widget_btn_listen, buildPending(context, 3, "listen_verse"))
        }
    }
}
