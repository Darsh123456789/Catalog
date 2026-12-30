import AVFoundation
import Capacitor
import UIKit

/// The one call whose sound is in Swift, and who is looking after it. The page does while it's
/// on the screen. When the phone is locked or Catalogs is in the background the page sleeps,
/// and `LineTalk` carries on alone.
///
/// CatalogsCalls.swift finds this by its name, so the app also builds without the CatalogsLine files.
/// Everything here runs on the main queue.
@objc(CatalogsVoice)
final class Voice: NSObject, CallSound {
    static let shared = Voice()
    static var current: CallSound { shared }
    /// The page said it knows how to use this. An older page doesn't, and gets its calls the old way.
    private static let knowsKey = "catalogs-line"
    /// As long as anyone would wait for a voice to come back. The page gives up sooner.
    private static let patience: TimeInterval = 50

    private final class Talk {
        let id: String
        let isCaller: Bool
        let engine: LineVoice
        var about: CallAbout
        var post: LinePost?
        var alone: LineTalk?
        var state = "connecting"
        var since: Date?
        var muted = false
        var held = false

        init(id: String, isCaller: Bool, engine: LineVoice, about: CallAbout) {
            self.id = id
            self.isCaller = isCaller
            self.engine = engine
            self.about = about
        }
    }

    private let sound = LineSound()
    private var talk: Talk?
    /// The page has asked for the microphone, so a call is about to start here.
    private(set) var expected = false
    /// Answered on the call screen, and waiting for a key.
    private var answering: String?
    private var giveUp = 0
    private weak var plugin: CatalogsLinePlugin?

    override private init() {
        super.init()
        sound.changed = { [weak self] in self?.tellExtras() }
        let center = NotificationCenter.default
        center.addObserver(self, selector: #selector(away), name: UIApplication.didEnterBackgroundNotification, object: nil)
        #if DEBUG
        LineTest.start(self)
        #endif
        center.addObserver(self, selector: #selector(back), name: UIApplication.didBecomeActiveNotification, object: nil)
    }

    private var site: URL {
        #if DEBUG
        if let test = LineTest.site { return test }
        #endif
        return URL(string: "https://\(Phone.site)")!
    }

    // MARK: - What the page asks for

    func attach(_ plugin: CatalogsLinePlugin) { self.plugin = plugin }

    /// `knows` is false when the site wants its calls the old way again. That needs no new app.
    func greet(knows: Bool) -> [String: Any] {
        UserDefaults.standard.set(knows, forKey: Self.knowsKey)
        var said: [String: Any] = ["native": Build.callsStay]
        guard let talk else { return said }
        var call: [String: Any] = [
            "id": talk.id, "caller": talk.isCaller, "state": talk.state,
            "boothId": talk.about.booth, "name": talk.about.name, "photo": talk.about.photo
        ]
        call.merge(extras(talk)) { _, new in new }
        if let since = talk.since { call["seconds"] = Int(Date().timeIntervalSince(since)) }
        said["call"] = call
        return said
    }

    func microphone(_ done: @escaping (Bool) -> Void) {
        expected = true
        AVCaptureDevice.requestAccess(for: .audio) { yes in
            DispatchQueue.main.async { [self] in
                if !yes { expected = false }
                done(yes)
            }
        }
        // A call that never came of it.
        DispatchQueue.main.asyncAfter(deadline: .now() + 20) { [self] in if talk == nil { expected = false } }
    }

    func start(id: String, isCaller: Bool, ice: [[String: Any]], key: String?, about: CallAbout) -> Bool {
        if let talk {
            if talk.id == id { return true }
            end(talk)
        }
        guard begin(id, isCaller, ice, about) else { return false }
        if let key { talk?.post = LinePost(site: site, call: id, key: key) }
        if UIApplication.shared.applicationState == .background { away() }
        return true
    }

    /// For the page, which can't have it while `LineTalk` is in charge. Two would talk over each other.
    func engine(_ id: String) -> LineVoice? {
        talk.flatMap { $0.id == id && $0.alone == nil ? $0.engine : nil }
    }

    /// From either mute button. Each has to show what the other did.
    func mute(_ id: String, _ muted: Bool, fromPage: Bool) {
        guard let talk, talk.id == id, talk.muted != muted else { return }
        talk.muted = muted
        talk.engine.silent = muted || talk.held
        if fromPage { Calls.shared.mute(id, muted) } else { tellExtras() }
    }

    func speaker(_ on: Bool) {
        guard talk != nil else { return }
        sound.speaker(on)
        tellExtras()
    }

    /// The page hung up, or heard that they did.
    func close(_ id: String) {
        expected = false
        if answering == id { answering = nil }
        if let talk, talk.id == id { end(talk) }
    }

    // MARK: - What CallKit asks for (CallSound)

    /// Whether an incoming voice call can stay in Swift. With no page that knows about it, or
    /// with the microphone not allowed yet, the call goes to the page as before. iOS can't ask
    /// about the microphone on a locked phone.
    var ready: Bool {
        UserDefaults.standard.bool(forKey: Self.knowsKey)
            && AVCaptureDevice.authorizationStatus(for: .audio) == .authorized
    }

    var alwaysAlone: Bool {
        #if DEBUG
        return LineTest.alone
        #else
        return false
        #endif
    }

    func has(_ id: String) -> Bool { talk?.id == id || answering == id }

    func prepare() { sound.prepare() }

    func activated(_ session: AVAudioSession) { sound.activated(session) }

    func deactivated(_ session: AVAudioSession) { sound.deactivated(session) }

    var hasSound: Bool { sound.on }

    func activateAlone() {
        if let talk, !talk.held { sound.activateAlone() }
    }

    func hold(_ id: String, _ held: Bool) {
        guard let talk, talk.id == id else { return }
        talk.held = held
        talk.engine.silent = held || talk.muted
        if held { sound.quiet() } else { sound.prepare() }
        tellExtras()
    }

    /// Answered on a locked phone, or with Catalogs closed. `done(false)` means the page has to do it.
    func answer(_ id: String, pass: String, about: CallAbout, _ done: @escaping (Bool) -> Void) {
        guard !pass.isEmpty, talk == nil else { return done(talk?.id == id) }
        answering = id
        LinePost.answer(site: site, call: id, pass: pass) { [self] post, ice in
            // They hung up in that moment.
            guard answering == id else {
                post?.leave()
                return done(true)
            }
            answering = nil
            guard let post else { return done(false) }
            guard begin(id, false, ice, about) else {
                post.leave()
                return done(false)
            }
            talk?.post = post
            // The page may have come to the front while we asked. It still can't have this call's first messages.
            takeOver()
            // Tells a page that's already there. One that loads later asks with `state`.
            plugin?.notifyListeners("picked", data: ["id": id], retainUntilConsumed: false)
            done(true)
        }
    }

    /// Hung up on the call screen. The server hears it from here, as the page may be asleep.
    func hungUp(_ id: String) {
        if answering == id { answering = nil }
        guard let talk, talk.id == id else { return }
        talk.post?.leave()
        end(talk)
    }

    // MARK: - The call itself

    private func begin(_ id: String, _ isCaller: Bool, _ ice: [[String: Any]], _ about: CallAbout) -> Bool {
        guard let engine = LineVoice(isCaller: isCaller, ice: ice) else { return false }
        let talk = Talk(id: id, isCaller: isCaller, engine: engine, about: about)
        self.talk = talk
        expected = false
        engine.onCandidate = { [weak self, weak talk] candidate in
            guard let self, let talk else { return }
            if let alone = talk.alone {
                alone.say(candidate: candidate)
            } else {
                plugin?.notifyListeners("candidate", data: ["id": id, "candidate": candidate], retainUntilConsumed: false)
            }
        }
        engine.onState = { [weak self, weak talk] state in
            if let self, let talk { heard(state, talk) }
        }
        sound.near = true
        if isCaller { sound.ring(true) }
        // With CallKit, it turns the sound on. Without it there's nobody else to.
        if !Calls.shared.running { sound.activateAlone() } else { Calls.shared.expectSound(id) }
        wait(talk)
        return true
    }

    private func heard(_ state: String, _ talk: Talk) {
        talk.state = state
        if state == "connected" {
            sound.ring(false)
            if talk.since == nil { talk.since = Date() }
            talk.post?.pace = 4
            giveUp += 1
            Calls.shared.connected(talk.id)
            if UIApplication.shared.applicationState == .active { back() }
        } else {
            talk.post?.pace = 1
            wait(talk)
            if state == "failed" { talk.alone?.broke() }
        }
        plugin?.notifyListeners("state", data: ["id": talk.id, "state": state], retainUntilConsumed: false)
    }

    /// Nobody may be looking, so a call that has gone quiet can't be left running.
    private func wait(_ talk: Talk) {
        giveUp += 1
        let mine = giveUp
        DispatchQueue.main.asyncAfter(deadline: .now() + Self.patience) { [weak self, weak talk] in
            guard let self, let talk, self.talk === talk, giveUp == mine else { return }
            talk.post?.leave()
            lost(talk)
        }
    }

    /// Ends it here, on the call screen and in the page.
    private func lost(_ talk: Talk) {
        end(talk)
        Calls.shared.lost(talk.id, booth: talk.about.booth)
    }

    private func end(_ talk: Talk) {
        guard self.talk === talk else { return }
        self.talk = nil
        giveUp += 1
        talk.post?.stop()
        talk.alone = nil
        talk.engine.close()
        sound.finish()
    }

    /// The page is going to sleep.
    @objc private func away() { takeOver() }

    private func takeOver() {
        guard let talk, talk.alone == nil, let post = talk.post else { return }
        post.pace = talk.state == "connected" ? 4 : 0.7
        post.over = { [weak self, weak talk] in
            if let self, let talk { lost(talk) }
        }
        let alone = LineTalk(talk.engine, post, isCaller: talk.isCaller)
        talk.alone = alone
        alone.start()
    }

    /// The page is up again. It hears that it's in charge, but a call still being set up stays
    /// with us, because the page missed the beginning.
    @objc private func back() {
        guard let talk, talk.alone != nil, talk.state == "connected" else { return }
        talk.alone?.stop()
        talk.alone = nil
    }

    /// A page that has just loaded, or woken up, asks to look after the call.
    func resume(_ id: String) -> Bool {
        guard let talk, talk.id == id else { return false }
        if UIApplication.shared.applicationState != .background { back() }
        return true
    }

    #if DEBUG
    /// A whole call with no page and no CallKit, for the simulated phones.
    func pretend(_ id: String, isCaller: Bool, key: String) {
        guard begin(id, isCaller, [], CallAbout(name: "Test")) else { return }
        talk?.post = LinePost(site: site, call: id, key: key)
        takeOver()
    }

    func measure(_ done: @escaping ([String: Any]) -> Void) {
        guard let talk else { return done(["state": "none"]) }
        let state = talk.state
        talk.engine.measure { found in
            var said = found.filter { $0.value is NSNumber || $0.value is String }
            said["state"] = state
            done(said)
        }
    }
    #endif

    private func extras(_ talk: Talk) -> [String: Any] {
        ["muted": talk.muted, "held": talk.held, "speaker": sound.loud]
    }

    private func tellExtras() {
        guard let talk else { return }
        var data = extras(talk)
        data["id"] = talk.id
        plugin?.notifyListeners("extras", data: data, retainUntilConsumed: false)
    }
}

/// What lib/line-native.ts uses in place of the browser's RTCPeerConnection, and nothing more.
/// A build where calls don't stay in CallKit says so in `state`, and the page keeps its own way.
@objc(CatalogsLinePlugin)
public class CatalogsLinePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "CatalogsLinePlugin"
    public let jsName = "CatalogsLine"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "state", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "mic", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "resume", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "offer", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "take", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "answer", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "candidate", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "mute", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "speaker", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "close", returnType: CAPPluginReturnPromise)
    ]

    override public func load() {
        DispatchQueue.main.async { Voice.shared.attach(self) }
    }

    @objc func state(_ call: CAPPluginCall) {
        let knows = call.getBool("knows") ?? false
        DispatchQueue.main.async { call.resolve(Voice.shared.greet(knows: knows)) }
    }

    @objc func mic(_ call: CAPPluginCall) {
        guard Build.callsStay else { return call.unavailable() }
        DispatchQueue.main.async { Voice.shared.microphone { call.resolve(["allowed": $0]) } }
    }

    @objc func start(_ call: CAPPluginCall) {
        guard Build.callsStay, let id = call.getString("id"), UUID(uuidString: id) != nil else { return call.unavailable() }
        let isCaller = call.getBool("caller") ?? false
        let ice = (call.getArray("ice") ?? []).compactMap { $0 as? [String: Any] }
        let key = call.getString("key")
        let about = CallAbout(
            booth: call.getString("boothId") ?? "", name: call.getString("name") ?? "", photo: call.getString("photo") ?? ""
        )
        DispatchQueue.main.async {
            if Voice.shared.start(id: id, isCaller: isCaller, ice: ice, key: key, about: about) {
                call.resolve(["ok": true])
            } else {
                call.reject("The call couldn't start.")
            }
        }
    }

    @objc func resume(_ call: CAPPluginCall) {
        let id = call.getString("id") ?? ""
        DispatchQueue.main.async { call.resolve(["going": Voice.shared.resume(id)]) }
    }

    @objc func offer(_ call: CAPPluginCall) {
        let restart = call.getBool("restart") ?? false
        with(call) { engine in engine.offer(restart: restart) { Self.give(call, $0) } }
    }

    @objc func take(_ call: CAPPluginCall) {
        let description: [String: Any] = ["type": call.getString("type") ?? "", "sdp": call.getString("sdp") ?? ""]
        with(call) { engine in
            engine.take(description) { took in
                if took { call.resolve(["ok": true]) } else { call.reject("That couldn't be used.") }
            }
        }
    }

    @objc func answer(_ call: CAPPluginCall) {
        with(call) { engine in engine.answer { Self.give(call, $0) } }
    }

    @objc func candidate(_ call: CAPPluginCall) {
        let candidate: [String: Any] = call.getObject("candidate") ?? [:]
        with(call) { engine in
            engine.add(candidate)
            call.resolve(["ok": true])
        }
    }

    @objc func mute(_ call: CAPPluginCall) {
        let id = call.getString("id") ?? ""
        let muted = call.getBool("muted") ?? false
        DispatchQueue.main.async {
            Voice.shared.mute(id, muted, fromPage: true)
            call.resolve(["ok": true])
        }
    }

    @objc func speaker(_ call: CAPPluginCall) {
        let on = call.getBool("on") ?? false
        DispatchQueue.main.async {
            Voice.shared.speaker(on)
            call.resolve(["ok": true])
        }
    }

    @objc func close(_ call: CAPPluginCall) {
        let id = call.getString("id") ?? ""
        DispatchQueue.main.async {
            Voice.shared.close(id)
            call.resolve(["ok": true])
        }
    }

    private func with(_ call: CAPPluginCall, _ work: @escaping (LineVoice) -> Void) {
        let id = call.getString("id") ?? ""
        DispatchQueue.main.async {
            guard let engine = Voice.shared.engine(id) else { return call.reject("Not now.") }
            work(engine)
        }
    }

    private static func give(_ call: CAPPluginCall, _ made: [String: Any]?) {
        if let made { call.resolve(made) } else { call.reject("That didn't work.") }
    }
}
