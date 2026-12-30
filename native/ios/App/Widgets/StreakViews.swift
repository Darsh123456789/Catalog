import SwiftUI
import WidgetKit

/// Today's tabs, and the days so far.
struct StreakView: View {
    @Environment(\.widgetFamily) private var family
    let entry: CatalogsEntry

    var body: some View {
        Group {
            switch family {
            case .accessoryCircular: StreakCircle(streak: entry.streak).laid(on: .clear)
            case .accessoryRectangular: StreakRectangle(streak: entry.streak).laid(on: .clear)
            case .accessoryInline: Text(entry.streak.map(\.line) ?? "Log in to Catalogs").laid(on: .clear)
            default: StreakSquare(entry: entry)
            }
        }
        .widgetURL(entry.store == nil ? nil : WidgetStore.link("/create"))
    }
}

extension WidgetStore.Streak {
    var done: Bool { today >= target }
    var count: String { "\(min(today, target)) of \(target) today" }
    var title: String { days > 0 ? "\(days)-day streak" : "No streak yet" }
    var line: String { days > 0 ? "\(title), \(count)" : today > 0 ? count : title }
}

struct StreakSquare: View {
    let entry: CatalogsEntry

    var body: some View {
        Paper(theme: entry.store?.theme ?? "auto") { look, size in
            if let store = entry.store, let streak = entry.streak {
                VStack(alignment: .leading, spacing: 0) {
                    StreakRow(
                        streak: streak, room: size.width - 28, most: streak.target == 1 ? 52 : 40,
                        fill: look.filled(store.accent), ink: look.ink
                    )
                    .padding(.leading, 14)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .frame(height: 62, alignment: .bottom)
                    Rectangle().fill(look.line(store.accent)).frame(height: 2)
                    VStack(alignment: .leading, spacing: 3) {
                        if streak.days > 0 {
                            HStack(alignment: .firstTextBaseline, spacing: 6) {
                                Text("\(streak.days)").font(.light(streak.days > 99 ? 38 : 44)).tracking(-1.3)
                                Text("day streak").font(.regular(14))
                            }
                        } else {
                            Text("No streak yet").font(.light(21)).padding(.top, 4)
                        }
                        Text(streak.count).font(.regular(13)).foregroundColor(look.pencil)
                    }
                    .lineLimit(1)
                    .minimumScaleFactor(0.7)
                    .foregroundColor(look.ink)
                    .padding(.horizontal, 14)
                    .padding(.top, 5)
                    Spacer(minLength: 0)
                }
                .accessibilityElement(children: .ignore)
                .accessibilityLabel("\(streak.title), \(streak.count)")
            } else {
                Note(look: look, words: "Log in to see your streak.")
            }
        }
    }
}

struct StreakRow: View {
    let streak: WidgetStore.Streak
    let room: CGFloat
    let most: CGFloat
    let fill: Color
    let ink: Color
    var gap: CGFloat = 4

    var body: some View {
        let count = CGFloat(streak.target)
        let width = max(8, min(most, (room - (count - 1) * gap) / count))
        HStack(alignment: .bottom, spacing: gap) {
            ForEach(0..<streak.target, id: \.self) { index in
                StreakShape()
                    .fill(index < streak.today ? fill : .clear)
                    .overlay { StreakShape().stroke(ink, style: StrokeStyle(lineWidth: 1.6, lineJoin: .round)) }
                    .frame(width: width, height: width / StreakShape.ratio)
            }
        }
    }
}

// MARK: The Lock Screen. iOS draws these in one color, so a finished tab is solid and the rest are outlines.

struct StreakRectangle: View {
    let streak: WidgetStore.Streak?

    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            if let streak {
                StreakRow(streak: streak, room: 126, most: 26, fill: .white, ink: .white, gap: 3)
                Text(streak.title).font(.medium(16))
                Text(streak.count).font(.regular(13.5)).foregroundColor(.white.opacity(0.75))
            } else {
                Text("Catalogs").font(.medium(16))
                Text("Log in to see your streak.").font(.regular(14))
            }
        }
        .lineLimit(1)
        .minimumScaleFactor(0.7)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }
}

/// The days on a tab. Once today is done the tab is solid, with the number cut out of it.
struct StreakCircle: View {
    let streak: WidgetStore.Streak?

    var body: some View {
        ZStack {
            AccessoryWidgetBackground()
            VStack(spacing: 2) {
                ZStack {
                    if let streak, streak.done {
                        StreakShape().fill(Color.white)
                        number(streak).blendMode(.destinationOut)
                    } else {
                        StreakShape().stroke(Color.white, style: StrokeStyle(lineWidth: 1.8, lineJoin: .round))
                        if let streak { number(streak) }
                    }
                }
                .compositingGroup()
                .frame(width: 42, height: 42 / StreakShape.ratio)
                Text(streak.map { "\(min($0.today, $0.target))/\($0.target)" } ?? "Log in")
                    .font(.custom("AtkinsonHyperlegibleNext-Medium", fixedSize: 12))
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(streak.map { "\($0.title), \($0.count)" } ?? "Log in to see your streak.")
    }

    private func number(_ streak: WidgetStore.Streak) -> some View {
        Text("\(streak.days)")
            .font(.custom("AtkinsonHyperlegibleNext-Medium", fixedSize: streak.days > 99 ? 15 : 20))
            .minimumScaleFactor(0.6)
            .lineLimit(1)
            .frame(width: 27)
    }
}
