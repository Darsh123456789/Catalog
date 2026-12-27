import type { SupabaseClient } from "@supabase/supabase-js";
import type { Audience } from "@/types/database";

export const MAX_PHOTOS = 10;
export type ReadyPhoto = { blob: Blob; width: number; height: number };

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
};

export type SavedPhoto = { path: string; width: number; height: number };

/** Uploads photos, then runs `save`. Removes the uploads again if saving fails. */
export async function uploadPhotos<T>(
  supabase: SupabaseClient,
  userId: string,
  photos: ReadyPhoto[],
  save: (saved: SavedPhoto[]) => Promise<T>,
): Promise<T> {
  const saved = photos.map(({ width, height }) => ({
    path: `${userId}/${crypto.randomUUID()}.jpg`,
    width,
    height,
  }));
  const bucket = supabase.storage.from("post-media");
  try {
    const results = await Promise.all(
      saved.map(({ path }, i) => bucket.upload(path, photos[i].blob, { contentType: "image/jpeg" })),
    );
    const failed = results.find((result) => result.error);
    if (failed) throw failed.error;
    return await save(saved);
  } catch (caught) {
    if (saved.length) await bucket.remove(saved.map((photo) => photo.path));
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
    });
    if (error) throw error;
    return data as string;
  });
}

export function errorText(caught: unknown, fallback: string) {
  const message = (caught as { message?: unknown } | null)?.message;
  return typeof message === "string" && message ? message : fallback;
}
