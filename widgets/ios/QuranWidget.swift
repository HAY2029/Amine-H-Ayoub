import WidgetKit
import SwiftUI

// MARK: - مشاركات التصميم

private let goldColor = Color(red: 0.99, green: 0.84, blue: 0.35)
private let creamColor = Color(red: 1.0, green: 0.98, blue: 0.93)

private struct OrnamentDivider: View {
    var color: Color
    var body: some View {
        HStack(spacing: 6) {
            Rectangle().fill(color.opacity(0.45)).frame(width: 34, height: 1)
            Rectangle().fill(color.opacity(0.85)).frame(width: 5, height: 5).rotationEffect(.degrees(45))
            Rectangle().fill(color.opacity(0.45)).frame(width: 34, height: 1)
        }
    }
}

private struct WidgetFrame<Content: View>: View {
    let top: Color
    let mid: Color
    let bottom: Color
    let stroke: Color
    let title: String
    let titleColor: Color
    let content: () -> Content

    var body: some View {
        ZStack {
            LinearGradient(
                gradient: Gradient(colors: [top, mid, bottom]),
                startPoint: .top,
                endPoint: .bottom
            )
            // لمعة ذهبية خفيفة أعلى البطاقة
            RadialGradient(
                gradient: Gradient(colors: [goldColor.opacity(0.28), Color.clear]),
                center: .top,
                startRadius: 2,
                endRadius: 120
            )
            VStack(spacing: 6) {
                HStack(spacing: 5) {
                    Image(systemName: "sparkles")
                        .font(.system(size: 10, weight: .bold))
                        .foregroundColor(goldColor)
                    Text("مصحف أيوب أمين • \(title)")
                        .font(.system(size: 11, weight: .bold))
                        .foregroundColor(titleColor)
                }
                Rectangle().fill(goldColor.opacity(0.5)).frame(width: 42, height: 1)
                content()
            }
            .padding(12)
            .environment(\.layoutDirection, .rightToLeft)
        }
        .overlay(
            RoundedRectangle(cornerRadius: 20, style: .continuous)
                .strokeBorder(stroke.opacity(0.7), lineWidth: 1.5)
                .padding(4)
        )
    }
}

// MARK: - ودجت آية اليوم

struct VerseEntry: TimelineEntry {
    let date: Date
    let text: String
    let reference: String
}

struct VerseProvider: TimelineProvider {
    private let verses: [(String, String)] = [
        ("بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ", "الفاتحة • 1"),
        ("وَقُل رَّبِّ زِدْنِي عِلْمًا", "طه • 114"),
        ("إِنَّ مَعَ الْعُسْرِ يُسْرًا", "الشرح • 6"),
        ("وَرَتِّلِ الْقُرْآنَ تَرْتِيلًا", "المزمل • 4"),
        ("فَاذْكُرُونِي أَذْكُرْكُمْ", "البقرة • 152"),
        ("قُلْ هُوَ اللَّهُ أَحَدٌ", "الإخلاص • 1"),
        ("رَبِّ اشْرَحْ لِي صَدْرِي", "طه • 25"),
        ("إِنَّ اللَّهَ مَعَ الصَّابِرِينَ", "البقرة • 153"),
        ("وَمَن يَتَّقِ اللَّهَ يَجْعَل لَّهُ مَخْرَجًا", "الطلاق • 2"),
        ("وَبَشِّرِ الصَّابِرِينَ", "البقرة • 155"),
        ("لَا يُكَلِّفُ اللَّهُ نَفْسًا إِلَّا وُسْعَهَا", "البقرة • 286"),
        ("الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ", "الفاتحة • 2")
    ]

    private func entry(for date: Date) -> VerseEntry {
        let day = Calendar.current.ordinality(of: .day, in: .year, for: date) ?? 1
        let verse = verses[day % verses.count]
        return VerseEntry(date: date, text: verse.0, reference: verse.1)
    }

    func placeholder(in context: Context) -> VerseEntry {
        VerseEntry(date: Date(), text: "وَقُل رَّبِّ زِدْنِي عِلْمًا", reference: "طه • 114")
    }

    func getSnapshot(in context: Context, completion: @escaping (VerseEntry) -> Void) {
        completion(entry(for: Date()))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<VerseEntry>) -> Void) {
        let now = Date()
        // تحديث تلقائي عند منتصف الليل ليتجدّد ورد اليوم وآية اليوم
        let calendar = Calendar.current
        let nextMidnight = calendar.startOfDay(for: calendar.date(byAdding: .day, value: 1, to: now) ?? now.addingTimeInterval(86400))
        completion(Timeline(entries: [entry(for: now)], policy: .after(nextMidnight)))
    }
}

struct QuranWidgetEntryView: View {
    var entry: VerseEntry
    @Environment(\.widgetFamily) private var family

    var body: some View {
        WidgetFrame(
            top: Color(red: 0.04, green: 0.48, blue: 0.36),
            mid: Color(red: 0.02, green: 0.23, blue: 0.20),
            bottom: Color(red: 0.03, green: 0.07, blue: 0.13),
            stroke: goldColor,
            title: "آية اليوم",
            titleColor: Color(red: 1.0, green: 0.90, blue: 0.60)
        ) {
            Text(entry.text)
                .font(.system(size: family == .systemSmall ? 16 : 20, weight: .bold))
                .multilineTextAlignment(.center)
                .foregroundColor(creamColor)
                .minimumScaleFactor(0.5)
                .lineLimit(family == .systemLarge ? 6 : 4)
            OrnamentDivider(color: goldColor)
            Text(entry.reference)
                .font(.system(size: 11, weight: .bold))
                .foregroundColor(Color(red: 0.65, green: 0.95, blue: 0.82))
        }
    }
}

struct QuranWidget: Widget {
    let kind: String = "QuranWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: VerseProvider()) { entry in
            QuranWidgetEntryView(entry: entry)
        }
        .configurationDisplayName("آية اليوم")
        .description("آية من القرآن الكريم مع مصحف أيوب أمين")
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
    }
}

// MARK: - ودجت ذكر اليوم

struct DhikrEntry: TimelineEntry {
    let date: Date
    let text: String
    let hint: String
}

struct DhikrProvider: TimelineProvider {
    private let adhkar: [(String, String)] = [
        ("سُبْحَانَ اللَّهِ وَبِحَمْدِهِ، سُبْحَانَ اللَّهِ الْعَظِيمِ", "كلمتان خفيفتان على اللسان"),
        ("لَا إِلَٰهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ", "خير ما نقول في يومنا"),
        ("اللَّهُ أَكْبَرُ كَبِيرًا وَالْحَمْدُ لِلَّهِ كَثِيرًا", "ذكر يملأ الميزان"),
        ("أَسْتَغْفِرُ اللَّهَ وَأَتُوبُ إِلَيْهِ", "مفتاح الفرج والرزق"),
        ("لَا حَوْلَ وَلَا قُوَّةَ إِلَّا بِاللَّهِ", "كنز من كنوز الجنة"),
        ("اللَّهُمَّ صَلِّ وَسَلِّمْ عَلَى نَبِيِّنَا مُحَمَّدٍ", "من صلّى عليّ صلاة صلّى الله عليه عشراً"),
        ("رَبِّ اغْفِرْ لِي وَلِوَالِدَيَّ", "دعاء البرّ بوالديك"),
        ("حَسْبِيَ اللَّهُ وَنِعْمَ الْوَكِيلُ", "طمأنينة القلب")
    ]

    private func entry(for date: Date) -> DhikrEntry {
        let day = Calendar.current.ordinality(of: .day, in: .year, for: date) ?? 1
        let dhikr = adhkar[day % adhkar.count]
        return DhikrEntry(date: date, text: dhikr.0, hint: dhikr.1)
    }

    func placeholder(in context: Context) -> DhikrEntry {
        DhikrEntry(date: Date(), text: "سُبْحَانَ اللَّهِ وَبِحَمْدِهِ", hint: "كلمتان خفيفتان على اللسان")
    }

    func getSnapshot(in context: Context, completion: @escaping (DhikrEntry) -> Void) {
        completion(entry(for: Date()))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<DhikrEntry>) -> Void) {
        let now = Date()
        let calendar = Calendar.current
        let nextMidnight = calendar.startOfDay(for: calendar.date(byAdding: .day, value: 1, to: now) ?? now.addingTimeInterval(86400))
        completion(Timeline(entries: [entry(for: now)], policy: .after(nextMidnight)))
    }
}

struct DhikrWidgetEntryView: View {
    var entry: DhikrEntry
    @Environment(\.widgetFamily) private var family

    var body: some View {
        WidgetFrame(
            top: Color(red: 0.36, green: 0.13, blue: 0.71),
            mid: Color(red: 0.23, green: 0.06, blue: 0.42),
            bottom: Color(red: 0.04, green: 0.06, blue: 0.13),
            stroke: Color(red: 0.98, green: 0.66, blue: 0.83),
            title: "ذكر اليوم",
            titleColor: Color(red: 0.99, green: 0.81, blue: 0.91)
        ) {
            Text(entry.text)
                .font(.system(size: family == .systemSmall ? 16 : 20, weight: .bold))
                .multilineTextAlignment(.center)
                .foregroundColor(Color(red: 0.996, green: 0.95, blue: 1.0))
                .minimumScaleFactor(0.5)
                .lineLimit(family == .systemLarge ? 6 : 4)
            OrnamentDivider(color: Color(red: 0.98, green: 0.66, blue: 0.83))
            Text(entry.hint)
                .font(.system(size: 11, weight: .bold))
                .foregroundColor(Color(red: 0.96, green: 0.82, blue: 1.0))
        }
    }
}

struct DhikrWidget: Widget {
    let kind: String = "QuranDhikrWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: DhikrProvider()) { entry in
            DhikrWidgetEntryView(entry: entry)
        }
        .configurationDisplayName("ذكر اليوم")
        .description("ذكر قصير يتجدّد كل يوم مع مصحف أيوب أمين")
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
    }
}

@main
struct QuranWidgetBundle: WidgetBundle {
    var body: some Widget {
        QuranWidget()
        DhikrWidget()
    }
}
