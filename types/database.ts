import type { Color } from "@/lib/look";
import type { ReactionKind } from "@/lib/reactions";

export type Profile = {
  id: string;
  username: string;
  full_name: string | null;
  avatar_url: string | null;
  bio: string | null;
};

/** With the parts only a profile page shows. */
export type FullProfile = Profile & {
  cover_url: string | null;
  link: string | null;
  now_line: string | null;
  color: Color | null;
  photo_shape: "square" | "tab" | null;
  /** How many cards go across. */
  grid: 2 | 3;
  hidden: string[];
};

export type Catalog = {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  is_private: boolean;
  opens_at: string | null;
  kind: "catalog" | "pass" | "friendship";
  color: Color | null;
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
  | "added"
  | "accepted"
  | "post"
  | "like"
  | "comment"
  | "reply"
  | "note_like"
  | "with"
  | "returned"
  | "invite"
  | "joined"
  | "catalog_post"
  | "opened"
  | "turn"
  | "turn_missed"
  | "turn_declined"
  | "page"
  | "issue"
  | "resolved"
  | "report"
  | "looked"
  | "taken_down"
  | "put_back";

export type PostRow = {
  id: string;
  user_id: string;
  catalog_id: string | null;
  caption: string | null;
  image_url: string | null;
  created_at: string;
  notes_off: boolean;
  pinned_at: string | null;
  only_me: boolean;
  replies_off: boolean;
  note_likes_off: boolean;
  returned_from: string | null;
};

export type Photo = {
  url: string;
  width: number | null;
  height: number | null;
  /** Set on videos. `url` is then the still that shows before it plays. */
  video?: { url: string; seconds: number };
};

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
  catalog: { id: string; title: string; color: Color | null } | null;
  /** How a words card looks. */
  /** Paper, lettering, size and side, on cards that are only words. */
  words: Words;
  photos: Photo[];
  poll: Poll | null;
  reactions: Reaction[];
  myReaction: ReactionKind | null;
  notes: Note[];
  notesOff: boolean;
  repliesOff: boolean;
  noteLikesOff: boolean;
  /** You can write, reply and like here. The author may have limited who can. */
  canWrite: boolean;
  /** People who are on this card with its author. */
  people: Profile[];
  /** You were put on this card. */
  onIt: "asked" | "joined" | null;
  /** The deleted catalog this came back from. Only you see it until you decide. */
  returnedFrom: string | null;
  pinned: boolean;
  /** You put it away for later. Only you know. */
  kept: boolean;
  /** Set on your own posts when only some people can see them. */
  audience: "only" | "except" | "me" | null;
  /** Shared by you a moment ago, so it opens with a small animation. */
  fresh: boolean;
};

export type Reaction = { kind: ReactionKind; person: Profile | null };

export type Note = {
  id: string;
  author: Profile | null;
  body: string;
  photo: Photo | null;
  /** The note this one answers. */
  parentId: string | null;
  likes: number;
  liked: boolean;
  isMine: boolean;
  createdAt: string;
  canDelete: boolean;
};

export type Audience = "everyone" | "only" | "except" | "me";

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

export type Sticky = {
  id: string;
  user_id: string;
  username: string;
  full_name: string | null;
  avatar_url: string | null;
  path: string | null;
  poster: string | null;
  seconds: number | null;
  width: number | null;
  height: number | null;
  body: string | null;
  paper: Paper;
  created_at: string;
  seen: boolean;
  /** How many people looked. Only on your own. */
  views: number | null;
  url?: string;
  /** A small copy, for the row at the top of the Drawer. */
  tile?: string;
  videoUrl?: string;
};
export type Paper = "tab" | "ink" | "sky" | "rose" | "sand";

/**
 * Where you stand with someone.
 * added: you added them, so they see your cards. asked: the same, but they want to say yes first.
 * received: they added you. requested: they'd like to, and you want to be asked first.
 * friends: you added each other, so you both see everything.
 */
export type Friendship = "none" | "added" | "asked" | "received" | "requested" | "friends" | "blocked";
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

export type Words = {
  paper: Paper | null;
  lettering: Lettering | null;
  size: "small" | "big" | null;
  align: "left" | "center" | null;
};
/** Handwriting on cards. Without one, it's the app's own lettering. */
export type Lettering = "hand" | "type" | "book";
