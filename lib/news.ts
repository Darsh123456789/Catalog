import type { IconName } from "@/app/components/Icon";
import { monthIn } from "@/lib/months";
import { REACTIONS, type ReactionKind } from "@/lib/reactions";
import { backLine, downLine } from "@/lib/reports";
import type { NotificationKind } from "@/types/database";

type News = { who: string; catalog: string; detail: string | null };

const sentences: Record<NotificationKind, (news: News) => string> = {
  request: ({ who }) => `${who} wants to share their cards with you`,
  added: ({ who }) => `${who} added you. You can see their cards now`,
  accepted: ({ who }) => `${who} added you back. You're regulars now`,
  post: ({ who }) => `${who} shared a new card`,
  like: ({ who, detail }) =>
    !detail || detail === "nod" || !(detail in REACTIONS)
      ? `${who} nodded at your card`
      : `${who} reacted to your card: ${REACTIONS[detail as ReactionKind]}`,
  comment: ({ who, detail }) => `${who} left a note on your card${detail ? `: ${detail}` : ""}`,
  reply: ({ who, detail }) => `${who} replied to your note${detail ? `: ${detail}` : ""}`,
  note_like: ({ who, detail }) => `${who} liked your note${detail ? `: ${detail}` : ""}`,
  with: ({ who }) => `${who} put you on their card. Say yes?`,
  returned: ({ who, detail }) => `${who} deleted ${detail ?? "a catalog"}. Your cards in it came back to you. Decide who sees them`,
  invite: ({ who, catalog }) => `${who} invited you to ${catalog}`,
  joined: ({ who, catalog }) => `${who} joined ${catalog}`,
  catalog_post: ({ who, catalog }) => `${who} added to ${catalog}`,
  turn: ({ who, catalog }) => `${who} passed you the camera for ${catalog}. You have 24 hours`,
  turn_missed: ({ who, catalog }) => `${who} missed their turn in ${catalog}. Pass it to someone else?`,
  turn_declined: ({ who, catalog }) => `${who} can't take the camera for ${catalog}. Pass it to someone else?`,
  page: ({ who }) => `${who} filled one of your Missing Pages`,
  issue: () => "Your monthly issue is here",
  resolved: ({ who }) => `${who} settled a prediction you voted on`,
  opened: ({ catalog }) => `${catalog} is open. Go and see`,
  // Never what was reported, or anyone's name.
  report: ({ detail }) =>
    detail === "urgent"
      ? "Look at this now. Someone may be at risk"
      : detail === "reply"
        ? "Someone wrote back about something you took down"
        : "There's a new report to look at",
  looked: () => "We looked at what you reported",
  taken_down: ({ detail }) => `${downLine(detail)} You can write back once`,
  put_back: ({ detail }) => backLine(detail),
};

/** One sentence, the same on the Notifications page and on a phone. */
export const newsLine = (kind: NotificationKind, news: News) => sentences[kind](news);

export function newsHref(news: {
  kind: NotificationKind;
  postId: string | null;
  catalogId: string | null;
  username?: string | null;
  at: string;
  timeZone: string;
}) {
  if (news.kind === "request" || news.kind === "added") return "/friends";
  if (news.kind === "returned") return "/returned";
  if (news.kind === "page") return "/pages";
  if (news.kind === "report") return "/reports";
  if (news.kind === "taken_down") return "/taken-down";
  if (news.kind === "looked" || news.kind === "put_back") return "/notifications";
  if (news.kind === "issue") return `/issue/${monthIn(news.timeZone, -1, new Date(news.at))}`;
  if (news.postId) return `/post/${news.postId}`;
  if (news.catalogId) return `/catalog/${news.catalogId}`;
  return news.username ? `/u/${news.username}` : "/friends";
}

type Look = { group: Group; icon: IconName; tone: string };
export type Group = "cards" | "reactions" | "notes" | "people" | "together" | "safety";
export const GROUPS: Record<Group, string> = {
  cards: "New cards",
  reactions: "Reactions",
  notes: "Notes",
  people: "People",
  together: "Together",
  safety: "Safety",
};

// One color for each group, so you can tell them apart before reading a word.
const tones: Record<Group, string> = {
  cards: "bg-tab text-on-tab",
  reactions: "bg-[#ffb3a7] text-[#1b2420]",
  notes: "bg-[#a9d3f5] text-[#1b2420]",
  people: "bg-seal text-white",
  together: "bg-[#e0c4f2] text-[#1b2420]",
  safety: "bg-track text-ink",
};
const looks: Record<NotificationKind, [Group, IconName]> = {
  post: ["cards", "photo"],
  catalog_post: ["cards", "drawer"],
  issue: ["cards", "issue"],
  like: ["reactions", "nod"],
  note_like: ["reactions", "nod"],
  comment: ["notes", "note"],
  reply: ["notes", "reply"],
  request: ["people", "regulars"],
  added: ["people", "regulars"],
  accepted: ["people", "check"],
  with: ["together", "pair"],
  invite: ["together", "drawer"],
  joined: ["together", "drawer"],
  opened: ["together", "lock"],
  returned: ["together", "handback"],
  turn: ["together", "camera"],
  turn_missed: ["together", "camera"],
  turn_declined: ["together", "camera"],
  page: ["together", "page"],
  resolved: ["together", "poll"],
  report: ["safety", "flag"],
  looked: ["safety", "check"],
  taken_down: ["safety", "flag"],
  put_back: ["safety", "back"],
};

export function newsLook(kind: NotificationKind): Look {
  const [group, icon] = looks[kind];
  return { group, icon, tone: tones[group] };
}
