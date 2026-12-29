import Foundation

/// One thing on its way into Catalogs. Its file, if it has one, is named after its ID.
struct SharedItem: Codable {
    var id = UUID().uuidString
    let kind: String
    let name: String
    let type: String
    var size: Int
    var text: String?
}

/// The folder that the share extension fills and the app empties. Both are built with this file.
/// Each share gets a folder of its own, and its list is written last. A folder without a list is
/// still being filled, so nobody reads it.
enum SharedItems {
    static let group = "group.com.catabooklog.catalogs"
    static let most = 10
    static let room = 200 * 1024 * 1024
    private static let list = "items.json"

    /// Nil when this build has no App Group, which takes a paid Apple account.
    private static var root: URL? {
        FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group)?
            .appendingPathComponent("Shared", isDirectory: true)
    }

    /// An empty folder for something new. Named after the time, so they sort oldest first.
    static func begin() -> URL? {
        let name = "\(Int(Date().timeIntervalSince1970 * 1000))-\(UUID().uuidString)"
        guard let folder = root?.appendingPathComponent(name, isDirectory: true) else { return nil }
        do {
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            return folder
        } catch {
            return nil
        }
    }

    static func finish(_ folder: URL, _ items: [SharedItem]) throws {
        try JSONEncoder().encode(items).write(to: folder.appendingPathComponent(list), options: .atomic)
    }

    static func remove(_ folder: URL) {
        try? FileManager.default.removeItem(at: folder)
    }

    /// Everything that's ready, oldest first. Things nobody came back for go after two days.
    static func waiting() -> [(folder: URL, items: [SharedItem])] {
        guard let root, let names = try? FileManager.default.contentsOfDirectory(atPath: root.path) else { return [] }
        let old = (Date().timeIntervalSince1970 - 2 * 24 * 60 * 60) * 1000
        return names.sorted().compactMap { name in
            let folder = root.appendingPathComponent(name, isDirectory: true)
            if (Double(name.prefix { $0 != "-" }) ?? 0) < old {
                remove(folder)
                return nil
            }
            guard let data = try? Data(contentsOf: folder.appendingPathComponent(list)),
                  let items = try? JSONDecoder().decode([SharedItem].self, from: data) else { return nil }
            return (folder, items)
        }
    }

    /// Only for something on a list, so the page can't ask for any other file.
    static func file(_ id: String) -> URL? {
        for (folder, items) in waiting() where items.contains(where: { $0.id == id && $0.text == nil }) {
            return folder.appendingPathComponent(id)
        }
        return nil
    }
}
