import type { SupabaseClient } from "@supabase/supabase-js";
import type { Color } from "@/lib/look";
import { displayName } from "@/lib/people";
import { signPhotos, signVideos } from "@/lib/posts";
import type { ReactionKind } from "@/lib/reactions";
import type { Photo } from "@/types/database";

export type Seat = {
  id: string;
  username: string;
  full_name: string | null;
  avatar_url: string | null;
  read_at: string;
};

export const BACKDROPS = { lines: "Lines", dots: "Dots", squares: "Squares" } as const;
/** How a booth looks to you. The others see their own. */
export type Table = { color: Color | null; backdrop: keyof typeof BACKDROPS | null };

export type Booth = {
  id: string;
  title: string | null;
  is_group: boolean;
  muted: boolean;
  last_at: string;
  /** False once two people stop being friends: they can read, not write. */
  open: boolean;
  /** Everyone except you. */
  people: Seat[];
  last: {
    user_id: string;
    body: string | null;
    event: SlipEvent | null;
    taken_back: boolean;
    photo: boolean;
    video: boolean;
    voice: boolean;
    card: boolean;
  } | null;
  unread: number;
};

type SlipEvent = "call" | "missed" | "joined" | "left" | "named";

export type SharedCard = { id: string; by: string; caption: string | null; photo: string | null };

export type Slip = {
  id: string;
  userId: string;
  body: string | null;
  photo: Photo | null;
  voice: { url: string; seconds: number } | null;
  /** null when it was never a card; "gone" when it's deleted or not shared with you. */
  card: SharedCard | "gone" | null;
  replyTo: string | null;
  event: SlipEvent | null;
  carved: boolean;
  takenBack: boolean;
  edited: boolean;
  createdAt: string;
  reactions: { userId: string; kind: ReactionKind }[];
  /** Only on your own, before the server has it. */
  state?: "sending" | "failed";
};

export const boothName = (booth: Pick<Booth, "title" | "people">) =>
  booth.title ||
  booth.people
    .slice(0, 3)
    .map((person) => (booth.people.length > 1 ? displayName(person).split(" ")[0] : displayName(person)))
    .join(", ") + (booth.people.length > 3 ? ` and ${booth.people.length - 3} more` : "") ||
  "Empty booth";

export async function getBooths(supabase: SupabaseClient, id?: string) {
  const { data, error } = await supabase.rpc("my_booths", id ? { p_booth: id } : {});
  if (error) throw new Error(error.message);
  return data as Booth[];
}

const COLUMNS =
  "id, user_id, body, photo_path, photo_width, photo_height, video_path, video_seconds, edited_at, voice_path, voice_seconds, post_id, reply_to, event, carved_at, taken_back, created_at";
type Row = {
  id: string;
  user_id: string;
  body: string | null;
  photo_path: string | null;
  photo_width: number | null;
  photo_height: number | null;
  video_path: string | null;
  video_seconds: number | null;
  edited_at: string | null;
  voice_path: string | null;
  voice_seconds: number | null;
  post_id: string | null;
  reply_to: string | null;
  event: SlipEvent | null;
  carved_at: string | null;
  taken_back: boolean;
  created_at: string;
};

export const SLIP_PAGE = 40;

/** Slips from one booth, oldest first. Works on the server and in the browser. */
export async function getSlips(
  supabase: SupabaseClient,
  boothId: string,
  { before, ids, carved, media, words }: { before?: string; ids?: string[]; carved?: boolean; media?: boolean; words?: string } = {},
): Promise<Slip[]> {
  let query = supabase.from("slips").select(COLUMNS).eq("booth_id", boothId);
  if (before) query = query.lt("created_at", before);
  if (ids) query = query.in("id", ids);
  if (media) query = query.not("photo_path", "is", null);
  // Backslashes keep % and _ from meaning "anything" to the database.
  if (words) query = query.ilike("body", `%${words.replace(/[\\%_]/g, "\\$&")}%`);
  if (carved) query = query.not("carved_at", "is", null);
  const { data, error } = await query.order("created_at", { ascending: false }).limit(SLIP_PAGE);
  if (error) throw new Error(error.message);
  const rows = (data as Row[]).reverse();
  if (!rows.length) return [];

  const voicePaths = rows.flatMap((row) => row.voice_path ?? []);
  const [photos, videos, voices, reactions, cards] = await Promise.all([
    signPhotos(supabase, rows.flatMap((row) => row.photo_path ?? [])),
    signVideos(supabase, rows.flatMap((row) => row.video_path ?? [])),
    signVoices(supabase, voicePaths),
    supabase.from("slip_reactions").select("slip_id, user_id, kind").in("slip_id", rows.map((row) => row.id)),
    getSharedCards(supabase, [...new Set(rows.flatMap((row) => row.post_id ?? []))]),
  ]);

  return rows.map((row) => {
    const photo = row.photo_path ? photos.get(row.photo_path) : undefined;
    const video = row.video_path ? videos.get(row.video_path) : undefined;
    const voice = row.voice_path ? voices.get(row.voice_path) : undefined;
    const empty = !row.body && !row.photo_path && !row.voice_path && !row.event && !row.taken_back;
    return {
      id: row.id,
      userId: row.user_id,
      body: row.body,
      photo: photo
        ? {
            url: photo,
            width: row.photo_width,
            height: row.photo_height,
            ...(video && { video: { url: video, seconds: row.video_seconds! } }),
          }
        : null,
      voice: voice ? { url: voice, seconds: row.voice_seconds! } : null,
      card: row.post_id ? (cards.get(row.post_id) ?? "gone") : empty ? "gone" : null,
      replyTo: row.reply_to,
      event: row.event,
      carved: row.carved_at !== null,
      takenBack: row.taken_back,
      edited: row.edited_at !== null,
      createdAt: row.created_at,
      reactions: (reactions.data ?? [])
        .filter((reaction) => reaction.slip_id === row.id)
        .map((reaction) => ({ userId: reaction.user_id, kind: reaction.kind })),
    };
  });
}

async function signVoices(supabase: SupabaseClient, paths: string[]) {
  if (!paths.length) return new Map<string, string>();
  const { data } = await supabase.storage.from("voice").createSignedUrls(paths, 60 * 60);
  return new Map((data ?? []).flatMap((item) => (item.path && item.signedUrl ? [[item.path, item.signedUrl]] : [])));
}

export async function getSharedCards(supabase: SupabaseClient, ids: string[]) {
  if (!ids.length) return new Map<string, SharedCard>();
  const [{ data: posts }, { data: media }] = await Promise.all([
    supabase.from("posts").select("id, user_id, caption").in("id", ids),
    supabase.from("post_media").select("post_id, path, poster").in("post_id", ids).eq("position", 0),
  ]);
  const [{ data: people }, urls] = await Promise.all([
    supabase.from("profiles").select("id, username, full_name").in("id", (posts ?? []).map((post) => post.user_id)),
    signPhotos(supabase, (media ?? []).map((item) => item.poster ?? item.path), { size: "s" }),
  ]);
  return new Map<string, SharedCard>(
    (posts ?? []).map((post) => {
      const author = people?.find((person) => person.id === post.user_id);
      const item = media?.find((found) => found.post_id === post.id);
      const path = item?.poster ?? item?.path;
      return [
        post.id,
        {
          id: post.id,
          by: author ? displayName(author) : "Someone",
          caption: post.caption,
          photo: (path && urls.get(path)) || null,
        },
      ];
    }),
  );
}

/** One line about a slip, for lists and replies. */
export function gist(slip: {
  body: string | null;
  event?: SlipEvent | null;
  takenBack?: boolean;
  photo?: unknown;
  video?: boolean;
  voice?: unknown;
  card?: unknown;
}) {
  if (slip.takenBack) return "Took back a slip";
  if (slip.event) {
    return {
      call: `Call, ${slip.body}`,
      missed: "Missed call",
      joined: "Sat down",
      left: "Left the booth",
      named: slip.body ? `Named the booth ${slip.body}` : "Removed the booth's name",
    }[slip.event];
  }
  if (slip.body) return slip.body;
  const video = slip.video || Boolean((slip.photo as Photo | null | undefined)?.video);
  return video ? "Video" : slip.photo ? "Photo" : slip.voice ? "Voice note" : "Card";
}
