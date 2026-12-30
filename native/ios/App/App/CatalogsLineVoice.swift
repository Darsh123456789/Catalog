import AVFAudio
import UIKit
import WebRTC

/// One call's connection and sound, in Swift instead of in the page. Voice only: the two
/// picture lanes that lib/line.ts always offers are there, and stay empty.
///
/// WebRTC calls back on its own threads. Everything that leaves here is on the main queue.
final class LineVoice: NSObject, LineEngine, RTCPeerConnectionDelegate {
    private static let factory: RTCPeerConnectionFactory = {
        _ = RTCInitializeSSL()
        // The picture lanes need codecs to be turned down politely, though nothing is ever drawn.
        return RTCPeerConnectionFactory(
            encoderFactory: RTCDefaultVideoEncoderFactory(),
            decoderFactory: RTCDefaultVideoDecoderFactory(),
            audioDevice: pretendDevice
        )
    }()
    private static var pretendDevice: RTCAudioDevice? {
        #if DEBUG
        return LineTest.device
        #else
        return nil
        #endif
    }
    private static let plain = RTCMediaConstraints(mandatoryConstraints: nil, optionalConstraints: nil)

    private let pc: RTCPeerConnection
    private let track: RTCAudioTrack
    private var early: [[String: Any]] = []
    private var closed = false
    private(set) var remote = ""
    var described: Bool { !remote.isEmpty }
    var waiting: Bool { pc.signalingState == .haveLocalOffer }
    var onCandidate: (([String: Any]) -> Void)?
    /// connected, disconnected or failed.
    var onState: ((String) -> Void)?

    init?(isCaller: Bool, ice: [[String: Any]]) {
        let setup = RTCConfiguration()
        setup.sdpSemantics = .unifiedPlan
        // Finds a new way by itself when the phone moves between Wi-Fi and mobile data.
        setup.continualGatheringPolicy = .gatherContinually
        setup.iceServers = Self.servers(ice)
        guard let pc = Self.factory.peerConnection(with: setup, constraints: Self.plain, delegate: nil) else { return nil }
        self.pc = pc
        track = Self.factory.audioTrack(withTrackId: "mic")
        super.init()
        pc.delegate = self
        guard isCaller else { return }
        let voice = RTCRtpTransceiverInit()
        voice.direction = .sendRecv
        pc.addTransceiver(with: track, init: voice)
        // The same three lanes in the same order as LANES in lib/line.ts.
        for _ in 0..<2 {
            let empty = RTCRtpTransceiverInit()
            empty.direction = .inactive
            pc.addTransceiver(of: .video, init: empty)
        }
    }

    /// /api/ice gives what a browser takes, where "urls" is one address or several.
    private static func servers(_ ice: [[String: Any]]) -> [RTCIceServer] {
        ice.compactMap { one in
            let urls = one["urls"] as? [String] ?? (one["urls"] as? String).map { [$0] } ?? []
            guard !urls.isEmpty else { return nil }
            return RTCIceServer(urlStrings: urls, username: one["username"] as? String, credential: one["credential"] as? String)
        }
    }

    var silent: Bool {
        get { !track.isEnabled }
        set { track.isEnabled = !newValue }
    }

    func offer(restart: Bool, _ done: @escaping ([String: Any]?) -> Void) {
        if restart { pc.restartIce() }
        pc.offer(for: Self.plain) { [weak self] made, _ in self?.keep(made, "offer", done) }
    }

    func answer(_ done: @escaping ([String: Any]?) -> Void) {
        pc.answer(for: Self.plain) { [weak self] made, _ in self?.keep(made, "answer", done) }
    }

    private func keep(_ made: RTCSessionDescription?, _ type: String, _ done: @escaping ([String: Any]?) -> Void) {
        guard let made else { return DispatchQueue.main.async { done(nil) } }
        pc.setLocalDescription(made) { error in
            DispatchQueue.main.async { done(error == nil ? ["type": type, "sdp": made.sdp] : nil) }
        }
    }

    func take(_ description: [String: Any], _ done: @escaping (Bool) -> Void) {
        guard let sdp = description["sdp"] as? String, let type = description["type"] as? String,
              type == "offer" || type == "answer" else { return done(false) }
        pc.setRemoteDescription(RTCSessionDescription(type: type == "offer" ? .offer : .answer, sdp: sdp)) { error in
            DispatchQueue.main.async { [weak self] in
                guard let self, !closed, error == nil else { return done(false) }
                remote = sdp
                if type == "offer" { fill() }
                for candidate in early { put(candidate) }
                early = []
                done(true)
            }
        }
    }

    /// Our microphone goes in their first lane. The picture lanes are left empty.
    private func fill() {
        for lane in pc.transceivers {
            var failed: NSError?
            if lane.mediaType == .audio {
                if lane.sender.track == nil { lane.sender.track = track }
                lane.setDirection(.sendRecv, error: &failed)
            } else {
                lane.setDirection(.inactive, error: &failed)
            }
        }
    }

    func add(_ candidate: [String: Any]) {
        if described { put(candidate) } else if early.count < 200 { early.append(candidate) }
    }

    private func put(_ candidate: [String: Any]) {
        guard let sdp = candidate["candidate"] as? String, !sdp.isEmpty else { return }
        let line = Int32(clamping: candidate["sdpMLineIndex"] as? Int ?? 0)
        pc.add(RTCIceCandidate(sdp: sdp, sdpMLineIndex: line, sdpMid: candidate["sdpMid"] as? String)) { _ in }
    }

    func close() {
        guard !closed else { return }
        closed = true
        onCandidate = nil
        onState = nil
        pc.delegate = nil
        pc.close()
    }

    /// How much sound has arrived, for the tests.
    func measure(_ done: @escaping ([String: Any]) -> Void) {
        pc.statistics { report in
            let sound = report.statistics.values.first { $0.type == "inbound-rtp" && $0.values["kind"] as? String == "audio" }
            DispatchQueue.main.async { done(sound?.values ?? [:]) }
        }
    }

    // MARK: - RTCPeerConnectionDelegate

    func peerConnection(_ peerConnection: RTCPeerConnection, didChange newState: RTCPeerConnectionState) {
        let word: String
        switch newState {
        case .connected: word = "connected"
        case .disconnected: word = "disconnected"
        case .failed: word = "failed"
        default: return
        }
        DispatchQueue.main.async { [weak self] in self?.onState?(word) }
    }

    func peerConnection(_ peerConnection: RTCPeerConnection, didGenerate candidate: RTCIceCandidate) {
        var made: [String: Any] = ["candidate": candidate.sdp, "sdpMLineIndex": Int(candidate.sdpMLineIndex)]
        if let mid = candidate.sdpMid { made["sdpMid"] = mid }
        DispatchQueue.main.async { [weak self] in self?.onCandidate?(made) }
    }

    func peerConnection(_ peerConnection: RTCPeerConnection, didChange stateChanged: RTCSignalingState) {}
    func peerConnection(_ peerConnection: RTCPeerConnection, didChange newState: RTCIceConnectionState) {}
    func peerConnection(_ peerConnection: RTCPeerConnection, didChange newState: RTCIceGatheringState) {}
    func peerConnection(_ peerConnection: RTCPeerConnection, didAdd stream: RTCMediaStream) {}
    func peerConnection(_ peerConnection: RTCPeerConnection, didRemove stream: RTCMediaStream) {}
    func peerConnection(_ peerConnection: RTCPeerConnection, didRemove candidates: [RTCIceCandidate]) {}
    func peerConnection(_ peerConnection: RTCPeerConnection, didOpen dataChannel: RTCDataChannel) {}
    func peerConnectionShouldNegotiate(_ peerConnection: RTCPeerConnection) {}
}

/// The iPhone's sound during a call. CallKit turns it on and off. We only say how it should be
/// set, and tell WebRTC when it may use it.
///
/// Everything here runs on the main queue.
final class LineSound: NSObject, RTCAudioSessionDelegate {
    private let session = RTCAudioSession.sharedInstance()
    private var ringback: AVAudioPlayer?
    /// We turned it on ourselves, because nothing else was going to.
    private var ours = false
    private(set) var on = false
    private(set) var loud = false
    /// In a call, so the screen may go dark at your ear.
    var near = false { didSet { ear() } }
    var changed: (() -> Void)?

    override init() {
        super.init()
        session.useManualAudio = true
        session.isAudioEnabled = false
        session.ignoresPreferredAttributeConfigurationErrors = true
        session.add(self)
    }

    /// For a voice call, through the earpiece or whatever headphones are connected. This has to
    /// be set before CallKit turns the sound on, and doesn't turn it on itself.
    func prepare() {
        change { try session.setConfiguration(RTCAudioSessionConfiguration.webRTC()) }
    }

    /// CallKit turned the sound on.
    func activated(_ apple: AVAudioSession) {
        session.audioSessionDidActivate(apple)
        begin()
    }

    func deactivated(_ apple: AVAudioSession) {
        session.audioSessionDidDeactivate(apple)
        session.isAudioEnabled = false
        on = false
        ear()
    }

    /// Only where there's no CallKit, or it never came. See AUDIO.md.
    func activateAlone() {
        guard !on else { return }
        prepare()
        var worked = false
        change { try session.setActive(true); worked = true }
        guard worked else { return }
        ours = true
        begin()
    }

    func quiet() {
        session.isAudioEnabled = false
        on = false
        ear()
    }

    func finish() {
        ring(false)
        near = false
        speaker(false)
        session.isAudioEnabled = false
        if ours { change { try session.setActive(false) } }
        ours = false
        on = false
    }

    private func begin() {
        session.isAudioEnabled = true
        on = true
        if loud { speaker(true) }
        if ringback != nil { ringback?.play() }
        ear()
    }

    func speaker(_ want: Bool) {
        loud = want
        if on { change { try session.overrideOutputAudioPort(want ? .speaker : .none) } }
        ear()
    }

    /// The soft tone while you wait for them. The page must stay silent, as its sound would fight with ours.
    func ring(_ want: Bool) {
        guard want != (ringback != nil) else { return }
        ringback?.stop()
        ringback = nil
        guard want, let player = try? AVAudioPlayer(data: LineTone.ringback) else { return }
        player.numberOfLoops = -1
        ringback = player
        if on { player.play() }
    }

    private func change(_ work: () throws -> Void) {
        session.lockForConfiguration()
        defer { session.unlockForConfiguration() }
        do { try work() } catch { NSLog("Catalogs call sound: %@", error.localizedDescription) }
    }

    /// The screen goes dark at your ear, only while the sound is in the earpiece.
    private func ear() {
        let earpiece = session.currentRoute.outputs.contains { $0.portType == .builtInReceiver }
        UIDevice.current.isProximityMonitoringEnabled = near && on && earpiece
    }

    // MARK: - RTCAudioSessionDelegate

    func audioSessionDidChangeRoute(
        _ session: RTCAudioSession, reason: AVAudioSession.RouteChangeReason, previousRoute: AVAudioSessionRouteDescription
    ) {
        DispatchQueue.main.async { [self] in
            guard on else { return }
            // The speaker button on Apple's own call screen, or headphones coming and going.
            loud = session.currentRoute.outputs.contains { $0.portType == .builtInSpeaker }
            ear()
            changed?()
        }
    }

    /// iOS restarted its sound system, and everything set so far is gone.
    func audioSessionMediaServerReset(_ session: RTCAudioSession) {
        DispatchQueue.main.async { [self] in
            guard on else { return }
            session.isAudioEnabled = false
            prepare()
            if ours { change { try session.setActive(true) } }
            begin()
        }
    }

    /// WebRTC also says this each time the app comes to the front, so it has to be harmless.
    func audioSessionDidEndInterruption(_ session: RTCAudioSession, shouldResumeSession: Bool) {
        DispatchQueue.main.async { [self] in
            guard ours, on, !session.isActive else { return }
            change { try session.setActive(true) }
        }
    }
}

/// The waiting tone from ring() in lib/line.ts, made into a sound file in memory.
enum LineTone {
    static let ringback: Data = {
        let rate = 16_000
        var samples = [Int16](repeating: 0, count: Int(Double(rate) * 2.6))
        for (start, length) in [(0.0, 0.5), (0.35, 0.7)] {
            for step in 0..<Int(length * Double(rate)) {
                let at = Double(step) / Double(rate)
                let volume = 0.12 * min(1, at / 0.03) * exp(-4 * at / length)
                let index = Int(start * Double(rate)) + step
                samples[index] = Int16(clamping: Int(samples[index]) + Int(32_767 * volume * sin(2 * .pi * 392 * at)))
            }
        }
        var file = Data()
        func word(_ text: String) { file.append(contentsOf: text.utf8) }
        func number<Value: FixedWidthInteger>(_ value: Value) { withUnsafeBytes(of: value.littleEndian) { file.append(contentsOf: $0) } }
        word("RIFF"); number(UInt32(36 + samples.count * 2)); word("WAVEfmt ")
        number(UInt32(16)); number(UInt16(1)); number(UInt16(1))
        number(UInt32(rate)); number(UInt32(rate * 2)); number(UInt16(2)); number(UInt16(16))
        word("data"); number(UInt32(samples.count * 2))
        samples.forEach { number($0) }
        return file
    }()
}
