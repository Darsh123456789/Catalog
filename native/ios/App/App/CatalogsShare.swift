import Capacitor
import UIKit

/// Hands the page what someone shared into Catalogs from another app. The page isn't allowed to
/// open files on the phone, so it asks for them a piece at a time.
@objc(CatalogsSharePlugin)
public class CatalogsSharePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "CatalogsSharePlugin"
    public let jsName = "CatalogsShare"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "waiting", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "read", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "done", returnType: CAPPluginReturnPromise)
    ]
    private static let mostAtOnce = 4 * 1024 * 1024

    /// What the page has been told about. Capacitor runs the three methods one after another.
    private var listed: [URL] = []
    private var announced = ""

    override public func load() {
        NotificationCenter.default.addObserver(
            self, selector: #selector(look), name: UIApplication.didBecomeActiveNotification, object: nil
        )
        DispatchQueue.main.async { self.look() }
    }

    /// Every way into Catalogs passes here, so it doesn't matter how someone came back to it.
    @objc private func look() {
        guard let newest = SharedItems.waiting().last?.folder.lastPathComponent, newest != announced else { return }
        announced = newest
        notifyListeners("arrived", data: [:], retainUntilConsumed: true)
    }

    @objc func waiting(_ call: CAPPluginCall) {
        let found = SharedItems.waiting()
        listed = found.map(\.folder)
        let items = found.flatMap(\.items).map { item -> [String: Any] in
            var data: [String: Any] = [
                "id": item.id, "kind": item.kind, "name": item.name, "type": item.type, "size": item.size
            ]
            if let text = item.text { data["text"] = text }
            return data
        }
        call.resolve(["items": items])
    }

    @objc func read(_ call: CAPPluginCall) {
        let offset = call.getInt("offset") ?? 0
        let length = min(call.getInt("length") ?? Self.mostAtOnce, Self.mostAtOnce)
        guard offset >= 0, length > 0, let file = SharedItems.file(call.getString("id") ?? "") else {
            return call.reject("That isn't here anymore.")
        }
        do {
            let handle = try FileHandle(forReadingFrom: file)
            defer { try? handle.close() }
            try handle.seek(toOffset: UInt64(offset))
            // Past the end there's nothing left, and the page gets an empty piece.
            let piece = try handle.read(upToCount: length) ?? Data()
            call.resolve(["data": piece.base64EncodedString()])
        } catch {
            call.reject("That couldn't be opened.")
        }
    }

    /// Leaves anything that was shared since the page last looked.
    @objc func done(_ call: CAPPluginCall) {
        listed.forEach(SharedItems.remove)
        listed = []
        call.resolve()
    }
}
