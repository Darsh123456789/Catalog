import SwiftUI
import Capacitor

@main
struct CapacitorApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) var appDelegate

    var body: some Scene {
        WindowGroup {
            CapacitorView()
                .ignoresSafeArea()
                .onOpenURL { url in
                    Phone.shared.open(link: url)
                    SceneDelegateProxy.shared.handle(openURL: url)
                }
                .onContinueUserActivity(NSUserActivityTypeBrowsingWeb) { activity in
                    if let url = activity.webpageURL { Phone.shared.open(link: url) }
                    SceneDelegateProxy.shared.handle(userActivity: activity)
                }
                .onContinueUserActivity("INStartCallIntent") { activity in
                    Phone.shared.open(recent: activity)
                }
        }
    }
}
