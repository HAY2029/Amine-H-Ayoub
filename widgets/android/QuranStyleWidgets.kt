package __ANDROID_PACKAGE__

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.widget.RemoteViews
import java.util.Calendar

/** قاعد مشتركة للأشكال الخمسة الإضافية لودجت «آية اليوم». */
abstract class StyledVerseWidgetProvider : AppWidgetProvider() {
    protected abstract val layoutId: Int

    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        for (appWidgetId in appWidgetIds) {
            updateWidget(context, appWidgetManager, appWidgetId)
        }
    }

    private fun updateWidget(context: Context, appWidgetManager: AppWidgetManager, appWidgetId: Int) {
        val views = RemoteViews(context.packageName, layoutId)
        val day = Calendar.getInstance().get(Calendar.DAY_OF_YEAR)
        val verse = QuranWidgetProvider.VERSES[Math.abs(day) % QuranWidgetProvider.VERSES.size]
        views.setTextViewText(R.id.widget_verse, verse.first)
        views.setTextViewText(R.id.widget_ref, verse.second)

        QuranWidgetProvider.attachClicks(context, views, R.id.widget_root)
        appWidgetManager.updateAppWidget(appWidgetId, views)
    }
}

/** ليل النجوم */
class QuranNightWidgetProvider : StyledVerseWidgetProvider() {
    override val layoutId = R.layout.quran_widget_night
}

/** وردي أنيق */
class QuranRoseWidgetProvider : StyledVerseWidgetProvider() {
    override val layoutId = R.layout.quran_widget_rose
}

/** أزرق المحيط */
class QuranOceanWidgetProvider : StyledVerseWidgetProvider() {
    override val layoutId = R.layout.quran_widget_ocean
}

/** ذهبي دافئ */
class QuranSandWidgetProvider : StyledVerseWidgetProvider() {
    override val layoutId = R.layout.quran_widget_sand
}

/** بنفسجي ملكي */
class QuranRoyalWidgetProvider : StyledVerseWidgetProvider() {
    override val layoutId = R.layout.quran_widget_royal
}
