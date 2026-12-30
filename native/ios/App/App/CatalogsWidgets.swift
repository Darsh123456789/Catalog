import Capacitor
import WidgetKit

/// Hands the site's latest cards and streak to the Home Screen widgets, and tells the site
/// which page a tap on a widget should open.
@objc(CatalogsWidgetsPlugin)
public class CatalogsWidgetsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "CatalogsWidgetsPlugin"
    public let jsName = "CatalogsWidgets"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "save", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clear", returnType: CAPPluginReturnPromise)
    ]

    override public func load() {
        NotificationCenter.default.addObserver(self, selector: #selector(opened(_:)), name: .capacitorOpenURL, object: nil)
    }

    @objc func save(_ call: CAPPluginCall) {
        do {
            try WidgetStore.save(call.jsObjectRepresentation)
            WidgetCenter.shared.reloadAllTimelines()
            call.resolve()
        } catch {
            call.reject(error.localizedDescription)
        }
    }

    /// Signing out. Everything goes before the site hears back.
    @objc func clear(_ call: CAPPluginCall) {
        do {
            try WidgetStore.clear()
            WidgetCenter.shared.reloadAllTimelines()
            call.resolve()
        } catch {
            call.reject(error.localizedDescription)
        }
    }

    /// Capacitor holds on to a tap that started the app until the page is up. From there it
    /// waits for the site to listen.
    @objc private func opened(_ notification: Notification) {
        guard let object = notification.object as? [String: Any],
              let url = object["url"] as? URL,
              let path = WidgetStore.path(from: url)
        else { return }
        notifyListeners("open", data: ["path": path], retainUntilConsumed: true)
    }
}
