import ImageIO
import UIKit
import UniformTypeIdentifiers

/// What someone sees after picking Catalogs in the share sheet. It puts everything where the app
/// can find it, then opens the app. The card itself is made there.
class ShareViewController: UIViewController {
    /// A drawer divider's tab, in the usual accent.
    private final class TabShape: UIView {
        override class var layerClass: AnyClass { CAShapeLayer.self }

        override func layoutSubviews() {
            super.layoutSubviews()
            let slope: CGFloat = 9
            let path = UIBezierPath()
            path.move(to: CGPoint(x: 0, y: bounds.maxY))
            path.addLine(to: CGPoint(x: slope, y: 0))
            path.addLine(to: CGPoint(x: bounds.maxX - slope, y: 0))
            path.addLine(to: CGPoint(x: bounds.maxX, y: bounds.maxY))
            path.close()
            let shape = layer as? CAShapeLayer
            shape?.path = path.cgPath
            shape?.fillColor = Color.tab.cgColor
        }
    }

    private enum Color {
        static let tab = UIColor(red: 0xcf / 255, green: 0xdd / 255, blue: 0x8b / 255, alpha: 1)
        static let onTab = UIColor(red: 0x1b / 255, green: 0x24 / 255, blue: 0x20 / 255, alpha: 1)
        static let paper = UIColor { dark in
            dark.userInterfaceStyle == .dark ? UIColor(red: 0x12 / 255, green: 0x18 / 255, blue: 0x16 / 255, alpha: 1) : .white
        }
        static let ink = UIColor { dark in
            dark.userInterfaceStyle == .dark ? UIColor(red: 0xed / 255, green: 0xf1 / 255, blue: 0xea / 255, alpha: 1) : onTab
        }
    }

    private let words = UILabel()
    private let cancel = UIButton(type: .system)
    private let go = UIButton(type: .system)
    private var folder: URL?
    private var items: [SharedItem] = []
    private var room = SharedItems.room
    private var places = SharedItems.most
    private var leftOut = false
    private var stopped = false

    override func viewDidLoad() {
        super.viewDidLoad()
        draw()
        for (_, waiting) in SharedItems.waiting() {
            places -= waiting.count
            room -= waiting.reduce(0) { $0 + $1.size }
        }
        guard let folder = SharedItems.begin() else {
            return say("Catalogs can't take this yet.", button: nil)
        }
        self.folder = folder
        let given = (extensionContext?.inputItems ?? []).compactMap { $0 as? NSExtensionItem }.flatMap { $0.attachments ?? [] }
        take(given[...])
    }

    // MARK: - Taking things in

    /// One at a time. iOS closes an extension that uses much memory, and photos add up.
    private func take(_ left: ArraySlice<NSItemProvider>) {
        guard !stopped, let folder else { return }
        guard let next = left.first else { return finish(folder) }
        guard places > 0 else {
            leftOut = true
            return finish(folder)
        }
        let then: (SharedItem?) -> Void = { item in
            DispatchQueue.main.async { [self] in
                if let item, item.size <= room {
                    items.append(item)
                    places -= 1
                    room -= item.size
                } else {
                    leftOut = true
                    if let item { SharedItems.remove(folder.appendingPathComponent(item.id)) }
                }
                take(left.dropFirst())
            }
        }
        // Photos first: a Live Photo is both, and we want the photo.
        if let type = Self.type(of: next, .image) {
            file(next, type, "photo", folder, room, then)
        } else if let type = Self.type(of: next, .movie) {
            file(next, type, "video", folder, room, then)
        } else if next.canLoadObject(ofClass: URL.self), !next.hasItemConformingToTypeIdentifier(UTType.fileURL.identifier) {
            _ = next.loadObject(ofClass: URL.self) { link, _ in then(link.map { Self.text($0.absoluteString) }) }
        } else if next.canLoadObject(ofClass: String.self) {
            _ = next.loadObject(ofClass: String.self) { words, _ in then(words.map(Self.text)) }
        } else {
            then(nil)
        }
    }

    private nonisolated static func type(of provider: NSItemProvider, _ kind: UTType) -> UTType? {
        provider.registeredTypeIdentifiers.lazy.compactMap { UTType($0) }.first { $0.conforms(to: kind) }
    }

    private nonisolated static func text(_ words: String) -> SharedItem {
        SharedItem(kind: "text", name: "", type: "text/plain", size: words.utf8.count, text: words)
    }

    /// The file iOS lends us is gone when the closure ends, so it's copied inside it.
    private func file(
        _ provider: NSItemProvider, _ type: UTType, _ kind: String, _ folder: URL, _ room: Int,
        _ then: @escaping (SharedItem?) -> Void
    ) {
        let name = provider.suggestedName ?? kind
        provider.loadFileRepresentation(forTypeIdentifier: type.identifier) { lent, _ in
            guard let lent else { return then(nil) }
            var type = type
            var item = SharedItem(kind: kind, name: "", type: "", size: 0)
            let mine = folder.appendingPathComponent(item.id)
            // The types a web page can always read. Anything else becomes a JPEG.
            if kind == "photo", ![.jpeg, .png, .gif, .webP].contains(type) {
                guard Self.jpeg(lent, mine) else { return then(nil) }
                type = .jpeg
            } else {
                // Not worth copying a film that won't fit.
                guard Self.size(lent) <= room, (try? FileManager.default.copyItem(at: lent, to: mine)) != nil else { return then(nil) }
            }
            let ending = type.preferredFilenameExtension ?? lent.pathExtension
            item = SharedItem(
                id: item.id, kind: kind, name: (name as NSString).deletingPathExtension + "." + ending,
                type: type.preferredMIMEType ?? (kind == "photo" ? "image/jpeg" : "video/quicktime"), size: Self.size(mine)
            )
            then(item)
        }
    }

    private nonisolated static func size(_ file: URL) -> Int {
        (try? file.resourceValues(forKeys: [.fileSizeKey]))?.fileSize ?? .max
    }

    /// Never opens the photo at full size, which could be more memory than an extension gets.
    private nonisolated static func jpeg(_ from: URL, _ to: URL) -> Bool {
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: 4096
        ]
        guard let source = CGImageSourceCreateWithURL(from as CFURL, nil),
              let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary),
              let out = CGImageDestinationCreateWithURL(to as CFURL, UTType.jpeg.identifier as CFString, 1, nil)
        else { return false }
        CGImageDestinationAddImage(out, image, [kCGImageDestinationLossyCompressionQuality: 0.9] as CFDictionary)
        return CGImageDestinationFinalize(out)
    }

    private func finish(_ folder: URL) {
        guard !items.isEmpty else {
            SharedItems.remove(folder)
            self.folder = nil
            return say(leftOut ? "That's too much at once. Catalogs takes 10 things, up to 200 MB." : "Catalogs can't take this one.", button: nil)
        }
        do {
            try SharedItems.finish(folder, items)
        } catch {
            SharedItems.remove(folder)
            self.folder = nil
            return say("That couldn't be saved. Try again.", button: nil)
        }
        // They should know before the app opens without everything.
        if leftOut { return say("Not all of it fit. Catalogs takes 10 things, up to 200 MB.", button: "Carry on") }
        openCatalogs()
    }

    // MARK: - Leaving

    /// Apple has no proper way to do this from a share extension. Asking the app object further up
    /// is what works today. If iOS says no, everything is still waiting when Catalogs is opened.
    @objc private func openCatalogs() {
        let done = { (opened: Bool) in
            DispatchQueue.main.async { [self] in
                opened ? close() : say("Saved. Open Catalogs to make your card.", button: nil)
            }
        }
        guard let link = URL(string: "com.catabooklog.catalogs://shared") else { return done(false) }
        var next: UIResponder? = self
        while let here = next {
            if let app = here as? UIApplication { return app.open(link, options: [:], completionHandler: done) }
            next = here.next
        }
        done(false)
    }

    private func close() {
        extensionContext?.completeRequest(returningItems: nil)
    }

    @objc private func cancelled() {
        stopped = true
        // The button says Done once everything is saved and only the app is missing.
        if let folder, !saved { SharedItems.remove(folder) }
        close()
    }

    private var saved = false

    // MARK: - The screen

    private func say(_ text: String, button: String?) {
        words.text = text
        saved = button == nil && folder != nil
        cancel.setTitle(button == nil ? "Done" : "Cancel", for: .normal)
        go.setTitle(button, for: .normal)
        go.isHidden = button == nil
        UIAccessibility.post(notification: .announcement, argument: text)
    }

    private func draw() {
        view.backgroundColor = .clear
        let card = UIView()
        card.backgroundColor = Color.paper
        let tab = TabShape()
        let title = UILabel()
        title.text = "Catalogs"
        title.font = UIFontMetrics(forTextStyle: .footnote).scaledFont(for: .systemFont(ofSize: 13, weight: .semibold))
        title.textColor = Color.onTab
        words.text = "Adding to Catalogs"
        words.font = .preferredFont(forTextStyle: .body)
        words.textColor = Color.ink
        words.numberOfLines = 0
        for label in [title, words] { label.adjustsFontForContentSizeCategory = true }

        cancel.setTitle("Cancel", for: .normal)
        cancel.setTitleColor(Color.ink, for: .normal)
        cancel.addTarget(self, action: #selector(cancelled), for: .touchUpInside)
        go.setTitleColor(Color.onTab, for: .normal)
        go.backgroundColor = Color.tab
        go.isHidden = true
        go.addTarget(self, action: #selector(openCatalogs), for: .touchUpInside)
        let buttons = UIStackView(arrangedSubviews: [cancel, go])
        buttons.distribution = .fillEqually
        buttons.spacing = 10
        for button in [cancel, go] {
            button.titleLabel?.font = .preferredFont(forTextStyle: .headline)
            button.heightAnchor.constraint(greaterThanOrEqualToConstant: 48).isActive = true
        }
        let column = UIStackView(arrangedSubviews: [words, buttons])
        column.axis = .vertical
        column.spacing = 18

        for one in [card, tab] {
            one.translatesAutoresizingMaskIntoConstraints = false
            view.addSubview(one)
        }
        title.translatesAutoresizingMaskIntoConstraints = false
        tab.addSubview(title)
        column.translatesAutoresizingMaskIntoConstraints = false
        card.addSubview(column)
        NSLayoutConstraint.activate([
            card.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            card.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            card.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            tab.leadingAnchor.constraint(equalTo: card.leadingAnchor, constant: 16),
            tab.bottomAnchor.constraint(equalTo: card.topAnchor),
            title.leadingAnchor.constraint(equalTo: tab.leadingAnchor, constant: 20),
            title.trailingAnchor.constraint(equalTo: tab.trailingAnchor, constant: -20),
            title.topAnchor.constraint(equalTo: tab.topAnchor, constant: 7),
            title.bottomAnchor.constraint(equalTo: tab.bottomAnchor, constant: -5),
            column.leadingAnchor.constraint(equalTo: card.leadingAnchor, constant: 20),
            column.trailingAnchor.constraint(equalTo: card.trailingAnchor, constant: -20),
            column.topAnchor.constraint(equalTo: card.topAnchor, constant: 20),
            column.bottomAnchor.constraint(equalTo: card.safeAreaLayoutGuide.bottomAnchor, constant: -14)
        ])
    }
}
