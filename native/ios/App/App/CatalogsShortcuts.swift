import AppIntents
import UIKit

/// A long press on the icon. The items are in Info.plist, each with the page it opens as its type.
/// It adds nothing about links on purpose: App.swift hears those. See SceneDelegate.swift.
class CatalogsSceneDelegate: SceneDelegate {
    /// Catalogs wasn't running. AppDelegate is told as well, but only when iOS starts a new window
    /// rather than bringing back an old one. `open` leaves out the repeat.
    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        Phone.shared.open(connectionOptions)
    }

    func windowScene(
        _ windowScene: UIWindowScene,
        performActionFor shortcutItem: UIApplicationShortcutItem,
        completionHandler: @escaping (Bool) -> Void
    ) {
        Phone.shared.open(shortcutItem.type)
        completionHandler(true)
    }
}

// The same three for Siri, Spotlight, the Shortcuts app and the Action button.

struct NewCardIntent: AppIntent {
    static let title: LocalizedStringResource = "New card"
    static let description = IntentDescription("Start a new card.")
    static let openAppWhenRun = true

    @MainActor
    func perform() async throws -> some IntentResult {
        Phone.shared.open("/create")
        return .result()
    }
}

struct OpenBoothIntent: AppIntent {
    static let title: LocalizedStringResource = "The Booth"
    static let description = IntentDescription("Go to your conversations.")
    static let openAppWhenRun = true

    @MainActor
    func perform() async throws -> some IntentResult {
        Phone.shared.open("/booth")
        return .result()
    }
}

struct OpenRegularsIntent: AppIntent {
    static let title: LocalizedStringResource = "Your regulars"
    static let description = IntentDescription("See your friends on Catalogs.")
    static let openAppWhenRun = true

    @MainActor
    func perform() async throws -> some IntentResult {
        Phone.shared.open("/friends")
        return .result()
    }
}

struct CatalogsShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(
            intent: NewCardIntent(),
            phrases: ["New card in \(.applicationName)", "Make a \(.applicationName) card"],
            shortTitle: "New card",
            systemImageName: "plus"
        )
        AppShortcut(
            intent: OpenBoothIntent(),
            phrases: ["Open the Booth in \(.applicationName)", "Open my \(.applicationName) chats"],
            shortTitle: "The Booth",
            systemImageName: "bubble.left"
        )
        AppShortcut(
            intent: OpenRegularsIntent(),
            phrases: ["Show my regulars in \(.applicationName)", "Show my \(.applicationName) friends"],
            shortTitle: "Your regulars",
            systemImageName: "person.2"
        )
    }
}
