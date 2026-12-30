#if DEBUG
import AudioToolbox
import CallKit
import Foundation
import WebRTC

/// For test builds only. None of this is in the app people install.
///
/// Set these when starting the app on a simulator (SIMCTL_CHILD_ in front of each):
///   CATALOGS_TONE    The microphone hums at this many hertz, and what arrives is measured.
///   CATALOGS_SITE    Where to pass messages instead of the live site.
///   CATALOGS_CALL    An ID. Joins that call at once, with no page. CATALOGS_CALLER=1 makes the offer.
///   CATALOGS_KEY     The key for it.
///   CATALOGS_ALONE   Answers without the page, as if the phone was locked.
///   CATALOGS_ANSWER  Presses Answer two seconds after a pretend ring.
///
/// To pretend a ring arrived, put what the push would hold in Documents/ring.json and run
///   xcrun simctl spawn booted notifyutil -p com.catabooklog.catalogs.ring
enum LineTest {
    private static let asked = ProcessInfo.processInfo.environment
    static let site = asked["CATALOGS_SITE"].flatMap(URL.init(string:))
    static let alone = asked["CATALOGS_ALONE"] == "1"
    static let device: PretendSound? = asked["CATALOGS_TONE"].flatMap(Double.init).map(PretendSound.init)
    private static let folder = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
    private static let controller = CXCallController()

    static func start(_ voice: Voice) {
        guard !asked.keys.filter({ $0.hasPrefix("CATALOGS_") }).isEmpty else { return }
        CFNotificationCenterAddObserver(
            CFNotificationCenterGetDarwinNotifyCenter(), nil,
            { _, _, _, _, _ in DispatchQueue.main.async { LineTest.ring() } },
            "com.catabooklog.catalogs.ring" as CFString, nil, .deliverImmediately
        )
        if let call = asked["CATALOGS_CALL"], let key = asked["CATALOGS_KEY"] {
            DispatchQueue.main.async { voice.pretend(call, isCaller: asked["CATALOGS_CALLER"] == "1", key: key) }
        }
        Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { _ in
            voice.measure { found in
                var line = found
                line["at"] = Date().timeIntervalSince1970
                line["soundOn"] = voice.hasSound
                if let heard = device?.heard() { line.merge(heard) { _, new in new } }
                write(line)
            }
        }
    }

    private static func ring() {
        guard let data = try? Data(contentsOf: folder.appendingPathComponent("ring.json")),
              let said = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return }
        Calls.shared.arrived(said) { write(["ring": "reported"]) }
        guard asked["CATALOGS_ANSWER"] == "1", let uuid = (said["id"] as? String).flatMap(UUID.init(uuidString:)) else { return }
        DispatchQueue.main.asyncAfter(deadline: .now() + 2) {
            controller.request(CXTransaction(action: CXAnswerCallAction(call: uuid))) { error in
                write(["answer": error?.localizedDescription ?? "pressed"])
            }
        }
    }

    /// One line of JSON a second, in Documents/line.jsonl.
    private static func write(_ line: [String: Any]) {
        guard var data = try? JSONSerialization.data(withJSONObject: line, options: .sortedKeys) else { return }
        data.append(10)
        let file = folder.appendingPathComponent("line.jsonl")
        if let open = try? FileHandle(forWritingTo: file) {
            open.seekToEndOfFile()
            open.write(data)
            try? open.close()
        } else {
            try? data.write(to: file)
        }
    }
}

/// A microphone that hums one note, and a speaker that works out which note it's given.
/// GitHub's Macs have neither.
final class PretendSound: NSObject, RTCAudioDevice {
    private static let rate = 48_000.0
    private static let step = 480 // 10 milliseconds
    private let tone: Double
    private var delegate: RTCAudioDeviceDelegate?
    private let lock = NSLock()
    private var recent: [Double] = []
    private var thread: Thread?

    init(_ tone: Double) { self.tone = tone }

    var deviceInputSampleRate: Double { Self.rate }
    var inputIOBufferDuration: TimeInterval { 0.01 }
    var inputNumberOfChannels: Int { 1 }
    var inputLatency: TimeInterval { 0 }
    var deviceOutputSampleRate: Double { Self.rate }
    var outputIOBufferDuration: TimeInterval { 0.01 }
    var outputNumberOfChannels: Int { 1 }
    var outputLatency: TimeInterval { 0 }
    private(set) var isInitialized = false
    private(set) var isPlayoutInitialized = false
    private(set) var isPlaying = false
    private(set) var isRecordingInitialized = false
    private(set) var isRecording = false

    func initialize(with delegate: RTCAudioDeviceDelegate) -> Bool {
        self.delegate = delegate
        isInitialized = true
        return true
    }

    func terminateDevice() -> Bool {
        isPlaying = false
        isRecording = false
        isInitialized = false
        thread?.cancel()
        thread = nil
        delegate = nil
        return true
    }

    func initializePlayout() -> Bool { isPlayoutInitialized = true; return true }
    func startPlayout() -> Bool { isPlaying = true; run(); return true }
    func stopPlayout() -> Bool { isPlaying = false; isPlayoutInitialized = false; return true }
    func initializeRecording() -> Bool { isRecordingInitialized = true; return true }
    func startRecording() -> Bool { isRecording = true; run(); return true }
    func stopRecording() -> Bool { isRecording = false; isRecordingInitialized = false; return true }

    private func run() {
        guard thread == nil else { return }
        let made = Thread { [weak self] in self?.work() }
        made.name = "Pretend sound"
        made.qualityOfService = .userInteractive
        thread = made
        made.start()
    }

    private func work() {
        var samples = [Int16](repeating: 0, count: Self.step)
        var time = 0
        var next = Date()
        while !Thread.current.isCancelled {
            next.addTimeInterval(0.01)
            var flags = AudioUnitRenderActionFlags()
            var stamp = AudioTimeStamp()
            stamp.mSampleTime = Double(time)
            stamp.mFlags = .sampleTimeValid
            if isRecording, let delegate {
                for index in samples.indices {
                    samples[index] = Int16(9_000 * sin(2 * .pi * tone * Double(time + index) / Self.rate))
                }
                give(&samples) { list in
                    _ = delegate.deliverRecordedData(&flags, &stamp, 1, UInt32(Self.step), list, nil, nil)
                }
            }
            if isPlaying, let delegate {
                give(&samples) { list in
                    _ = delegate.getPlayoutData(&flags, &stamp, 0, UInt32(Self.step), list)
                }
                lock.lock()
                recent.append(contentsOf: samples.map(Double.init))
                recent.removeFirst(max(0, recent.count - Int(Self.rate)))
                lock.unlock()
            }
            time += Self.step
            Thread.sleep(until: next)
        }
    }

    private func give(_ samples: inout [Int16], _ use: (UnsafeMutablePointer<AudioBufferList>) -> Void) {
        samples.withUnsafeMutableBytes { bytes in
            var list = AudioBufferList(
                mNumberBuffers: 1,
                mBuffers: AudioBuffer(mNumberChannels: 1, mDataByteSize: UInt32(bytes.count), mData: bytes.baseAddress)
            )
            use(&list)
        }
    }

    /// Of the notes the tests use, the strongest one in the last second, and how much of the sound it is.
    func heard() -> [String: Any] {
        lock.lock()
        let last = recent
        lock.unlock()
        let power = last.reduce(0) { $0 + $1 * $1 }
        guard last.count > 4_800, power > 0 else { return ["loudness": 0, "note": 0, "share": 0] }
        var best = (note: 0.0, share: 0.0)
        for note in [440.0, 660, 880] {
            var real = 0.0, imaginary = 0.0
            for (index, value) in last.enumerated() {
                let turn = 2 * .pi * note * Double(index) / Self.rate
                real += value * cos(turn)
                imaginary += value * sin(turn)
            }
            let share = 2 * (real * real + imaginary * imaginary) / (Double(last.count) * power)
            if share > best.share { best = (note, share) }
        }
        return ["loudness": (power / Double(last.count)).squareRoot(), "note": best.note, "share": best.share]
    }
}
#endif
