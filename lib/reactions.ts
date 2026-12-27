/** The nod is the everyday one. The other ten are behind a longer press. */
export const REACTIONS = {
  nod: "Nod",
  love: "Love",
  haha: "Ha!",
  whoa: "Whoa",
  aw: "Aw",
  fire: "Fire",
  crown: "Legend",
  hype: "Hype",
  eyes: "I saw that",
  cheers: "Cheers",
  miss: "Miss this",
} as const;

export type ReactionKind = keyof typeof REACTIONS;
export const MORE = (Object.keys(REACTIONS) as ReactionKind[]).filter((kind) => kind !== "nod");

/** The kinds used, most popular first. */
export function ranked(kinds: ReactionKind[]) {
  const counts = new Map<ReactionKind, number>();
  for (const kind of kinds) counts.set(kind, (counts.get(kind) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]);
}
