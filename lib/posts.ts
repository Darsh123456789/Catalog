import type { SupabaseClient } from "@supabase/supabase-js";
import type { Color } from "@/lib/look";
import type { Supabase } from "@/lib/member";
import type { ReactionKind } from "@/lib/reactions";
import type { FeedPost, Photo, PostRow, Profile, Words } from "@/types/database";

export const POST_COLUMNS = "id, user_id, catalog_id, caption, image_url, created_at, notes_off, pinned_at, only_me, replies_off, note_likes_off, returned_from";
export const PROFILE_COLUMNS = "id, username, full_name, avatar_url, bio";

/**
 * Photos come in three sizes: the whole thing, one that fills a phone (m), and a small one
 * for grids and lists (s). See `uploadPhotos`.
 */
export type PhotoSize = "full" | "m" | "s";
const sized = (path: string, size: PhotoSize) => (size === "full" ? path : path.replace(/\.jpg$/, `_${size}.jpg`));

// Links last an hour. Handing out the same one for half of that saves a trip, and lets
// phones reuse what they already downloaded. Kept per person: a link is only ever given
// back to someone the database gave it to.
const LIFE = 60 * 60;
const KEEP = 30 * 60 * 1000;
const links = new Map<string, { url: string; until: number }>();

async function sign(supabase: SupabaseClient, bucket: string, paths: string[], viewer?: string) {
  const urls = new Map<string, string>();
  const now = Date.now();
  const key = (path: string) => `${viewer}|${bucket}|${path}`;
  const missing = [...new Set(paths)].filter((path) => {
    const kept = viewer ? links.get(key(path)) : undefined;
    if (!kept || kept.until < now) return true;
    urls.set(path, kept.url);
    return false;
  });
  if (!missing.length) return urls;
  const { data, error } = await supabase.storage.from(bucket).createSignedUrls(missing, LIFE);
  if (error) throw new Error(error.message);
  for (const { path, signedUrl } of data) {
    if (!path || !signedUrl) continue;
    urls.set(path, signedUrl);
    if (viewer) links.set(key(path), { url: signedUrl, until: now + KEEP });
  }
  // The oldest go first once there are too many.
  for (const old of links.keys()) {
    if (links.size <= 20_000) break;
    links.delete(old);
  }
  return urls;
}

/**
 * Photos are private, so each needs a link, which stops working after an hour. Pass
 * `viewer` on the server only, and only with the id of the person signed in.
 */
export async function signPhotos(
  supabase: SupabaseClient,
  paths: string[],
  { size = "full", viewer }: { size?: PhotoSize; viewer?: string } = {},
) {
  const urls = new Map<string, string>();
  if (!paths.length) return urls;
  if (size === "full") return sign(supabase, "post-media", paths, viewer);
  const found = await sign(supabase, "post-media", paths.map((path) => sized(path, size)), viewer);
  // Older photos have no smaller copies, so they show whole.
  const without = paths.filter((path) => !found.has(sized(path, size)));
  const whole = without.length ? await sign(supabase, "post-media", without, viewer) : urls;
  for (const path of paths) {
    const url = found.get(sized(path, size)) ?? whole.get(path);
    if (url) urls.set(path, url);
  }
  return urls;
}

/** The same for videos. A video that can't be linked just shows its still. */
export async function signVideos(supabase: SupabaseClient, paths: string[], viewer?: string) {
  if (!paths.length) return new Map<string, string>();
  return sign(supabase, "videos", paths, viewer).catch(() => new Map<string, string>());
}

type Media = {
  post_id: string;
  position: number;
  path: string;
  width: number;
  height: number;
  seconds: number | null;
  poster: string | null;
};
/** What `card_details` gathers for a set of cards, already limited to what you may see. */
export type CardDetails = {
  catalogs: { id: string; title: string; color: Color | null }[];
  papers: ({ post_id: string; text_size?: Words["size"]; text_align?: Words["align"] } & Pick<Words, "paper" | "lettering">)[];
  media: Media[];
  options: { id: string; post_id: string; position: number; label: string }[];
  votes: { post_id: string; option_id: string; user_id: string }[];
  likes: { post_id: string; user_id: string; kind: ReactionKind }[];
  comments: {
    id: string;
    post_id: string;
    user_id: string;
    body: string;
    photo_path: string | null;
    photo_width: number | null;
    photo_height: number | null;
    parent_id: string | null;
    created_at: string;
  }[];
  rules: { post_id: string; mode: "only" | "except" }[];
  predictions: { post_id: string; answer_id: string | null }[];
  keeps: string[];
  people: { post_id: string; user_id: string; joined: boolean }[];
  writable: string[];
  note_likes: { note_id: string; likes: number; mine: boolean }[];
  profiles: Profile[];
};

/** Turns rows into whole cards. Pass `details` when the page already fetched them. */
export async function hydratePosts(
  supabase: Supabase,
  userId: string,
  rows: PostRow[],
  { size = "m", details }: { size?: PhotoSize; details?: CardDetails | null } = {},
): Promise<FeedPost[]> {
  if (rows.length === 0) return [];
  let known = details;
  if (!known) {
    const { data, error } = await supabase.rpc("card_details", { p_posts: rows.map((row) => row.id) });
    if (error) throw new Error(error.message);
    known = data as CardDetails;
  }
  const { media, options, votes, likes, comments, rules, predictions, people } = known;
  const [urls, notePhotos, videos] = await Promise.all([
    signPhotos(supabase, media.map((item) => item.poster ?? item.path), { size, viewer: userId }),
    signPhotos(supabase, comments.flatMap((comment) => comment.photo_path ?? []), { viewer: userId }),
    signVideos(supabase, media.flatMap((item) => (item.seconds ? [item.path] : [])), userId),
  ]);
  const authors = new Map(known.profiles.map((p) => [p.id, p]));
  const canWrite = new Set(known.writable);
  const keeps = new Set(known.keeps);
  const liked = new Map(known.note_likes.map((row) => [row.note_id, row]));
  const titles = new Map(known.catalogs.map((c) => [c.id, c]));

  return rows.flatMap((row) => {
    const author = authors.get(row.user_id);
    if (!author) return [];

    const photos: Photo[] = media
      .filter((item) => item.post_id === row.id)
      .flatMap((item) => {
        const url = urls.get(item.poster ?? item.path);
        const video = item.seconds ? videos.get(item.path) : undefined;
        if (!url) return [];
        const photo: Photo = { url, width: item.width, height: item.height };
        if (video && item.seconds) photo.video = { url: video, seconds: item.seconds };
        return [photo];
      });
    // Posts from before multi-photo support keep their image on the post itself.
    if (photos.length === 0 && row.image_url) {
      const url = row.image_url.startsWith("http")
        ? row.image_url
        : supabase.storage.from("post-images").getPublicUrl(row.image_url).data.publicUrl;
      photos.push({ url, width: null, height: null });
    }

    const postVotes = votes.filter((vote) => vote.post_id === row.id);
    const postOptions = options.filter((option) => option.post_id === row.id);
    const postLikes = likes.filter((like) => like.post_id === row.id);
    const prediction = predictions.find((item) => item.post_id === row.id);
    const catalog = row.catalog_id ? titles.get(row.catalog_id) : undefined;
    const paper = known.papers.find((item) => item.post_id === row.id);

    return [
      {
        id: row.id,
        viewer: userId,
        author,
        isMine: row.user_id === userId,
        caption: row.caption,
        createdAt: row.created_at,
        catalog: catalog ?? null,
        words: {
          paper: paper?.paper ?? null,
          lettering: paper?.lettering ?? null,
          size: paper?.text_size ?? null,
          align: paper?.text_align ?? null,
        },
        photos,
        poll: postOptions.length
          ? {
              options: postOptions.map((option) => ({
                id: option.id,
                label: option.label,
                votes: postVotes.filter((vote) => vote.option_id === option.id).length,
              })),
              myVote: postVotes.find((vote) => vote.user_id === userId)?.option_id ?? null,
              prediction: prediction ? { answer: prediction.answer_id } : null,
            }
          : null,
        reactions: postLikes.map((like) => ({ kind: like.kind, person: authors.get(like.user_id) ?? null })),
        myReaction: postLikes.find((like) => like.user_id === userId)?.kind ?? null,
        notesOff: row.notes_off,
        repliesOff: row.replies_off,
        noteLikesOff: row.note_likes_off,
        canWrite: canWrite.has(row.id),
        people: people
          .filter((person) => person.post_id === row.id && person.joined)
          .flatMap((person) => authors.get(person.user_id) ?? []),
        onIt: ((on) => (on ? (on.joined ? "joined" : "asked") : null))(
          people.find((person) => person.post_id === row.id && person.user_id === userId),
        ),
        returnedFrom: row.returned_from,
        pinned: row.pinned_at !== null,
        kept: keeps.has(row.id),
        // A note can be from a friend of the author whom you aren't allowed to find.
        notes: comments
          .filter((comment) => comment.post_id === row.id)
          .map((comment) => ({
            id: comment.id,
            author: authors.get(comment.user_id) ?? null,
            body: comment.body,
            photo:
              comment.photo_path && notePhotos.has(comment.photo_path)
                ? {
                    url: notePhotos.get(comment.photo_path)!,
                    width: comment.photo_width,
                    height: comment.photo_height,
                  }
                : null,
            parentId: comment.parent_id,
            likes: liked.get(comment.id)?.likes ?? 0,
            liked: liked.get(comment.id)?.mine ?? false,
            isMine: comment.user_id === userId,
            createdAt: comment.created_at,
            canDelete: comment.user_id === userId || row.user_id === userId,
          })),
        audience: row.only_me ? "me" : (rules.find((rule) => rule.post_id === row.id)?.mode ?? null),
        fresh: row.user_id === userId && Date.now() - Date.parse(row.created_at) < 10_000,
      },
    ];
  });
}

/** Just enough of each card to recognise it in a list. */
export async function getSortCards(supabase: Supabase, viewer: string, rows: { id: string; caption: string | null }[]) {
  const { data } = await supabase
    .from("post_media")
    .select("post_id, path, poster, seconds")
    .in("post_id", rows.map((row) => row.id))
    .eq("position", 0);
  const media = new Map((data ?? []).map((item) => [item.post_id as string, item]));
  const urls = await signPhotos(supabase, (data ?? []).map((item) => (item.poster ?? item.path) as string), {
    size: "s",
    viewer,
  });
  return rows.map(({ id, caption }) => {
    const item = media.get(id);
    return {
      id,
      caption,
      photo: (item && urls.get(item.poster ?? item.path)) || null,
      video: Boolean(item?.seconds),
    };
  });
}
