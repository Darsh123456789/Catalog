import type { SupabaseClient } from "@supabase/supabase-js";
import type { Audience } from "@/types/database";

export const MAX_PHOTOS = 10;
export type ReadyPhoto = {
  blob: Blob;
  width: number;
  height: number;
  /** Set on videos. `blob` is then the still that shows before it plays. */
  video?: { blob: Blob; seconds: number };
};

/** Shrinks a photo and re-encodes it, which also removes its location data. */
export async function preparePhoto(file: Blob, maxSide = 1800): Promise<ReadyPhoto> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("This browser can't open one of those photos. Try a JPEG or PNG.");
  }
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#fff";
  context.fillRect(0, 0, width, height);
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", 0.82),
  );
  if (!blob) throw new Error("That photo couldn't be processed.");
  return { blob, width, height };
}

type NewPost = {
  userId: string;
  caption: string;
  catalogId: string | null;
  photos: ReadyPhoto[];
  options?: string[];
  /** The poll has a right answer that its author will settle later. */
  prediction?: boolean;
  createdAt?: string;
  audience?: Audience;
  people?: string[];
  /** Friends who are on the card with you. */
  together?: string[];
};

export type SavedPhoto = {
  path: string;
  width: number;
  height: number;
  /** Set on videos, whose `path` is in the videos bucket and `poster` with the photos. */
  poster?: string;
  seconds?: number;
};

export const isVideo = (path: string) => /\.(mp4|webm)$/.test(path);

/** Deletes files of yours, whichever bucket they're in. */
export async function removeFiles(supabase: SupabaseClient, paths: (string | null | undefined)[]) {
  const files = paths.filter((path): path is string => Boolean(path));
  const videos = files.filter(isVideo);
  const photos = files.filter((path) => !isVideo(path));
  await Promise.all([
    photos.length ? supabase.storage.from("post-media").remove(photos) : null,
    videos.length ? supabase.storage.from("videos").remove(videos) : null,
  ]);
}

/** Uploads photos and videos, then runs `save`. Removes the uploads again if saving fails. */
export async function uploadPhotos<T>(
  supabase: SupabaseClient,
  userId: string,
  photos: ReadyPhoto[],
  save: (saved: SavedPhoto[]) => Promise<T>,
): Promise<T> {
  const saved = photos.map(({ width, height, video }): SavedPhoto => {
    const still = `${userId}/${crypto.randomUUID()}.jpg`;
    if (!video) return { path: still, width, height };
    const end = video.blob.type === "video/webm" ? "webm" : "mp4";
    return { path: `${userId}/${crypto.randomUUID()}.${end}`, width, height, poster: still, seconds: video.seconds };
  });
  try {
    const results = await Promise.all(
      saved.flatMap(({ path, poster }, i) => {
        const { blob, video } = photos[i];
        const still = supabase.storage.from("post-media").upload(poster ?? path, blob, { contentType: "image/jpeg" });
        if (!video) return [still];
        return [still, supabase.storage.from("videos").upload(path, video.blob, { contentType: video.blob.type })];
      }),
    );
    const failed = results.find((result) => result.error);
    if (failed) throw failed.error;
    return await save(saved);
  } catch (caught) {
    if (saved.length) await removeFiles(supabase, saved.flatMap(({ path, poster }) => [path, poster]));
    throw caught;
  }
}

export async function publishPost(supabase: SupabaseClient, post: NewPost) {
  return uploadPhotos(supabase, post.userId, post.photos, async (saved) => {
    if (post.prediction) {
      const { data, error } = await supabase.rpc("create_prediction", {
        p_caption: post.caption,
        p_catalog_id: post.catalogId,
        p_options: post.options ?? [],
        p_audience: post.audience ?? "everyone",
        p_people: post.people ?? [],
      });
      if (error) throw error;
      return data as string;
    }
    const { data, error } = await supabase.rpc("create_post", {
      p_caption: post.caption,
      p_catalog_id: post.catalogId,
      p_media: saved,
      p_options: post.options ?? [],
      p_created_at: post.createdAt ?? null,
      p_audience: post.audience ?? "everyone",
      p_people: post.people ?? [],
      p_with: post.together ?? [],
    });
    if (error) throw error;
    return data as string;
  });
}

export function errorText(caught: unknown, fallback: string) {
  const message = (caught as { message?: unknown } | null)?.message;
  return typeof message === "string" && message ? message : fallback;
}
