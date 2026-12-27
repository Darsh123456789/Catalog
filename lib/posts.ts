import type { SupabaseClient } from "@supabase/supabase-js";
import type { Supabase } from "@/lib/member";
import type { FeedPost, Photo, PostRow, Profile } from "@/types/database";

export const POST_COLUMNS = "id, user_id, catalog_id, caption, image_url, created_at, notes_off, pinned_at";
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

export async function hydratePosts(
  supabase: Supabase,
  userId: string,
  rows: PostRow[],
): Promise<FeedPost[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((row) => row.id);
  const catalogIds = [...new Set(rows.flatMap((row) => row.catalog_id ?? []))];

  const [catalogs, media, options, votes, likes, comments, rules, predictions, keeps] = await Promise.all([
    supabase.from("catalogs").select("id, title").in("id", catalogIds),
    supabase
      .from("post_media")
      .select("post_id, position, path, width, height")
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
      .select("id, post_id, user_id, body, photo_path, photo_width, photo_height, created_at")
      .in("post_id", ids)
      .order("created_at"),
    supabase.from("post_rules").select("post_id, mode").in("post_id", ids),
    supabase.from("predictions").select("post_id, answer_id").in("post_id", ids),
    supabase.from("keeps").select("post_id").in("post_id", ids),
  ]);
  for (const result of [catalogs, media, options, votes, likes, comments, rules, predictions, keeps]) {
    if (result.error) throw new Error(result.error.message);
  }

  const personIds = [
    ...new Set([
      ...rows.map((row) => row.user_id),
      ...comments.data!.map((comment) => comment.user_id as string),
      ...likes.data!.map((like) => like.user_id as string),
    ]),
  ];
  const [urls, profiles] = await Promise.all([
    signPhotos(supabase, [
      ...media.data!.map((item) => item.path as string),
      ...comments.data!.flatMap((comment) => (comment.photo_path as string | null) ?? []),
    ]),
    supabase.from("profiles").select(PROFILE_COLUMNS).in("id", personIds),
  ]);
  if (profiles.error) throw new Error(profiles.error.message);
  const authors = new Map((profiles.data as Profile[]).map((p) => [p.id, p]));
  const titles = new Map(catalogs.data!.map((c) => [c.id as string, c.title as string]));

  return rows.flatMap((row) => {
    const author = authors.get(row.user_id);
    if (!author) return [];

    const photos: Photo[] = media
      .data!.filter((item) => item.post_id === row.id)
      .flatMap((item) => {
        const url = urls.get(item.path);
        return url ? [{ url, width: item.width, height: item.height }] : [];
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
            isMine: comment.user_id === userId,
            createdAt: comment.created_at,
            canDelete: comment.user_id === userId || row.user_id === userId,
          })),
        audience: rules.data!.find((rule) => rule.post_id === row.id)?.mode ?? null,
        fresh: row.user_id === userId && Date.now() - Date.parse(row.created_at) < 10_000,
      },
    ];
  });
}
