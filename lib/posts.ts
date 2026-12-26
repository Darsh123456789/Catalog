import type { Supabase } from "@/lib/member";
import type { FeedPost, Photo, PostRow, Profile } from "@/types/database";

export const POST_COLUMNS = "id, user_id, catalog_id, caption, image_url, created_at";
export const PROFILE_COLUMNS = "id, username, full_name, avatar_url, bio";

/** Photos are private, so each page load gets links that stop working after an hour. */
export async function signPhotos(supabase: Supabase, paths: string[]) {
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
  const authorIds = [...new Set(rows.map((row) => row.user_id))];
  const catalogIds = [...new Set(rows.flatMap((row) => row.catalog_id ?? []))];

  const [profiles, catalogs, media, options, votes, likes, comments] = await Promise.all([
    supabase.from("profiles").select(PROFILE_COLUMNS).in("id", authorIds),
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
    supabase.from("likes").select("post_id, user_id").in("post_id", ids),
    supabase.from("comments").select("post_id").in("post_id", ids),
  ]);
  for (const result of [profiles, catalogs, media, options, votes, likes, comments]) {
    if (result.error) throw new Error(result.error.message);
  }

  const urls = await signPhotos(supabase, media.data!.map((item) => item.path as string));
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
    const title = row.catalog_id ? titles.get(row.catalog_id) : undefined;

    return [
      {
        id: row.id,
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
            }
          : null,
        likes: postLikes.length,
        liked: postLikes.some((like) => like.user_id === userId),
        comments: comments.data!.filter((comment) => comment.post_id === row.id).length,
      },
    ];
  });
}
