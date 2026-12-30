import SwiftUI
import WidgetKit

@main
struct CatalogsWidgets: WidgetBundle {
    var body: some Widget {
        LatestWidget()
        StreakWidget()
        DrawerWidget()
    }
}

struct LatestWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "latest", provider: Provider()) { LatestView(entry: $0) }
            .configurationDisplayName("Latest card")
            .description("See the newest card from a friend.")
            .supportedFamilies([.systemSmall, .systemMedium])
            .contentMarginsDisabled()
    }
}

struct StreakWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "streak", provider: Provider()) { StreakView(entry: $0) }
            .configurationDisplayName("Streak")
            .description("Keep an eye on today's cards and your streak.")
            .supportedFamilies([.systemSmall, .accessoryCircular, .accessoryRectangular, .accessoryInline])
            .contentMarginsDisabled()
    }
}

struct DrawerWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "drawer", provider: Provider()) { DrawerView(entry: $0) }
            .configurationDisplayName("Drawer")
            .description("See the three latest cards from your friends.")
            .supportedFamilies([.systemLarge])
            .contentMarginsDisabled()
    }
}

struct CatalogsEntry: TimelineEntry {
    let date: Date
    /// Nil when nobody is signed in.
    let store: WidgetStore?

    var streak: WidgetStore.Streak? { store.map { $0.streak.on(date, saved: $0.saved) } }
}

struct Provider: TimelineProvider {
    func placeholder(in context: Context) -> CatalogsEntry {
        CatalogsEntry(date: Date(), store: .sample)
    }

    /// The widget gallery. Someone with nothing to show yet sees made-up cards.
    func getSnapshot(in context: Context, completion: @escaping (CatalogsEntry) -> Void) {
        let store = current()
        let bare = store?.cards.isEmpty ?? true
        completion(CatalogsEntry(date: Date(), store: context.isPreview && bare ? .sample : store))
    }

    /// The app asks for a new timeline whenever it has something new. In between, only the
    /// day changes: today's tabs empty, and a time turns into "Yesterday".
    func getTimeline(in context: Context, completion: @escaping (Timeline<CatalogsEntry>) -> Void) {
        let store = current()
        let now = Date()
        let midnights = (1...3).compactMap {
            Calendar.current.date(byAdding: .day, value: $0, to: Calendar.current.startOfDay(for: now))
        }
        let dates = [now] + midnights.dropLast()
        completion(Timeline(entries: dates.map { CatalogsEntry(date: $0, store: store) }, policy: .after(midnights.last ?? now)))
    }

    private func current() -> WidgetStore? {
        #if targetEnvironment(simulator)
        // An unsigned test build has no folder to share, so it shows the made-up cards.
        if !WidgetStore.isShared { return .sample }
        #endif
        return WidgetStore.read()
    }
}

extension WidgetStore {
    /// Made-up friends, for the gallery and for test builds.
    static var sample: WidgetStore {
        let photo = Bundle.main.url(forResource: "sample", withExtension: "jpg").flatMap { try? Data(contentsOf: $0) }
        let noon = Calendar.current.date(bySettingHour: 14, minute: 14, second: 0, of: Date()) ?? Date()
        var store = WidgetStore([:])
        store.streak = Streak(days: 12, today: 2, target: 3)
        store.cards = [
            Card(id: 0, name: "Maya Reyes", words: "Up before the sun", photo: photo, at: noon, url: "", color: pistachio),
            Card(
                id: 1, name: "Theo Kim", words: "The lake was colder than anyone admitted", photo: nil,
                at: noon.addingTimeInterval(-9240), url: "", color: 0xa9d3ee
            ),
            Card(
                id: 2, name: "Lina Haddad", words: "Thursday dinners are back", photo: photo,
                at: noon.addingTimeInterval(-86400), url: "", color: 0xf8bd8f
            )
        ]
        return store
    }
}
