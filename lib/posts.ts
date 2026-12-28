import type { SupabaseClient } from "@supabase/supabase-js";
import type { Supabase } from "@/lib/member";
import type { FeedPost, Photo, PostRow, Profile } from "@/types/database";

export const POST_COLUMNS = "id, user_id, catalog_id, caption, image_url, created_at, notes_off, pinned_at, only_me, replies_off, note_likes_off, returned_from";
export const PROFILE_COLUMNS = "id, username, full_name, avatar_url, bio";

/** Photos are private, so each page load gets links that stop working after an hour. */
export async function signPhotos(supabase: SupabaseClient, paths: string[]) {
  if (paths.length === 0) return new Map<string, string>();
  const { data, error } = await supabase.storage
    .from("post-media")
    .createSignedUrls(paths, 60 * 60);
  if (error) throw new Error(error.message);
  return new Map(
    data.flatMap((item) => (item.path && item.signedUrl ? [[item.path, item.signedUrl]] : [])),
  );
}

/** The same for videos. */
export async function signVideos(supabase: SupabaseClient, paths: string[]) {
  if (paths.length === 0) return new Map<string, string>();
  const { data } = await supabase.storage.from("videos").createSignedUrls(paths, 60 * 60);
  return new Map(
    (data ?? []).flatMap((item) => (item.path && item.signedUrl ? [[item.path, item.signedUrl]] : [])),
  );
}

export async function hydratePosts(
  supabase: Supabase,
  userId: string,
  rows: PostRow[],
): Promise<FeedPost[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((row) => row.id);
  const catalogIds = [...new Set(rows.flatMap((row) => row.catalog_id ?? []))];

  const [catalogs, media, options, votes, likes, comments, rules, predictions, keeps, people, writable, noteLikes] = await Promise.all([
    supabase.from("catalogs").select("id, title").in("id", catalogIds),
    supabase
      .from("post_media")
      .select("post_id, position, path, width, height, seconds, poster")
      .in("post_id", ids)
      .order("position"),
    supabase
      .from("poll_options")
      .select("id, post_id, position, label")
      .in("post_id", ids)
      .order("position"),
    supabase.from("poll_votes").select("post_id, option_id, user_id").in("post_id", ids),
    supabase.from("likes").select("post_id, user_id, kind").in("post_id", ids).order("created_at", { ascending: false }),
    supabase
      .from("comments")
      .select("id, post_id, user_id, body, photo_path, photo_width, photo_height, parent_id, created_at")
      .in("post_id", ids)
      .order("created_at"),
    supabase.from("post_rules").select("post_id, mode").in("post_id", ids),
    supabase.from("predictions").select("post_id, answer_id").in("post_id", ids),
    supabase.from("keeps").select("post_id").in("post_id", ids),
    supabase.from("post_people").select("post_id, user_id, joined").in("post_id", ids),
    supabase.rpc("can_write_on", { p_posts: ids }),
    supabase.rpc("note_likes", { p_posts: ids }),
  ]);
  for (const result of [catalogs, media, options, votes, likes, comments, rules, predictions, keeps, people, writable, noteLikes]) {
    if (result.error) throw new Error(result.error.message);
  }

  const personIds = [
    ...new Set([
      ...rows.map((row) => row.user_id),
      ...comments.data!.map((comment) => comment.user_id as string),
      ...likes.data!.map((like) => like.user_id as string),
      ...people.data!.map((person) => person.user_id as string),
    ]),
  ];
  const [urls, videos, profiles] = await Promise.all([
    signPhotos(supabase, [
      ...media.data!.map((item) => (item.poster ?? item.path) as string),
      ...comments.data!.flatMap((comment) => (comment.photo_path as string | null) ?? []),
    ]),
    signVideos(supabase, media.data!.flatMap((item) => (item.seconds ? [item.path as string] : []))),
    supabase.from("profiles").select(PROFILE_COLUMNS).in("id", personIds),
  ]);
  if (profiles.error) throw new Error(profiles.error.message);
  const authors = new Map((profiles.data as Profile[]).map((p) => [p.id, p]));
  const canWrite = new Set(writable.data as string[]);
  const liked = new Map(
    (noteLikes.data as { note_id: string; likes: number; mine: boolean }[]).map((row) => [row.note_id, row]),
  );
  const titles = new Map(catalogs.data!.map((c) => [c.id as string, c.title as string]));

  return rows.flatMap((row) => {
    const author = authors.get(row.user_id);
    if (!author) return [];

    const photos: Photo[] = media
      .data!.filter((item) => item.post_id === row.id)
      .flatMap((item) => {
        const url = urls.get(item.poster ?? item.path);
        const video = item.seconds ? videos.get(item.path) : undefined;
        return url
          ? [{ url, width: item.width, height: item.height, ...(video && { video: { url: video, seconds: item.seconds } }) }]
          : [];
      });
    // Posts from before multi-photo support keep their image on the post itself.
    if (photos.length === 0 && row.image_url) {
      const url = row.image_url.startsWith("http")
        ? row.image_url
        : supabase.storage.from("post-images").getPublicUrl(row.image_url).data.publicUrl;
      photos.push({ url, width: null, height: null });
    }

    const postVotes = votes.data!.filter((vote) => vote.post_id === row.id);
    const postOptions = options.data!.filter((option) => option.post_id === row.id);
    const postLikes = likes.data!.filter((like) => like.post_id === row.id);
    const prediction = predictions.data!.find((item) => item.post_id === row.id);
    const title = row.catalog_id ? titles.get(row.catalog_id) : undefined;

    return [
      {
        id: row.id,
        viewer: userId,
        author,
        isMine: row.user_id === userId,
        caption: row.caption,
        createdAt: row.created_at,
        catalog: title ? { id: row.catalog_id!, title } : null,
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
          .data!.filter((person) => person.post_id === row.id && person.joined)
          .flatMap((person) => authors.get(person.user_id) ?? []),
        onIt: ((on) => (on ? (on.joined ? "joined" : "asked") : null))(
          people.data!.find((person) => person.post_id === row.id && person.user_id === userId),
        ),
        returnedFrom: row.returned_from,
        pinned: row.pinned_at !== null,
        kept: keeps.data!.some((keep) => keep.post_id === row.id),
        // A note can be from a friend of the author whom you aren't allowed to find.
        notes: comments
          .data!.filter((comment) => comment.post_id === row.id)
          .map((comment) => ({
            id: comment.id,
            author: authors.get(comment.user_id) ?? null,
            body: comment.body,
            photo:
              comment.photo_path && urls.has(comment.photo_path)
                ? {
                    url: urls.get(comment.photo_path)!,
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
        audience: row.only_me ? "me" : (rules.data!.find((rule) => rule.post_id === row.id)?.mode ?? null),
        fresh: row.user_id === userId && Date.now() - Date.parse(row.created_at) < 10_000,
      },
    ];
  });
}

/** Just enough of each card to recognise it in a list. */
export async function getSortCards(supabase: Supabase, rows: { id: string; caption: string | null }[]) {
  const { data } = await supabase
    .from("post_media")
    .select("post_id, path, poster, seconds")
    .in("post_id", rows.map((row) => row.id))
    .eq("position", 0);
  const media = new Map((data ?? []).map((item) => [item.post_id as string, item]));
  const urls = await signPhotos(supabase, (data ?? []).map((item) => (item.poster ?? item.path) as string));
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
