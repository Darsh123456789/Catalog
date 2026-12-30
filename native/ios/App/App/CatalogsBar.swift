import Capacitor
import UIKit

/// The bar along the bottom. It's Apple's own tab bar, so iOS 26 and later draw it in
/// Liquid Glass, with Catalogs' icons inside. The page scrolls underneath it.
/// The site says what to show (see app/components/NativeShell.tsx) and hears about taps.
@objc(CatalogsBarPlugin)
public class CatalogsBarPlugin: CAPPlugin, CAPBridgedPlugin, UITabBarDelegate {
    public let identifier = "CatalogsBarPlugin"
    public let jsName = "CatalogsBar"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "icons", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "update", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "refreshed", returnType: CAPPluginReturnPromise)
    ]

    private let bar = UITabBar()
    private let pull = UIRefreshControl()
    private var ids: [String] = []

    override public func load() {
        DispatchQueue.main.async { [self] in
            guard let view = bridge?.viewController?.view else { return }
            bar.delegate = self
            bar.isHidden = true
            bar.translatesAutoresizingMaskIntoConstraints = false
            view.addSubview(bar)
            NSLayoutConstraint.activate([
                bar.leadingAnchor.constraint(equalTo: view.leadingAnchor),
                bar.trailingAnchor.constraint(equalTo: view.trailingAnchor),
                bar.bottomAnchor.constraint(equalTo: view.bottomAnchor)
            ])
            pull.addTarget(self, action: #selector(pulled), for: .valueChanged)
        }
    }

    /// The icons, drawn by the site in its current colors.
    @objc func icons(_ call: CAPPluginCall) {
        let scale = CGFloat(call.getFloat("scale") ?? 3)
        let tabs = (call.getArray("tabs") ?? []).compactMap { $0 as? JSObject }
        DispatchQueue.main.async { [self] in
            let badges = (bar.items ?? []).map(\.badgeValue)
            let selected = bar.items?.firstIndex { $0 === bar.selectedItem }
            ids = tabs.compactMap { $0["id"] as? String }
            bar.items = tabs.enumerated().map { index, tab in
                let item = UITabBarItem(
                    title: tab["title"] as? String,
                    image: picture(tab["icon"], scale),
                    selectedImage: picture(tab["selectedIcon"], scale)
                )
                item.tag = index
                item.badgeValue = index < badges.count ? badges[index] : nil
                return item
            }
            if let selected, let items = bar.items, selected < items.count { bar.selectedItem = items[selected] }
            call.resolve()
        }
    }

    @objc func update(_ call: CAPPluginCall) {
        let hidden = call.getBool("hidden") ?? false
        let selected = call.getString("selected")
        let badges = call.getObject("badges") ?? [:]
        let dark = call.getBool("dark") ?? false
        let ink = color(call.getString("ink"))
        let paper = color(call.getString("paper"))
        DispatchQueue.main.async { [self] in
            let style: UIUserInterfaceStyle = dark ? .dark : .light
            bridge?.viewController?.view.window?.overrideUserInterfaceStyle = style
            bar.overrideUserInterfaceStyle = style
            bar.tintColor = ink
            bridge?.webView?.backgroundColor = paper
            bridge?.webView?.scrollView.backgroundColor = paper
            bridge?.viewController?.view.backgroundColor = paper
            for (id, item) in zip(ids, bar.items ?? []) {
                let count = (badges[id] as? NSNumber)?.intValue ?? 0
                item.badgeValue = count > 0 ? String(count) : nil
                item.badgeColor = ink
                item.setBadgeTextAttributes([.foregroundColor: paper ?? .white], for: .normal)
            }
            bar.selectedItem = zip(ids, bar.items ?? []).first { $0.0 == selected }?.1
            show(!hidden)
            call.resolve()
        }
    }

    /// The page has brought itself up to date after a pull.
    @objc func refreshed(_ call: CAPPluginCall) {
        DispatchQueue.main.async { self.pull.endRefreshing() }
        call.resolve()
    }

    @objc private func pulled() {
        UIImpactFeedbackGenerator(style: .light).impactOccurred()
        notifyListeners("pull", data: [:])
    }

    public func tabBar(_ tabBar: UITabBar, didSelect item: UITabBarItem) {
        guard item.tag < ids.count else { return }
        notifyListeners("tab", data: ["id": ids[item.tag]])
    }

    private func show(_ on: Bool) {
        // Nothing to pull while a sheet, the camera or a conversation covers the page.
        bridge?.webView?.scrollView.refreshControl = on ? pull : nil
        guard bar.isHidden == on else { return }
        let away = CGAffineTransform(translationX: 0, y: 40)
        if on {
            bar.alpha = 0
            bar.transform = away
            bar.isHidden = false
        }
        UIView.animate(withDuration: 0.28, delay: 0, usingSpringWithDamping: 0.9, initialSpringVelocity: 0, options: [.beginFromCurrentState, .allowUserInteraction]) {
            self.bar.alpha = on ? 1 : 0
            self.bar.transform = on ? .identity : away
        } completion: { done in
            if done && !on { self.bar.isHidden = true }
        }
    }

    private func picture(_ value: JSValue?, _ scale: CGFloat) -> UIImage? {
        guard let text = value as? String, let data = Data(base64Encoded: text) else { return nil }
        // Kept in the site's colors, so the chosen tab fills with your accent.
        return UIImage(data: data, scale: scale)?.withRenderingMode(.alwaysOriginal)
    }

    private func color(_ hex: String?) -> UIColor? {
        guard let hex, let value = Int(hex.dropFirst(), radix: 16) else { return nil }
        return UIColor(
            red: CGFloat(value >> 16 & 255) / 255,
            green: CGFloat(value >> 8 & 255) / 255,
            blue: CGFloat(value & 255) / 255,
            alpha: 1
        )
    }
}

/// The page, with its own bar and Apple's swipe from the edge to go back.
class CatalogsViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(CatalogsBarPlugin())
        bridge?.registerPluginInstance(CatalogsPhonePlugin())
        bridge?.registerPluginInstance(CatalogsSharePlugin())
        bridge?.registerPluginInstance(CatalogsWidgetsPlugin())
        webView?.allowsBackForwardNavigationGestures = true
        webView?.allowsLinkPreview = false
    }
}
