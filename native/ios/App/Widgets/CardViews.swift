import SwiftUI
import WidgetKit

/// The newest card from a friend.
struct LatestView: View {
    let entry: CatalogsEntry

    var body: some View {
        Paper(theme: entry.store?.theme ?? "auto") { look, size in
            if let card = entry.store?.cards.first {
                content(card, look, size)
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel(card.spoken(on: entry.date))
                    .privacySensitive()
            } else {
                Note(look: look, words: entry.store == nil ? "Log in to see your friends' cards." : "Nothing new yet")
            }
        }
        .widgetURL(entry.store?.cards.first?.link)
    }

    private func content(_ card: WidgetStore.Card, _ look: Look, _ size: CGSize) -> some View {
        let wide = size.width >= 250
        let picture = card.picture
        let long = card.words.count > 70
        let below = size.height - 38
        let text: CGFloat
        if picture != nil {
            text = long ? 15 : 19
        } else if wide {
            text = long ? 16 : 23
        } else {
            text = long ? 14 : 18
        }
        return VStack(spacing: 0) {
            Strip(look: look, name: wide ? card.name : card.firstName, time: card.time(on: entry.date), color: card.color)
            HStack(spacing: 0) {
                if wide || picture == nil {
                    Words(look: look, text: card.words, size: text)
                        .padding(EdgeInsets(top: 11, leading: 14, bottom: 12, trailing: 14))
                }
                if let picture {
                    Photo(image: picture)
                        .frame(width: wide ? min(size.width * 0.46, max(below, 120) * 1.25) : size.width)
                }
            }
            .frame(height: max(0, below))
        }
    }
}

/// The three latest cards, stacked like dividers. The newest is pulled furthest out.
struct DrawerView: View {
    let entry: CatalogsEntry

    var body: some View {
        Paper(theme: entry.store?.theme ?? "auto") { look, size in
            if let cards = entry.store?.cards, !cards.isEmpty {
                drawer(cards, look, size).privacySensitive()
            } else {
                Note(
                    look: look,
                    words: entry.store == nil ? "Log in to see your friends' cards." : "Nothing new yet",
                    dividers: (size.height * 0.13).rounded()
                )
            }
        }
    }

    private func drawer(_ cards: [WidgetStore.Card], _ look: Look, _ size: CGSize) -> some View {
        let free = max(0, size.height - 38 - CGFloat(cards.count - 1) * 32)
        // Equal shares, and one more for the newest.
        let share = free / CGFloat(cards.count == 1 ? 1 : cards.count + 1)
        return VStack(spacing: 0) {
            ForEach(cards) { card in
                let first = card.id == 0
                let row = self.row(card, look, size, height: first && cards.count > 1 ? share * 2 : share, alone: cards.count == 1)
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel(card.spoken(on: entry.date))
                if let link = card.link {
                    Link(destination: link) { row }
                } else {
                    row
                }
            }
        }
    }

    private func row(_ card: WidgetStore.Card, _ look: Look, _ size: CGSize, height: CGFloat, alone: Bool) -> some View {
        let first = card.id == 0
        let long = card.words.count > 70
        let picture = card.picture
        let text: CGFloat = !first ? 15 : long ? 16 : alone ? 27 : 21
        return VStack(spacing: 0) {
            Strip(
                look: look, name: card.name, time: card.time(on: entry.date), color: card.color,
                step: CGFloat(card.id) * size.width * 0.14, height: first ? 38 : 32
            )
            Group {
                if alone, let picture {
                    VStack(spacing: 0) {
                        Photo(image: picture)
                        if !card.words.isEmpty {
                            Text(card.words)
                                .font(.light(17))
                                .foregroundColor(look.ink)
                                .lineLimit(2)
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .padding(EdgeInsets(top: 11, leading: 14, bottom: 12, trailing: 14))
                        }
                    }
                } else {
                    HStack(spacing: 0) {
                        Words(look: look, text: card.words, size: text)
                            .padding(EdgeInsets(top: first ? 11 : 8, leading: 14, bottom: first ? 6 : 4, trailing: 14))
                        if let picture {
                            Photo(image: picture)
                                .frame(width: first ? min(height * 1.15, size.width * 0.48) : height * 1.25)
                        }
                    }
                }
            }
            .frame(height: height)
        }
        .contentShape(Rectangle())
    }
}
