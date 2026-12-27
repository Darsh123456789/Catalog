import { monthIn } from "@/lib/months";
import { REACTIONS, type ReactionKind } from "@/lib/reactions";
import type { NotificationKind } from "@/types/database";

type News = { who: string; catalog: string; detail: string | null };

const sentences: Record<NotificationKind, (news: News) => string> = {
  request: ({ who }) => `${who} wants to be friends`,
  accepted: ({ who }) => `${who} is one of your regulars now`,
  post: ({ who }) => `${who} shared a new card`,
  like: ({ who, detail }) =>
    !detail || detail === "nod" || !(detail in REACTIONS)
      ? `${who} nodded at your card`
      : `${who} reacted to your card: ${REACTIONS[detail as ReactionKind]}`,
  comment: ({ who }) => `${who} left a note on your card`,
  invite: ({ who, catalog }) => `${who} invited you to ${catalog}`,
  joined: ({ who, catalog }) => `${who} joined ${catalog}`,
  catalog_post: ({ who, catalog }) => `${who} added to ${catalog}`,
  turn: ({ who, catalog }) => `${who} passed you the camera for ${catalog}. You have 24 hours`,
  turn_missed: ({ who, catalog }) => `${who} missed their turn in ${catalog}. Pass it to someone else?`,
  turn_declined: ({ who, catalog }) => `${who} can't take the camera for ${catalog}. Pass it to someone else?`,
  page: ({ who }) => `${who} filled one of your Missing Pages`,
  issue: () => "Your monthly issue is here",
  resolved: ({ who }) => `${who} settled a prediction you voted on`,
  opened: ({ catalog }) => `${catalog} is open. Go look!`,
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
  if (news.kind === "request") return "/friends";
  if (news.kind === "page") return "/pages";
  if (news.kind === "issue") return `/issue/${monthIn(news.timeZone, -1, new Date(news.at))}`;
  if (news.postId) return `/post/${news.postId}`;
  if (news.catalogId) return `/catalog/${news.catalogId}`;
  return news.username ? `/u/${news.username}` : "/friends";
}
