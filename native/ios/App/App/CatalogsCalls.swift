import AVFAudio
import CallKit
import PushKit
import UIKit

/// Makes a call from a friend ring like any phone call.
///
/// The call itself lives in the page, and iOS won't let CallKit and a web page share the sound
/// (AUDIO.md has the whole story). So CallKit does the ringing. Once someone answers and Catalogs
/// is in front of them, CallKit lets go and the page picks up. `Build.callsStay` keeps CallKit on
/// for the whole call instead, for the day the sound no longer comes from the page.
///
/// Everything here runs on the main queue.
final class Calls: NSObject, PKPushRegistryDelegate, CXProviderDelegate {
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
        /// Turns this one call down, even with nobody signed in here. It came with the ring.
        var pass = ""

        init(id: String, uuid: UUID, booth: String, video: Bool, outgoing: Bool) {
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
    /// The one call CallKit has. The server never lets a second one through.
    private var ring: Ring?
    /// The call the page has.
    private var inPage: String?
    /// Calls that are done with, in case the news about one arrives out of order.
    private var over: [String] = []
    private var stay = UIBackgroundTaskIdentifier.invalid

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
        if let ring { finish(ring, .failed) }
        inPage = nil
    }

    // MARK: - What the page says

    func started(_ id: String, booth: String, name: String, video: Bool, outgoing: Bool) {
        inPage = id
        if let ring, ring.id == id {
            // Answered with the button in the page while the phone was ringing too.
            guard !ring.answered else { return }
            ring.answered = true
            if Build.callsStay {
                controller.request(CXTransaction(action: CXAnswerCallAction(call: ring.uuid))) { _ in }
            } else {
                finish(ring, .answeredElsewhere)
            }
        } else if Build.callsStay, outgoing {
            let ring = Ring(id: id, uuid: UUID(uuidString: id) ?? UUID(), booth: booth, video: video, outgoing: true)
            self.ring = ring
            let action = CXStartCallAction(call: ring.uuid, handle: CXHandle(type: .generic, value: booth))
            action.isVideo = video
            controller.request(CXTransaction(action: action)) { error in
                DispatchQueue.main.async { [self] in
                    guard self.ring === ring else { return }
                    if error != nil { self.ring = nil } else {
                        provider?.reportCall(with: ring.uuid, updated: details(name, booth, video))
                    }
                }
            }
        }
    }

    func connected(_ id: String) {
        guard let ring, ring.id == id, ring.outgoing else { return }
        provider?.reportOutgoingCall(with: ring.uuid, connectedAt: nil)
    }

    func ended(_ id: String) {
        if inPage == id { inPage = nil }
        remember(id)
        if let ring, ring.id == id { finish(ring, ring.answered || ring.outgoing ? .remoteEnded : .unanswered) }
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
        let said = payload.dictionaryPayload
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
        // A call that's only on its way to the page has to look like a video call. Those are the
        // ones iOS opens the app for. Voice calls stay on the lock screen, where there's no page.
        let update = details(name, booth, Build.callsStay ? video : true)

        var reason: CXCallEndedReason?
        if inPage == id { reason = .answeredElsewhere }
        else if over.contains(id) { reason = .remoteEnded }
        else if age > Self.tooLate { reason = .unanswered }
        if let reason { return report(uuid, update, endedBecause: reason, done) }

        // The same call twice. CallKit turns the second one away, which counts.
        if let ring, ring.id == id { return report(uuid, update, endedBecause: nil, done) }

        if let ring { finish(ring, .unanswered) }
        let new = Ring(id: id, uuid: uuid, booth: booth, video: video, outgoing: false)
        new.pass = said["pass"] as? String ?? ""
        ring = new
        keepAwake()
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
        ring = nil
        rest()
    }

    func provider(_ provider: CXProvider, perform action: CXAnswerCallAction) {
        guard let ring, ring.uuid == action.callUUID else { return action.fail() }
        let fromPage = ring.answered
        ring.answered = true
        if Build.callsStay {
            prepareSound(video: ring.video)
            action.fulfill()
            if !fromPage { tell("answer", ring) }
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

    /// Catalogs is on the screen. If a call was answered, this is where the page takes it.
    @objc private func inFront() {
        guard !Build.callsStay, let ring, ring.answered,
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
            if ring.answered || ring.outgoing { tell("hangup", ring) } else { decline(ring) }
        }
        action.fulfill()
    }

    func provider(_ provider: CXProvider, perform action: CXSetMutedCallAction) {
        if let ring, ring.uuid == action.callUUID { tell("mute", ring, muted: action.isMuted) }
        action.fulfill()
    }

    func provider(_ provider: CXProvider, perform action: CXStartCallAction) {
        prepareSound(video: action.isVideo)
        action.fulfill()
        provider.reportOutgoingCall(with: action.callUUID, startedConnectingAt: nil)
    }

    // MARK: - The small things

    private func tell(_ action: String, _ ring: Ring, muted: Bool? = nil) {
        var data: [String: Any] = ["action": action, "id": ring.id, "boothId": ring.booth, "video": ring.video]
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

    private func details(_ name: String, _ booth: String, _ video: Bool) -> CXCallUpdate {
        let update = CXCallUpdate()
        update.localizedCallerName = name.isEmpty ? "Catalogs" : name
        // Kept in Recents, so a tap there can open the booth.
        update.remoteHandle = CXHandle(type: .generic, value: booth.isEmpty ? "Catalogs" : booth)
        update.hasVideo = video
        update.supportsHolding = false
        update.supportsGrouping = false
        update.supportsUngrouping = false
        update.supportsDTMF = false
        return update
    }

    /// CallKit turns the sound on itself, with whatever is set here when the action is fulfilled.
    private func prepareSound(video: Bool) {
        try? AVAudioSession.sharedInstance().setCategory(.playAndRecord, mode: video ? .videoChat : .voiceChat)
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
