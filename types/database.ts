import type { ReactionKind } from "@/lib/reactions";

export type Profile = {
  id: string;
  username: string;
  full_name: string | null;
  avatar_url: string | null;
  bio: string | null;
};

export type Catalog = {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  is_private: boolean;
  opens_at: string | null;
  kind: "catalog" | "pass" | "friendship";
};

export type Pass = {
  catalog_id: string;
  holder_id: string | null;
  last_id: string | null;
  due_at: string;
  finished: boolean;
};

export type Streak = { days: number; today: number; target: number };

export type NotificationKind =
  | "request"
  | "accepted"
  | "post"
  | "like"
  | "comment"
  | "invite"
  | "joined"
  | "catalog_post"
  | "opened"
  | "turn"
  | "turn_missed"
  | "turn_declined"
  | "page"
  | "issue"
  | "resolved";

export type PostRow = {
  id: string;
  user_id: string;
  catalog_id: string | null;
  caption: string | null;
  image_url: string | null;
  created_at: string;
  notes_off: boolean;
  pinned_at: string | null;
};

export type Photo = { url: string; width: number | null; height: number | null };

export type Poll = {
  options: { id: string; label: string; votes: number }[];
  myVote: string | null;
  /** Set when the poll has a right answer. `answer` is null until its author settles it. */
  prediction: { answer: string | null } | null;
};

export type FeedPost = {
  id: string;
  /** Who is looking. */
  viewer: string;
  author: Profile;
  isMine: boolean;
  caption: string | null;
  createdAt: string;
  catalog: { id: string; title: string } | null;
  photos: Photo[];
  poll: Poll | null;
  reactions: Reaction[];
  myReaction: ReactionKind | null;
  notes: Note[];
  notesOff: boolean;
  pinned: boolean;
  /** You put it away for later. Only you know. */
  kept: boolean;
  /** Set on your own posts when only some people can see them. */
  audience: "only" | "except" | null;
  /** Shared by you a moment ago, so it opens with a small animation. */
  fresh: boolean;
};

export type Reaction = { kind: ReactionKind; person: Profile | null };

export type Note = {
  id: string;
  author: Profile | null;
  body: string;
  photo: Photo | null;
  isMine: boolean;
  createdAt: string;
  canDelete: boolean;
};

export type Audience = "everyone" | "only" | "except";

export type ExplorePerson = {
  post_id: string;
  author_id: string;
  username: string;
  full_name: string | null;
  avatar_url: string | null;
  caption: string | null;
  created_at: string;
  photo_count: number;
  preview: { path: string; width: number; height: number }[];
  mutual_friends: number;
};

export type Friendship = "none" | "sent" | "received" | "friends" | "blocked";
export type FormState = { error?: string; saved?: boolean };

export type MissingPage = {
  id: string;
  author_id: string;
  created_at: string;
  is_open: boolean;
  shared: boolean;
  path: string | null;
  width: number | null;
  height: number | null;
  caption: string | null;
};

export type Issue = {
  ready: boolean;
  cards: number;
  photos: number;
  nods: number;
  notes: number;
  streak: number;
  pages: number;
  filled: number;
  closest: string | null;
  busiest: number | null;
  top: string[];
};
