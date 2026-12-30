import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

/// The connection behind a call, seen from outside. CatalogsLineVoice.swift has the real one.
/// Descriptions and candidates look the way browsers write them.
protocol LineEngine: AnyObject {
    /// The other side's description is in.
    var described: Bool { get }
    /// The last description of theirs that was used.
    var remote: String { get }
    /// An offer is out, with no answer yet.
    var waiting: Bool { get }
    func offer(restart: Bool, _ done: @escaping ([String: Any]?) -> Void)
    func take(_ description: [String: Any], _ done: @escaping (Bool) -> Void)
    func answer(_ done: @escaping ([String: Any]?) -> Void)
    func add(_ candidate: [String: Any])
}

/// Passes a call's setup messages while the page can't: the phone is locked, or the page is
/// still loading. It has no login. A key that fits one side of one call is all it holds.
///
/// Everything here runs on the main queue.
final class LinePost {
    let call: String
    private let site: URL
    private let key: String
    private let session: URLSession
    private var after = 0
    private var round = 0
    private var skipping = false
    private var sending: [(event: String, payload: [String: Any], tries: Int)] = []
    private var busy = false
    private(set) var going = false
    /// Seconds between looks. Quick while a call is being set up, slower once people talk.
    var pace: TimeInterval = 0.7
    var heard: ((String, [String: Any]) -> Void)?
    var over: (() -> Void)?

    init(site: URL, call: String, key: String, session: URLSession = .shared) {
        self.site = site
        self.call = call
        self.key = key
        self.session = session
    }

    /// Trades the pass that came with the ring for a key. That answers the call, and only works once.
    static func answer(
        site: URL, call: String, pass: String, session: URLSession = .shared,
        _ done: @escaping (LinePost?, [[String: Any]]) -> Void
    ) {
        post(site, session, ["do": "answer", "id": call, "pass": pass]) { _, said in
            guard let key = said?["key"] as? String else { return done(nil, []) }
            done(LinePost(site: site, call: call, key: key, session: session), said?["ice"] as? [[String: Any]] ?? [])
        }
    }

    /// `skipping` passes over what was said before now, because the page has dealt with it.
    func start(skipping: Bool = false) {
        guard !going else { return }
        going = true
        self.skipping = skipping
        round += 1
        look(round)
    }

    func stop() {
        going = false
        round += 1
    }

    /// One after another, so an answer never arrives behind its candidates.
    func say(_ event: String, _ payload: [String: Any]) {
        sending.append((event, payload, 0))
        next()
    }

    /// Hangs up. It's tried again if the network is away for a moment.
    func leave(tries: Int = 4) {
        stop()
        sending = []
        Self.post(site, session, ["do": "leave", "id": call, "key": key]) { [self] status, _ in
            guard status == 0 || status >= 500, tries > 1 else { return }
            DispatchQueue.main.asyncAfter(deadline: .now() + 2) { self.leave(tries: tries - 1) }
        }
    }

    private func next() {
        guard !busy, let one = sending.first else { return }
        busy = true
        let what: [String: Any] = ["do": "say", "id": call, "key": key, "event": one.event, "payload": one.payload]
        Self.post(site, session, what) { [self] status, _ in
            busy = false
            guard !sending.isEmpty else { return }
            if (status == 0 || status >= 500), one.tries < 4 {
                sending[0].tries += 1
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.5 * Double(one.tries + 1)) { self.next() }
            } else {
                sending.removeFirst()
                next()
            }
        }
    }

    private func look(_ mine: Int) {
        guard going, mine == round else { return }
        Self.post(site, session, ["do": "hear", "id": call, "key": key, "after": after]) { [self] _, said in
            guard going, mine == round else { return }
            if said?["over"] as? Bool == true {
                stop()
                over?()
                return
            }
            for note in said?["notes"] as? [[String: Any]] ?? [] {
                guard let id = note["id"] as? Int, id > after, let event = note["event"] as? String else { continue }
                after = id
                if skipping { continue }
                heard?(event, note["payload"] as? [String: Any] ?? [:])
            }
            if said != nil { skipping = false }
            DispatchQueue.main.asyncAfter(deadline: .now() + pace) { self.look(mine) }
        }
    }

    private static func post(
        _ site: URL, _ session: URLSession, _ body: [String: Any], _ done: @escaping (Int, [String: Any]?) -> Void
    ) {
        var request = URLRequest(url: site.appendingPathComponent("api/line"), timeoutInterval: 10)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try? JSONSerialization.data(withJSONObject: body)
        session.dataTask(with: request) { data, response, _ in
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            let said = status == 200 ? data.flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] } : nil
            DispatchQueue.main.async { done(status, said) }
        }.resume()
    }
}

/// Knows whose turn it is, the same way Line does in lib/line.ts: the person who called makes
/// the offer once the other side is ready, and only they start over when a connection breaks.
final class LineTalk {
    private weak var engine: LineEngine?
    private let post: LinePost
    private let isCaller: Bool
    private var mine: [String: Any]?
    private var asking = false
    private var asked = 0

    init(_ engine: LineEngine, _ post: LinePost, isCaller: Bool) {
        self.engine = engine
        self.post = post
        self.isCaller = isCaller
        post.heard = { [weak self] event, payload in self?.hear(event, payload) }
    }

    /// Takes over from the page, or starts from nothing.
    func start() {
        guard let engine else { return }
        post.start(skipping: engine.described)
        // Nobody acts on this in the middle of a call, but it tells them to leave messages here too.
        if engine.described { post.say("ready", [:]) }
        if !isCaller { ready() }
    }

    func stop() {
        post.stop()
    }

    func say(candidate: [String: Any]) {
        post.say("ice", candidate)
    }

    func broke() {
        if isCaller { offer(restart: true) }
    }

    /// The other side may still be joining, so it's said until an offer comes.
    private func ready() {
        guard post.going, let engine, !engine.described, asked < 20 else { return }
        asked += 1
        post.say("ready", [:])
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { [weak self] in self?.ready() }
    }

    private func offer(restart: Bool) {
        guard let engine, !asking else { return }
        asking = true
        engine.offer(restart: restart) { [weak self] made in
            guard let self else { return }
            asking = false
            guard let made else { return }
            mine = made
            post.say("offer", made)
        }
    }

    private func hear(_ event: String, _ payload: [String: Any]) {
        guard let engine else { return }
        switch event {
        case "ready" where isCaller && !engine.described:
            // They didn't get it the first time.
            if engine.waiting, let mine { post.say("offer", mine) } else { offer(restart: false) }
        case "offer" where !isCaller:
            // A message can come by two ways. The second one is old news.
            guard let sdp = payload["sdp"] as? String, sdp != engine.remote, !engine.waiting else { return }
            engine.take(payload) { [weak self] took in
                guard took else { return }
                self?.engine?.answer { made in
                    if let made { self?.post.say("answer", made) }
                }
            }
        case "answer" where isCaller && engine.waiting:
            engine.take(payload) { _ in }
        case "ice":
            engine.add(payload)
        default:
            break
        }
    }
}
