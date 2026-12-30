export const REASONS = {
  mean: "It's mean or bullying",
  unsafe: "Someone could get hurt",
  nudity: "Nudity or sexual content",
  minor: "Someone under 18 is at risk",
  spam: "Spam, or a fake account",
  other: "Something else",
};
export type Reason = keyof typeof REASONS;

/** How each rule is named to the person who broke it. `minor` is never told to anyone. */
const RULES: Record<Reason, string> = {
  mean: "bullying",
  unsafe: "things that could get someone hurt",
  nudity: "nudity",
  spam: "spam and fake accounts",
  minor: "what's allowed here",
  other: "what's allowed here",
};
const THINGS = { card: "card", note: "note", slip: "slip", sticky: "sticky" };
type Thing = keyof typeof THINGS;

/** "Your card was taken down. It broke the rule about bullying." `detail` is "card:mean". */
export function downLine(detail: string | null) {
  const [thing, rule] = (detail ?? "").split(":");
  return `Your ${THINGS[thing as Thing] ?? "card"} was taken down. It broke the rule about ${RULES[rule as Reason] ?? RULES.other}.`;
}
export const backLine = (detail: string | null) =>
  `We took another look, and your ${THINGS[(detail ?? "") as Thing] ?? "card"} is back up`;

/** Where people in trouble can turn, for anything reported as `unsafe`. */
export const HELPLINES = "https://findahelpline.com";
export const CYBERTIP = "https://report.cybertip.org";
