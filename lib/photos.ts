import type { SupabaseClient } from "@supabase/supabase-js";
import type { Audience } from "@/types/database";

export const MAX_PHOTOS = 10;
export type ReadyPhoto = {
  blob: Blob;
  width: number;
  height: number;
  /** Set on videos. `blob` is then the still that shows before it plays. */
  video?: { blob: Blob; seconds: number };
  /** Goes up exactly as it is, so it keeps moving. */
  gif?: true;
};

const GIF_LIMIT = 5 * 1024 * 1024;
export async function prepareGif(file: Blob): Promise<ReadyPhoto> {
  const start = await file.slice(0, 4).text();
  if (start !== "GIF8") throw new Error("That isn't a GIF. Try another file.");
  if (file.size > GIF_LIMIT) throw new Error("That GIF is over 5 MB. Try a smaller one.");
  const still = await createImageBitmap(file).catch(() => null);
  if (!still) throw new Error("This browser can't open that GIF.");
  const { width, height } = still;
  still.close();
  return { blob: file, width, height, gif: true };
}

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

/** Copies that go up next to a photo, by longest side. `signPhotos` picks one to show. */
const COPIES = { m: { side: 1350, quality: 0.76 }, s: { side: 560, quality: 0.7 } };
const copyPath = (path: string, size: keyof typeof COPIES) => path.replace(/\.jpg$/, `_${size}.jpg`);

/**
 * Uploads a photo with its smaller copies. Only the photo itself has to work: without a
 * copy, the whole photo shows in its place.
 */
export async function uploadPhoto(supabase: SupabaseClient, path: string, blob: Blob) {
  const bucket = supabase.storage.from("post-media");
  const options = { contentType: "image/jpeg", cacheControl: "31536000" };
  const [result] = await Promise.all([bucket.upload(path, blob, options), uploadCopies(supabase, path, blob)]);
  return result;
}

export async function uploadCopies(supabase: SupabaseClient, path: string, blob: Blob) {
  const bucket = supabase.storage.from("post-media");
  try {
    const bitmap = await createImageBitmap(blob);
    await Promise.all(
      (Object.keys(COPIES) as (keyof typeof COPIES)[]).map(async (size) => {
        const { side, quality } = COPIES[size];
        const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        const context = canvas.getContext("2d")!;
        context.imageSmoothingQuality = "high";
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        const copy = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
        if (copy) await bucket.upload(copyPath(path, size), copy, { contentType: "image/jpeg", cacheControl: "31536000" });
      }),
    );
    bitmap.close();
  } catch {}
}

export const isVideo = (path: string) => /\.(mp4|webm)$/.test(path);

/** Deletes files of yours, whichever bucket they're in. */
export async function removeFiles(supabase: SupabaseClient, paths: (string | null | undefined)[]) {
  const files = paths.filter((path): path is string => Boolean(path));
  const videos = files.filter(isVideo);
  const photos = files
    .filter((path) => !isVideo(path))
    .flatMap((path) => [path, copyPath(path, "m"), copyPath(path, "s")]);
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
  const saved = photos.map(({ width, height, video, gif }): SavedPhoto => {
    const still = `${userId}/${crypto.randomUUID()}.${gif ? "gif" : "jpg"}`;
    if (!video) return { path: still, width, height };
    const end = video.blob.type === "video/webm" ? "webm" : "mp4";
    return { path: `${userId}/${crypto.randomUUID()}.${end}`, width, height, poster: still, seconds: video.seconds };
  });
  try {
    const results = await Promise.all(
      saved.flatMap(({ path, poster }, i) => {
        const { blob, video, gif } = photos[i];
        if (gif) return [supabase.storage.from("post-media").upload(path, blob, { contentType: "image/gif", cacheControl: "31536000" })];
        const still = uploadPhoto(supabase, poster ?? path, blob);
        if (!video) return [still];
        return [still, supabase.storage.from("videos").upload(path, video.blob, { contentType: video.blob.type, cacheControl: "31536000" })];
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
