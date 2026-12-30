import Foundation

/// What the widgets show, in one file that the app writes and the widgets read. No file
/// means signed out. This file belongs to both the app and the widgets.
struct WidgetStore {
    static let group = "group.com.catabooklog.catalogs"
    static let pistachio = 0xcfdd8b

    struct Card: Identifiable {
        let id: Int
        let name: String
        let words: String
        let photo: Data?
        let at: Date?
        let url: String
        let color: Int

        var firstName: String { name.split(separator: " ").first.map(String.init) ?? name }
        var link: URL? { WidgetStore.link(url) }
    }

    struct Streak: Equatable {
        let days: Int
        let today: Int
        let target: Int

        init(days: Int, today: Int, target: Int) {
            self.days = max(0, days)
            self.today = max(0, today)
            self.target = min(max(1, target), 5)
        }

        /// The same streak on a later day. A streak lives until the end of the day after the
        /// last finished one, the same rule as get_streak in the database.
        func on(_ now: Date, saved: Date, calendar: Calendar = .current) -> Streak {
            let from = calendar.startOfDay(for: saved)
            let passed = calendar.dateComponents([.day], from: from, to: calendar.startOfDay(for: now)).day ?? 0
            if passed <= 0 { return self }
            return Streak(days: passed == 1 && today >= target ? days : 0, today: 0, target: target)
        }
    }

    var cards: [Card] = []
    var streak = Streak(days: 0, today: 0, target: 1)
    var accent = WidgetStore.pistachio
    var theme = "auto"
    var saved = Date()

    // MARK: Reading

    init(_ data: [String: Any]) {
        let color = Self.color(data["accent"]) ?? Self.pistachio
        accent = color
        theme = data["theme"] as? String ?? "auto"
        if let at = data["saved"] as? Double { saved = Date(timeIntervalSince1970: at) }
        if let given = data["streak"] as? [String: Any] {
            streak = Streak(
                days: given["days"] as? Int ?? 0,
                today: given["today"] as? Int ?? 0,
                target: given["target"] as? Int ?? 1
            )
        }
        let latest = data["latest"] as? [[String: Any]] ?? []
        cards = latest.prefix(3).enumerated().map { index, card in
            Card(
                id: index,
                name: Self.trimmed(card["name"]),
                words: String(Self.trimmed(card["words"]).prefix(280)),
                photo: Self.picture(card["photo"]),
                at: Self.date(card["at"]),
                url: card["url"] as? String ?? "",
                color: Self.color(card["color"]) ?? color
            )
        }
    }

    /// Nil when there's no shared folder, which is the case until the app is signed.
    private static var file: URL? {
        FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group)?
            .appendingPathComponent("widgets.json")
    }

    static var isShared: Bool { file != nil }

    static func read() -> WidgetStore? {
        guard let file,
              let bytes = try? Data(contentsOf: file),
              let data = try? JSONSerialization.jsonObject(with: bytes) as? [String: Any]
        else { return nil }
        return WidgetStore(data)
    }

    // MARK: Writing

    static func save(_ data: [String: Any]) throws {
        guard var file else { return }
        var kept = tidy(data)
        kept["saved"] = Date().timeIntervalSince1970
        let bytes = try JSONSerialization.data(withJSONObject: kept)
        // Widgets are drawn while the phone is locked too, so it can't wait for an unlock.
        try bytes.write(to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try? file.setResourceValues(values)
    }

    static func clear() throws {
        guard let file, FileManager.default.fileExists(atPath: file.path) else { return }
        try FileManager.default.removeItem(at: file)
    }

    /// Only what the widgets use, so nothing else about anyone is kept.
    static func tidy(_ data: [String: Any]) -> [String: Any] {
        var kept: [String: Any] = [:]
        if let accent = data["accent"] as? String { kept["accent"] = accent }
        if let theme = data["theme"] as? String { kept["theme"] = theme }
        if let streak = data["streak"] as? [String: Any] {
            kept["streak"] = ["days", "today", "target"].reduce(into: [String: Any]()) { $0[$1] = streak[$1] as? Int }
        }
        let latest = data["latest"] as? [Any] ?? []
        kept["latest"] = latest.compactMap { $0 as? [String: Any] }.prefix(3).map { card in
            ["name", "words", "photo", "at", "url", "color"].reduce(into: [String: Any]()) { small, key in
                if let text = card[key] as? String {
                    small[key] = text
                } else if let number = card[key] as? Double {
                    small[key] = number
                }
            }
        }
        return kept
    }

    // MARK: Links

    /// A page on the site. Never another address.
    static func isPath(_ path: String) -> Bool {
        path.hasPrefix("/") && !path.hasPrefix("//") && !path.contains("\\")
    }

    static func link(_ path: String) -> URL? {
        isPath(path) ? URL(string: "catalogs://open" + path) : nil
    }

    static func path(from url: URL) -> String? {
        guard let parts = URLComponents(url: url, resolvingAgainstBaseURL: false),
              parts.scheme == "catalogs", parts.host == "open", isPath(parts.percentEncodedPath)
        else { return nil }
        return parts.percentEncodedPath
    }

    // MARK: Values

    private static func trimmed(_ value: Any?) -> String {
        (value as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private static func picture(_ value: Any?) -> Data? {
        guard let text = value as? String, let base64 = text.split(separator: ",").last else { return nil }
        return Data(base64Encoded: String(base64), options: .ignoreUnknownCharacters)
    }

    private static func color(_ value: Any?) -> Int? {
        guard let hex = value as? String, hex.hasPrefix("#"), hex.count == 7 else { return nil }
        return Int(hex.dropFirst(), radix: 16)
    }

    /// An ISO time, with or without parts of a second, or milliseconds.
    private static func date(_ value: Any?) -> Date? {
        if let number = value as? Double { return Date(timeIntervalSince1970: number / 1000) }
        guard let text = value as? String else { return nil }
        let whole = text.replacingOccurrences(of: "\\.[0-9]+", with: "", options: .regularExpression)
        return ISO8601DateFormatter().date(from: whole)
    }
}
