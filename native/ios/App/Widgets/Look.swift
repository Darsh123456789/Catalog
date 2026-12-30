import SwiftUI
import WidgetKit

/// Colors and shapes from the site. Everything is measured in points and matches designs.html.
struct Look {
    /// The clear and tinted styles, where iOS turns everything white and keeps only how
    /// see-through it is. A solid tab would swallow the name on it, so tabs get an outline.
    let glass: Bool
    let dark: Bool

    var paper: Color { Color(hex: dark ? 0x121816 : 0xffffff) }
    var ink: Color { glass ? .white : Color(hex: dark ? 0xedf1ea : 0x1b2420) }
    var pencil: Color { glass ? .white.opacity(0.72) : Color(hex: dark ? 0x9da8a0 : 0x5e6862) }
    var rule: Color { glass ? .white.opacity(0.35) : Color(hex: dark ? 0x2c3530 : 0xdde3da) }
    var track: Color { glass ? .white.opacity(0.18) : Color(hex: dark ? 0x28312c : 0xebefe7) }
    var onTab: Color { glass ? .white : Color(hex: 0x1b2420) }

    func line(_ color: Int) -> Color { glass ? .white.opacity(0.9) : Color(hex: color) }
    func tab(_ color: Int) -> Color { glass ? .white.opacity(0.26) : Color(hex: color) }
    func filled(_ color: Int) -> Color { glass ? .white : Color(hex: color) }
}

extension Color {
    init(hex: Int) {
        self.init(
            .sRGB,
            red: Double(hex >> 16 & 255) / 255,
            green: Double(hex >> 8 & 255) / 255,
            blue: Double(hex & 255) / 255,
            opacity: 1
        )
    }
}

extension Font {
    /// The site's own lettering. Nothing in Catalogs is heavier than medium.
    static func light(_ size: CGFloat) -> Font { .custom("AtkinsonHyperlegibleNext-Light", size: size, relativeTo: .body) }
    static func regular(_ size: CGFloat) -> Font { .custom("AtkinsonHyperlegibleNext-Regular", size: size, relativeTo: .body) }
    static func medium(_ size: CGFloat) -> Font { .custom("AtkinsonHyperlegibleNext-Medium", size: size, relativeTo: .body) }
}

/// Works out the look, lays the paper, and shows grey shapes while the widget loads.
struct Paper<Content: View>: View {
    @Environment(\.colorScheme) private var scheme
    @Environment(\.widgetRenderingMode) private var mode
    @Environment(\.showsWidgetContainerBackground) private var hasPaper
    @Environment(\.redactionReasons) private var hidden

    let theme: String
    @ViewBuilder let content: (Look, CGSize) -> Content

    var body: some View {
        let look = Look(glass: mode != .fullColor, dark: isDark)
        GeometryReader { space in
            if hidden.contains(.placeholder) {
                Loading(look: look).unredacted()
            } else {
                content(look, space.size)
            }
        }
        .dynamicTypeSize(...DynamicTypeSize.xxLarge)
        .laid(on: look.paper)
    }

    private var isDark: Bool {
        // StandBy takes the paper away and leaves the widget on black.
        if !hasPaper { return true }
        return theme == "dark" || (theme != "light" && scheme == .dark)
    }
}

extension View {
    @ViewBuilder func laid(on paper: Color) -> some View {
        if #available(iOS 17.0, *) {
            containerBackground(for: .widget) { paper }
        } else {
            background(paper)
        }
    }
}

/// The divider tab, from app/components/Tab.tsx. Its slanted ends keep their shape at any width.
struct TabShape: Shape {
    /// Leaves out the bottom edge, for drawing just the outline.
    var open = false

    func path(in rect: CGRect) -> Path {
        let scale = rect.height / 25
        func left(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: rect.minX + x * scale, y: rect.minY + y * scale) }
        func right(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: rect.maxX - x * scale, y: rect.minY + y * scale) }
        var path = Path()
        path.move(to: left(0, 25))
        path.addCurve(to: left(2, 21), control1: left(1, 25), control2: left(1.5, 23.5))
        path.addLine(to: left(5, 5.5))
        path.addCurve(to: left(10.5, 0), control1: left(6, 2), control2: left(7, 0))
        path.addLine(to: right(10.5, 0))
        path.addCurve(to: right(5, 5.5), control1: right(7, 0), control2: right(6, 2))
        path.addLine(to: right(2, 21))
        path.addCurve(to: right(0, 25), control1: right(1.5, 23.5), control2: right(1, 25))
        if !open { path.closeSubpath() }
        return path
    }
}

/// One card of today's streak, from app/components/StreakTabs.tsx.
struct StreakShape: Shape {
    static let ratio: CGFloat = 14 / 11.4

    func path(in rect: CGRect) -> Path {
        let scale = rect.width / 14
        func at(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: rect.minX + x * scale, y: rect.minY + y * scale) }
        var path = Path()
        path.move(to: at(1, 11.3))
        path.addLine(to: at(3, 2))
        path.addQuadCurve(to: at(4.6, 0.7), control: at(3.3, 0.7))
        path.addLine(to: at(9.4, 0.7))
        path.addQuadCurve(to: at(11, 2), control: at(10.7, 0.7))
        path.addLine(to: at(13, 11.3))
        path.closeSubpath()
        return path
    }
}

/// A name on a tab, the time beside it, and the line they stand on.
struct Strip: View {
    let look: Look
    let name: String
    var time = ""
    var color = WidgetStore.pistachio
    var step: CGFloat = 0
    var height: CGFloat = 38

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 6) {
                Text(name)
                    .font(.custom("AtkinsonHyperlegibleNext-Medium", fixedSize: 13.5))
                    .foregroundColor(look.onTab)
                    .lineLimit(1)
                    .padding(.horizontal, 12.4)
                    .frame(height: 26)
                    .background(TabShape().fill(look.tab(color)))
                    .overlay {
                        if look.glass { TabShape(open: true).stroke(Color.white, lineWidth: 1.2) }
                    }
                Spacer(minLength: 0)
                if !time.isEmpty {
                    Text(time)
                        .font(.custom("AtkinsonHyperlegibleNext-Regular", fixedSize: 12))
                        .foregroundColor(look.pencil)
                        .fixedSize()
                }
            }
            .padding(.leading, 10 + step)
            .padding(.trailing, 12)
            .frame(height: height - 2, alignment: .bottom)
            Rectangle().fill(look.line(color)).frame(height: 2)
        }
        .frame(height: height)
    }
}

/// Fills whatever space it's given. In the clear and tinted styles it turns grey instead of
/// becoming a solid white square.
struct Photo: View {
    let image: UIImage

    var body: some View {
        Color.clear.overlay { picture.scaledToFill() }.clipped()
    }

    @ViewBuilder private var picture: some View {
        if #available(iOS 18.0, *) {
            Image(uiImage: image).resizable().widgetAccentedRenderingMode(.desaturated)
        } else {
            Image(uiImage: image).resizable()
        }
    }
}

/// Words fill the space and end in an ellipsis when there are more.
struct Words: View {
    let look: Look
    let text: String
    let size: CGFloat

    var body: some View {
        Text(text.isEmpty ? "A new card" : text)
            .font(text.isEmpty ? .regular(15) : .light(size))
            .tracking(text.isEmpty ? 0 : -0.015 * size)
            .foregroundColor(text.isEmpty ? look.pencil : look.ink)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
}

/// Signed out, or nothing to show.
struct Note: View {
    let look: Look
    let words: String
    /// The drawer behind it, like on the login page.
    var dividers: CGFloat?

    var body: some View {
        VStack(spacing: 0) {
            if let height = dividers {
                ForEach([0.62, 0.36, 0.12], id: \.self) { at in
                    GeometryReader { space in
                        TabShape()
                            .fill(look.track)
                            .overlay { if look.glass { TabShape(open: true).stroke(Color.white, lineWidth: 1.2) } }
                            .frame(width: 76, height: 26)
                            .offset(x: space.size.width * at, y: space.size.height - 26)
                    }
                    .frame(height: height - 1)
                    Rectangle().fill(look.rule).frame(height: 1)
                }
            }
            Strip(look: look, name: "Catalogs")
            Words(look: look, text: words, size: dividers == nil ? 19 : 23)
                .padding(EdgeInsets(top: 11, leading: 14, bottom: 12, trailing: 14))
        }
    }
}

struct Loading: View {
    let look: Look

    var body: some View {
        VStack(alignment: .leading, spacing: 7) {
            VStack(alignment: .leading, spacing: 0) {
                TabShape().fill(look.track).frame(width: 70, height: 26).padding(.leading, 10)
                Rectangle().fill(look.track).frame(height: 2)
            }
            .padding(.bottom, 9)
            ForEach([20, 50, 90], id: \.self) { short in
                Rectangle().fill(look.track).frame(height: 12)
                    .padding(.leading, 14)
                    .padding(.trailing, CGFloat(short))
            }
        }
        .padding(.top, 10)
    }
}

extension WidgetStore.Card {
    var picture: UIImage? { photo.flatMap { UIImage(data: $0) } }

    /// A clock time today, then "Yesterday", then a date. The site counts minutes, but a
    /// widget is only drawn now and then, and "3 min" would be wrong most of the time.
    func time(on now: Date) -> String {
        guard let at else { return "" }
        let calendar = Calendar.current
        let days = calendar.dateComponents([.day], from: calendar.startOfDay(for: at), to: calendar.startOfDay(for: now)).day ?? 0
        if days <= 0 { return at.formatted(date: .omitted, time: .shortened) }
        if days == 1 { return "Yesterday" }
        return at.formatted(.dateTime.month(.abbreviated).day())
    }

    func spoken(on now: Date) -> String {
        [name, time(on: now), words.isEmpty ? "A new card" : words].filter { !$0.isEmpty }.joined(separator: ", ")
    }
}
