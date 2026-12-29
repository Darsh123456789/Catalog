import Capacitor
import Intents
import UIKit
import UserNotifications

/// What this build was made with. The values come from build settings, by way of Info.plist
/// (see add-to-project.rb). Everything that needs a paid Apple account asks here first.
enum Build {
    static let signed = Bundle.main.object(forInfoDictionaryKey: "CatalogsSigned") as? String == "YES"
    /// Whether CallKit keeps hold of a call once it's answered. Read AUDIO.md before turning it on.
    static let callsStay = Bundle.main.object(forInfoDictionaryKey: "CatalogsCalls") as? String == "stay"
}

/// Notifications, and anything outside the page that wants to open something in it.
/// It starts with the app, which can be long before there's a page to tell.
final class Phone: NSObject, UNUserNotificationCenterDelegate {
    static let shared = Phone()
    static let site = "catabooklog.vercel.app"
    private static let tokensKey = "catalogs-tokens"
    private static let wantedKey = "catalogs-push"

    private weak var plugin: CatalogsPhonePlugin?
    private var early: [(event: String, data: [String: Any])] = []
    private var asking: [CAPPluginCall] = []
    private var token: String?
    private var lastOpen: (path: String, at: Date)?

    /// The person has turned notifications on here, and hasn't signed out since.
    private var wanted: Bool {
        get { UserDefaults.standard.bool(forKey: Self.wantedKey) }
        set { UserDefaults.standard.set(newValue, forKey: Self.wantedKey) }
    }

    /// Call this before the app finishes launching, or a tapped notification gets lost.
    func start() {
        UNUserNotificationCenter.current().delegate = self
        guard Build.signed else { return }
        Calls.shared.start()
        // Apple can replace a token at any time, and says to ask again at every launch.
        if wanted { UIApplication.shared.registerForRemoteNotifications() }
    }

    /// The page's side of the bridge is there. What happened before now goes to it.
    func attach(_ plugin: CatalogsPhonePlugin) {
        self.plugin = plugin
        // Capacitor makes itself the delegate as it loads.
        UNUserNotificationCenter.current().delegate = self
        let kept = early
        early = []
        for (event, data) in kept { plugin.notifyListeners(event, data: data, retainUntilConsumed: true) }
    }

    /// Tells the page, or keeps it until the page listens.
    func tell(_ event: String, _ data: [String: Any]) {
        DispatchQueue.main.async { [self] in
            if let plugin {
                plugin.notifyListeners(event, data: data, retainUntilConsumed: true)
            } else {
                early.append((event, data))
            }
        }
    }

    // MARK: - Opening something

    /// Only ever a path on our own site, so nothing outside can send the page elsewhere.
    func open(_ path: String) {
        guard path.hasPrefix("/"), !path.hasPrefix("//"), !path.contains("\\") else { return }
        DispatchQueue.main.async { [self] in
            // iOS can hand over the same tap twice as the app starts.
            if let lastOpen, lastOpen.path == path, Date().timeIntervalSince(lastOpen.at) < 2 { return }
            lastOpen = (path, Date())
            tell("open", ["url": path])
        }
    }

    /// A link to the site, tapped somewhere else.
    func open(link: URL) {
        guard link.scheme == "https", link.host == Self.site,
              let parts = URLComponents(url: link, resolvingAgainstBaseURL: true) else { return }
        let path = parts.percentEncodedPath.isEmpty ? "/" : parts.percentEncodedPath
        open(path + (parts.percentEncodedQuery.map { "?" + $0 } ?? ""))
    }

    /// Someone tapped a Catalogs call in the Phone app. It opens the booth, and doesn't ring anyone.
    func open(recent activity: NSUserActivity) {
        guard let intent = activity.interaction?.intent as? INStartCallIntent,
              let booth = intent.contacts?.first?.personHandle?.value, UUID(uuidString: booth) != nil else { return }
        open("/booth/" + booth)
    }

    /// What the app was opened with, when it wasn't running.
    @MainActor
    func open(_ options: UIScene.ConnectionOptions) {
        if let item = options.shortcutItem { open(item.type) }
        for activity in options.userActivities where activity.activityType == "INStartCallIntent" { open(recent: activity) }
    }

    // MARK: - Tokens

    func register(_ call: CAPPluginCall) {
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .badge, .sound]) { _, _ in
            DispatchQueue.main.async { [self] in
                asking.append(call)
                wanted = true
                Calls.shared.listen()
                UIApplication.shared.registerForRemoteNotifications()
                DispatchQueue.main.asyncAfter(deadline: .now() + 15) { self.failed(only: call) }
            }
        }
    }

    func got(token data: Data) {
        token = Self.hex(data)
        settle()
    }

    /// No connection, or Apple said no.
    func failed(only one: CAPPluginCall? = nil) {
        let calls = asking.filter { one == nil || $0 === one }
        asking.removeAll { one == nil || $0 === one }
        for call in calls { call.unavailable("This iPhone couldn't turn notifications on. Try again.") }
    }

    /// Answers whoever asked for the tokens. If nobody did, the page only hears about new ones.
    func settle() {
        guard wanted, let token else { return }
        let voip = Calls.shared.token
        let both = token + " " + (voip ?? "")
        let changed = UserDefaults.standard.string(forKey: Self.tokensKey) != both
        UserDefaults.standard.set(both, forKey: Self.tokensKey)
        let calls = asking
        asking = []
        guard changed || !calls.isEmpty else { return }
        allowed { word in
            var data: [String: Any] = ["allowed": word, "platform": "ios", "token": token]
            if let voip { data["voipToken"] = voip }
            for call in calls { call.resolve(data) }
            if calls.isEmpty { self.tell("token", data) }
        }
    }

    /// After signing out, so the next person on this phone gets nothing of yours.
    func forget() {
        wanted = false
        token = nil
        early = []
        failed()
        UserDefaults.standard.removeObject(forKey: Self.tokensKey)
        if Build.signed {
            UIApplication.shared.unregisterForRemoteNotifications()
            Calls.shared.forget()
        }
        badge(0)
    }

    func allowed(_ done: @escaping (String) -> Void) {
        UNUserNotificationCenter.current().getNotificationSettings { settings in
            switch settings.authorizationStatus {
            case .denied: done("no")
            case .notDetermined: done("ask")
            default: done("yes")
            }
        }
    }

    func badge(_ count: Int) {
        let center = UNUserNotificationCenter.current()
        center.setBadgeCount(max(0, count)) { _ in }
        // Nothing left to see, so nothing should be left on the lock screen either.
        if count <= 0 { center.removeAllDeliveredNotifications() }
    }

    static func hex(_ data: Data) -> String {
        data.map { String(format: "%02x", $0) }.joined()
    }

    // MARK: - Notifications

    /// One arrived while the app is open.
    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification,
        withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
    ) {
        let request = notification.request
        let info = request.content.userInfo
        let url = info["url"] as? String ?? ""
        let tag = info["tag"] as? String ?? ""
        DispatchQueue.main.async { [self] in
            if looking(at: url) { return completionHandler([]) }
            if !tag.isEmpty { replace(tag, with: request.identifier) }
            completionHandler([.banner, .list, .sound, .badge])
        }
    }

    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        didReceive response: UNNotificationResponse,
        withCompletionHandler completionHandler: @escaping () -> Void
    ) {
        open(response.notification.request.content.userInfo["url"] as? String ?? "/notifications")
        completionHandler()
    }

    /// The page someone has in front of them right now.
    private func looking(at url: String) -> Bool {
        guard !url.isEmpty, UIApplication.shared.applicationState == .active,
              let here = plugin?.bridge?.webView?.url else { return false }
        return here.path == url.prefix { $0 != "?" && $0 != "#" }
    }

    /// The newest with a tag takes the place of the earlier ones. While the app is closed, the
    /// server's collapse ID does this instead.
    private func replace(_ tag: String, with id: String) {
        let center = UNUserNotificationCenter.current()
        center.getDeliveredNotifications { shown in
            let old = shown.map(\.request).filter { $0.identifier != id && $0.content.userInfo["tag"] as? String == tag }
            center.removeDeliveredNotifications(withIdentifiers: old.map(\.identifier))
        }
    }
}

/// How the site turns on notifications, and keeps the phone up to date about calls.
/// A build made without a paid Apple account can't do either. It says so the way an older app
/// would, so the site leaves its switches alone (see `ask` in lib/app.ts).
@objc(CatalogsPhonePlugin)
public class CatalogsPhonePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "CatalogsPhonePlugin"
    public let jsName = "CatalogsPhone"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "state", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "register", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "unregister", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "badge", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "callStarted", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "callConnected", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "callEnded", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openSettings", returnType: CAPPluginReturnPromise)
    ]

    override public func load() {
        DispatchQueue.main.async { Phone.shared.attach(self) }
    }

    @objc func state(_ call: CAPPluginCall) {
        guard Build.signed else { return call.unavailable() }
        Phone.shared.allowed { call.resolve(["allowed": $0]) }
    }

    @objc func register(_ call: CAPPluginCall) {
        guard Build.signed else { return call.unavailable() }
        Phone.shared.register(call)
    }

    @objc func unregister(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            Phone.shared.forget()
            call.resolve()
        }
    }

    @objc func badge(_ call: CAPPluginCall) {
        Phone.shared.badge(call.getInt("count") ?? 0)
        call.resolve()
    }

    @objc func callStarted(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else { return call.reject("Which call?") }
        let booth = call.getString("boothId") ?? ""
        let name = call.getString("name") ?? ""
        let video = call.getBool("video") ?? false
        let outgoing = call.getBool("outgoing") ?? false
        DispatchQueue.main.async {
            if Build.signed { Calls.shared.started(id, booth: booth, name: name, video: video, outgoing: outgoing) }
            call.resolve()
        }
    }

    @objc func callConnected(_ call: CAPPluginCall) {
        let id = call.getString("id") ?? ""
        DispatchQueue.main.async {
            if Build.signed { Calls.shared.connected(id) }
            call.resolve()
        }
    }

    @objc func callEnded(_ call: CAPPluginCall) {
        let id = call.getString("id") ?? ""
        DispatchQueue.main.async {
            if Build.signed { Calls.shared.ended(id) }
            call.resolve()
        }
    }

    @objc func openSettings(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
            call.resolve()
        }
    }
}
