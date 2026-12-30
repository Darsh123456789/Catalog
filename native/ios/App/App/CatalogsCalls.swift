import AVFAudio
import CallKit
import PushKit
import UIKit

/// Who a call is with, for a page that finds one already going.
struct CallAbout {
    var booth = ""
    var name = ""
    var photo = ""
}

/// Something in Swift that can carry a call's sound. `Voice` in CatalogsLine.swift is the one
/// there is. It's looked up by name, so the app builds with or without it.
protocol CallSound: AnyObject {
    static var current: CallSound { get }
    /// An incoming voice call can stay out of the page.
    var ready: Bool { get }
    /// The page is about to start a call here.
    var expected: Bool { get }
    var hasSound: Bool { get }
    /// Never leaves it to the page. For test builds.
    var alwaysAlone: Bool { get }
    func has(_ id: String) -> Bool
    /// Sets the sound up for a call. CallKit turns it on afterwards.
    func prepare()
    func activated(_ session: AVAudioSession)
    func deactivated(_ session: AVAudioSession)
    func activateAlone()
    func answer(_ id: String, pass: String, about: CallAbout, _ done: @escaping (Bool) -> Void)
    func mute(_ id: String, _ muted: Bool, fromPage: Bool)
    func hold(_ id: String, _ held: Bool)
    func hungUp(_ id: String)
    func close(_ id: String)
}

/// Makes a call from a friend ring like any phone call.
///
/// iOS won't let CallKit and a web page share the sound (AUDIO.md has the whole story). So there
/// are two ways, and each call goes one of them:
/// - Its sound is in Swift. Then CallKit keeps it from start to finish. These are voice calls,
///   in a build where CATALOGS_CALLS is "stay".
/// - It lives in the page. CallKit does the ringing. Once someone answers and Catalogs is in
///   front of them, CallKit lets go and the page picks up.
///
/// Everything here runs on the main queue.
final class Calls: NSObject, PKPushRegistryDelegate, CXProviderDelegate, CXCallObserverDelegate {
    static let shared = Calls()
    /// The server's "call" is no use after this long.
    private static let tooLate: TimeInterval = 40
    /// The same as NO_ANSWER in app/components/Phone.tsx.
    private static let noAnswer: TimeInterval = 45

    private final class Ring {
        let id: String
        let uuid: UUID
        let booth: String
        let video: Bool
        let outgoing: Bool
        var answered = false
        /// Turns this one call down or answers it, even with nobody signed in here. It came with the ring.
        var pass = ""
        var about = CallAbout()
        /// CallKit keeps this one, because its sound is in Swift.
        let stays: Bool
        var held = false
        var connected = false

        init(id: String, uuid: UUID, booth: String, video: Bool, outgoing: Bool, stays: Bool) {
            self.stays = stays
            self.id = id
            self.uuid = uuid
            self.booth = booth
            self.video = video
            self.outgoing = outgoing
        }
    }

    private var registry: PKPushRegistry?
    private var provider: CXProvider?
    private let controller = CXCallController()
    private let observer = CXCallObserver()
    private let sound: CallSound? = Build.callsStay
        ? (NSClassFromString("CatalogsVoice") as? CallSound.Type)?.current : nil
    /// The one call CallKit has. The server never lets a second one through.
    private var ring: Ring?
    /// The call the page has.
    private var inPage: String?
    /// Calls that are done with, in case the news about one arrives out of order.
    private var over: [String] = []
    private var stay = UIBackgroundTaskIdentifier.invalid

    /// CallKit is there to turn the sound on.
    var running: Bool { provider != nil }

    /// Where the server sends calls.
    var token: String? {
        registry?.pushToken(for: .voIP).map(Phone.hex)
    }

    func start() {
        guard provider == nil else { return }
        let setup = CXProviderConfiguration()
        setup.supportsVideo = true
        setup.maximumCallGroups = 1
        setup.maximumCallsPerCallGroup = 1
        setup.supportedHandleTypes = [.generic]
        setup.includesCallsInRecents = true
        setup.iconTemplateImageData = icon()
        let provider = CXProvider(configuration: setup)
        provider.setDelegate(self, queue: nil)
        self.provider = provider
        observer.setDelegate(self, queue: nil)

        // Always, even after signing out. A call that iOS wakes the app for has to find this here.
        let registry = PKPushRegistry(queue: .main)
        registry.delegate = self
        self.registry = registry
        listen()
        NotificationCenter.default.addObserver(
            self, selector: #selector(inFront), name: UIApplication.didBecomeActiveNotification, object: nil
        )
    }

    func listen() {
        registry?.desiredPushTypes = [.voIP]
    }

    func forget() {
        registry?.desiredPushTypes = []
        if let ring {
            sound?.close(ring.id)
            finish(ring, .failed)
        }
        inPage = nil
    }

    // MARK: - What the page says

    func started(_ id: String, booth: String, name: String, video: Bool, outgoing: Bool) {
        inPage = id
        var uuid = UUID(uuidString: id) ?? UUID()
        if let ring, ring.id == id {
            // Answered with the button in the page while the phone was ringing too.
            guard !ring.answered, !ring.outgoing else { return }
            ring.answered = true
            if ring.stays {
                controller.request(CXTransaction(action: CXAnswerCallAction(call: ring.uuid))) { _ in }
                return
            }
            finish(ring, .answeredElsewhere)
            uuid = UUID() // CallKit is done with the other one.
        }
        // A call you make, or one you answered in the page before the phone could ring. CallKit
        // only has these two kinds, and as an incoming one it would ring now.
        if let sound, !video, sound.expected || sound.has(id) {
            let ring = Ring(id: id, uuid: uuid, booth: booth, video: video, outgoing: true, stays: true)
            ring.answered = !outgoing
            self.ring = ring
            let action = CXStartCallAction(call: ring.uuid, handle: CXHandle(type: .generic, value: booth))
            action.isVideo = video
            controller.request(CXTransaction(action: action)) { error in
                DispatchQueue.main.async { [self] in
                    guard self.ring === ring else { return }
                    if error != nil {
                        self.ring = nil
                        sound.activateAlone()
                    } else {
                        provider?.reportCall(with: ring.uuid, updated: details(name, booth, video, holds: true))
                    }
                }
            }
        }
    }

    func connected(_ id: String) {
        guard let ring, ring.id == id, ring.outgoing, !ring.connected else { return }
        ring.connected = true
        provider?.reportOutgoingCall(with: ring.uuid, connectedAt: nil)
    }

    func ended(_ id: String) {
        if inPage == id { inPage = nil }
        remember(id)
        sound?.close(id)
        if let ring, ring.id == id { finish(ring, ring.answered || ring.outgoing ? .remoteEnded : .unanswered) }
    }

    // MARK: - What the sound says

    /// The mute button in the page was pressed. Apple's call screen has one too.
    func mute(_ id: String, _ muted: Bool) {
        guard let ring, ring.id == id, ring.stays else { return }
        controller.request(CXTransaction(action: CXSetMutedCallAction(call: ring.uuid, muted: muted))) { _ in }
    }

    /// The call broke, or the other side is gone, and the page may not know.
    func lost(_ id: String, booth: String) {
        remember(id)
        if let ring, ring.id == id { finish(ring, .remoteEnded) }
        Phone.shared.tell("call", ["action": "hangup", "id": id, "boothId": booth, "video": false])
    }

    /// Now and then iOS forgets to turn a call's sound on (developer.apple.com/forums/thread/783870).
    /// Apple's engineer suggests setting the provider up again, then trying by ourselves.
    func expectSound(_ id: String) {
        DispatchQueue.main.asyncAfter(deadline: .now() + 3) { [self] in
            guard let sound, sound.has(id), !sound.hasSound, ring?.held != true else { return }
            freshen()
            sound.activateAlone()
        }
    }

    /// Harmless, and it's what Apple recommends before each call for the same reason.
    private func freshen() {
        guard let provider else { return }
        let same = provider.configuration
        provider.configuration = same
    }

    // MARK: - What the server says

    func pushRegistry(_ registry: PKPushRegistry, didUpdate pushCredentials: PKPushCredentials, for type: PKPushType) {
        Phone.shared.settle()
    }

    func pushRegistry(_ registry: PKPushRegistry, didInvalidatePushTokenFor type: PKPushType) {
        Phone.shared.settle()
    }

    /// iOS closes the app, and after a few times stops waking it, unless every one of these
    /// tells CallKit about a call before this method returns. So each path below does, whatever arrived.
    func pushRegistry(
        _ registry: PKPushRegistry,
        didReceiveIncomingPushWith payload: PKPushPayload,
        for type: PKPushType,
        completion: @escaping () -> Void
    ) {
        guard type == .voIP else { return completion() }
        arrived(payload.dictionaryPayload, completion)
    }

    /// Also where a test build puts a ring it made up. See CatalogsLineTest.swift.
    func arrived(_ said: [AnyHashable: Any], _ completion: @escaping () -> Void) {
        let id = said["id"] as? String ?? ""
        // The call's own ID, so news about the same call always finds it.
        let uuid = ring.flatMap { $0.id == id ? $0.uuid : nil } ?? UUID(uuidString: id) ?? UUID()
        if said["kind"] as? String == "call", !id.isEmpty {
            incoming(said, id, uuid, completion)
        } else {
            // They hung up, or it's something this version doesn't know.
            hungUp(id, uuid, completion)
        }
    }

    private func incoming(_ said: [AnyHashable: Any], _ id: String, _ uuid: UUID, _ done: @escaping () -> Void) {
        let name = said["name"] as? String ?? ""
        let booth = said["booth"] as? String ?? ""
        let video = said["video"] as? String == "1"
        let sent = (said["sent"] as? String).flatMap(Double.init) ?? 0
        let age = max(0, Date().timeIntervalSince1970 - sent / 1000)
        let stays = !video && sound?.ready == true
        // A call that's only on its way to the page has to look like a video call. Those are the
        // ones iOS opens the app for. Voice calls stay on the lock screen, where there's no page.
        let update = details(name, booth, !stays, holds: stays)

        var reason: CXCallEndedReason?
        if inPage == id, ring?.id != id { reason = .answeredElsewhere }
        else if over.contains(id) { reason = .remoteEnded }
        else if age > Self.tooLate { reason = .unanswered }
        if let reason { return report(uuid, update, endedBecause: reason, done) }

        // The same call twice. CallKit turns the second one away, which counts.
        if let ring, ring.id == id { return report(uuid, update, endedBecause: nil, done) }

        if let ring {
            sound?.hungUp(ring.id)
            finish(ring, .unanswered)
        }
        let new = Ring(id: id, uuid: uuid, booth: booth, video: video, outgoing: false, stays: stays)
        new.pass = said["pass"] as? String ?? ""
        new.about = CallAbout(booth: booth, name: name, photo: said["photo"] as? String ?? "")
        ring = new
        keepAwake()
        freshen()
        provider?.reportNewIncomingCall(with: uuid, update: update) { error in
            DispatchQueue.main.async { [self] in
                // A Focus is on, or iOS won't ring for another reason. Then it's simply not answered.
                if error != nil, ring === new { ring = nil }
                done()
            }
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + max(1, Self.noAnswer - age)) { [self] in
            if ring === new, !new.answered { finish(new, .unanswered) }
        }
    }

    private func hungUp(_ id: String, _ uuid: UUID, _ done: @escaping () -> Void) {
        remember(id)
        sound?.close(id)
        if let ring, ring.id == id { self.ring = nil }
        report(uuid, details("Catalogs", "", false), endedBecause: .remoteEnded, done)
    }

    /// Tells CallKit about a call, and takes it straight back if there's a reason to.
    private func report(
        _ uuid: UUID, _ update: CXCallUpdate, endedBecause reason: CXCallEndedReason?, _ done: @escaping () -> Void
    ) {
        provider?.reportNewIncomingCall(with: uuid, update: update) { _ in
            DispatchQueue.main.async { [self] in
                if let reason { provider?.reportCall(with: uuid, endedAt: nil, reason: reason) }
                done()
            }
        }
    }

    // MARK: - What the person does on the phone's own call screen

    func providerDidReset(_ provider: CXProvider) {
        if let ring { sound?.hungUp(ring.id) }
        ring = nil
        rest()
    }

    func provider(_ provider: CXProvider, perform action: CXAnswerCallAction) {
        guard let ring, ring.uuid == action.callUUID else { return action.fail() }
        let fromPage = ring.answered
        ring.answered = true
        if ring.stays {
            sound?.prepare()
            action.fulfill()
            keepAwake()
            if !fromPage { pickUp(ring) }
            return
        }
        action.fulfill()
        keepAwake()
        inFront()
        // They answered, and then never unlocked the phone.
        DispatchQueue.main.asyncAfter(deadline: .now() + 30) { [self] in
            guard self.ring === ring else { return }
            finish(ring, .failed)
            decline(ring)
        }
    }

    /// Answered on the call screen, with the sound in Swift. If Catalogs is in front of them the
    /// page takes it. Otherwise the page is asleep or isn't there, and Swift passes the first messages.
    private func pickUp(_ ring: Ring) {
        if UIApplication.shared.applicationState == .active, sound?.alwaysAlone != true { return askPage(ring) }
        sound?.answer(ring.id, pass: ring.pass, about: ring.about) { [self] took in
            guard self.ring === ring else { return }
            if !took { askPage(ring) }
        }
    }

    private func askPage(_ ring: Ring) {
        tell("answer", ring)
        // The page never came, or couldn't.
        DispatchQueue.main.asyncAfter(deadline: .now() + 30) { [self] in
            guard self.ring === ring, sound?.has(ring.id) != true else { return }
            finish(ring, .failed)
            decline(ring)
        }
    }

    /// Catalogs is on the screen. If a call was answered, this is where the page takes it.
    @objc private func inFront() {
        guard let ring, !ring.stays, ring.answered,
              UIApplication.shared.applicationState == .active else { return }
        // A moment for iOS to finish answering, then another for it to let go of the microphone.
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) { [self] in
            guard self.ring === ring else { return }
            finish(ring, .remoteEnded)
            inPage = ring.id
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { [self] in
                // They may have hung up in that moment.
                if inPage == ring.id { tell("answer", ring) }
            }
        }
    }

    func provider(_ provider: CXProvider, perform action: CXEndCallAction) {
        if let ring, ring.uuid == action.callUUID {
            self.ring = nil
            remember(ring.id)
            if inPage == ring.id { inPage = nil }
            keepAwake()
            sound?.hungUp(ring.id)
            if ring.answered || ring.outgoing { tell("hangup", ring) } else { decline(ring) }
        }
        action.fulfill()
    }

    func provider(_ provider: CXProvider, perform action: CXSetMutedCallAction) {
        if let ring, ring.uuid == action.callUUID {
            if ring.stays {
                sound?.mute(ring.id, action.isMuted, fromPage: false)
            } else {
                tell("mute", ring, muted: action.isMuted)
            }
        }
        action.fulfill()
    }

    /// A normal phone call came in and they took it, or it's over and we're back.
    func provider(_ provider: CXProvider, perform action: CXSetHeldCallAction) {
        guard let ring, ring.uuid == action.callUUID, ring.stays else { return action.fail() }
        ring.held = action.isOnHold
        sound?.hold(ring.id, action.isOnHold)
        action.fulfill()
        if !action.isOnHold { expectSound(ring.id) }
    }

    /// When the other person ends that phone call, iOS leaves ours on hold until someone taps
    /// it (developer.apple.com/forums/thread/762059). So we take it back ourselves.
    func callObserver(_ callObserver: CXCallObserver, callChanged call: CXCall) {
        guard call.hasEnded, let ring, ring.held, call.uuid != ring.uuid else { return }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.7) { [self] in
            guard self.ring === ring, ring.held,
                  !observer.calls.contains(where: { !$0.hasEnded && $0.uuid != ring.uuid }) else { return }
            freshen()
            controller.request(CXTransaction(action: CXSetHeldCallAction(call: ring.uuid, onHold: false))) { _ in }
        }
    }

    func provider(_ provider: CXProvider, didActivate audioSession: AVAudioSession) {
        sound?.activated(audioSession)
    }

    func provider(_ provider: CXProvider, didDeactivate audioSession: AVAudioSession) {
        sound?.deactivated(audioSession)
    }

    func provider(_ provider: CXProvider, perform action: CXStartCallAction) {
        sound?.prepare()
        action.fulfill()
        provider.reportOutgoingCall(with: action.callUUID, startedConnectingAt: nil)
    }

    // MARK: - The small things

    private func tell(_ action: String, _ ring: Ring, muted: Bool? = nil) {
        var data: [String: Any] = ["action": action, "id": ring.id, "boothId": ring.booth, "video": ring.video, "native": ring.stays]
        if let muted { data["muted"] = muted }
        Phone.shared.tell("call", data)
    }

    /// The page may not be there to pass this on, so the server hears it from here as well.
    /// Otherwise the caller would go on ringing. Hearing it twice does no harm.
    private func decline(_ ring: Ring) {
        tell("decline", ring)
        guard !ring.pass.isEmpty, let url = URL(string: "https://\(Phone.site)/api/decline") else { return }
        var request = URLRequest(url: url, timeoutInterval: 15)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try? JSONSerialization.data(withJSONObject: ["id": ring.id, "pass": ring.pass])
        URLSession.shared.dataTask(with: request).resume()
    }

    private func finish(_ ring: Ring, _ reason: CXCallEndedReason) {
        provider?.reportCall(with: ring.uuid, endedAt: nil, reason: reason)
        if self.ring === ring { self.ring = nil }
    }

    private func remember(_ id: String) {
        guard !id.isEmpty, !over.contains(id) else { return }
        over = over.suffix(19) + [id]
    }

    /// `holds` lets a normal phone call put this one on hold. The page can't do that.
    private func details(_ name: String, _ booth: String, _ video: Bool, holds: Bool = false) -> CXCallUpdate {
        let update = CXCallUpdate()
        update.localizedCallerName = name.isEmpty ? "Catalogs" : name
        // Kept in Recents, so a tap there can open the booth.
        update.remoteHandle = CXHandle(type: .generic, value: booth.isEmpty ? "Catalogs" : booth)
        update.hasVideo = video
        update.supportsHolding = holds
        update.supportsGrouping = false
        update.supportsUngrouping = false
        update.supportsDTMF = false
        return update
    }

    /// Time to finish, if iOS had only just woken the app.
    private func keepAwake() {
        rest()
        stay = UIApplication.shared.beginBackgroundTask(withName: "Call") { [weak self] in self?.rest() }
        let mine = stay
        DispatchQueue.main.asyncAfter(deadline: .now() + 25) { [self] in if stay == mine { rest() } }
    }

    private func rest() {
        guard stay != .invalid else { return }
        UIApplication.shared.endBackgroundTask(stay)
        stay = .invalid
    }

    /// The mark, 40 points wide. iOS only uses its outline and picks the color.
    private func icon() -> Data? {
        guard let mark = UIImage(named: "Mark") else { return nil }
        let format = UIGraphicsImageRendererFormat()
        format.scale = 3
        format.opaque = false
        let box = CGRect(x: 0, y: 0, width: 40, height: 40)
        return UIGraphicsImageRenderer(bounds: box, format: format).pngData { _ in mark.draw(in: box) }
    }
}
