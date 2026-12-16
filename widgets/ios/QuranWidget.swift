import WidgetKit
import SwiftUI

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
        let next = Calendar.current.date(byAdding: .hour, value: 6, to: now) ?? now.addingTimeInterval(21600)
        completion(Timeline(entries: [entry(for: now)], policy: .after(next)))
    }
}

struct QuranWidgetEntryView: View {
    var entry: VerseEntry

    var body: some View {
        ZStack {
            LinearGradient(
                gradient: Gradient(colors: [
                    Color(red: 0.024, green: 0.373, blue: 0.275),
                    Color(red: 0.043, green: 0.071, blue: 0.125)
                ]),
                startPoint: .top,
                endPoint: .bottom
            )
            VStack(spacing: 6) {
                Text("مصحف أيوب أمين • آية اليوم")
                    .font(.system(size: 11, weight: .bold))
                    .foregroundColor(Color(red: 1.0, green: 0.9, blue: 0.6))
                Text(entry.text)
                    .font(.system(size: 17, weight: .bold))
                    .multilineTextAlignment(.center)
                    .foregroundColor(Color(red: 1.0, green: 0.98, blue: 0.92))
                    .minimumScaleFactor(0.55)
                    .lineLimit(4)
                Text(entry.reference)
                    .font(.system(size: 11, weight: .bold))
                    .foregroundColor(Color(red: 0.65, green: 0.95, blue: 0.82))
                Text("اضغط لفتح التطبيق")
                    .font(.system(size: 10))
                    .foregroundColor(Color(red: 0.43, green: 0.9, blue: 0.72))
            }
            .padding(12)
            .environment(\.layoutDirection, .rightToLeft)
        }
    }
}

@main
struct QuranWidgetBundle: WidgetBundle {
    var body: some Widget {
        QuranWidget()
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
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}
