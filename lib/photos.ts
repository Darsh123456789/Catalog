import type { SupabaseClient } from "@supabase/supabase-js";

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
  createdAt?: string;
};

/** Uploads the photos, then saves the post. Cleans up the uploads if saving fails. */
export async function publishPost(supabase: SupabaseClient, post: NewPost) {
  const uploads = post.photos.map((photo) => ({
    ...photo,
    path: `${post.userId}/${crypto.randomUUID()}.jpg`,
  }));
  const bucket = supabase.storage.from("post-media");
  try {
    const results = await Promise.all(
      uploads.map(({ path, blob }) => bucket.upload(path, blob, { contentType: "image/jpeg" })),
    );
    const failed = results.find((result) => result.error);
    if (failed) throw failed.error;
    const { data, error } = await supabase.rpc("create_post", {
      p_caption: post.caption,
      p_catalog_id: post.catalogId,
      p_media: uploads.map(({ path, width, height }) => ({ path, width, height })),
      p_options: post.options ?? [],
      p_created_at: post.createdAt ?? null,
    });
    if (error) throw error;
    return data as string;
  } catch (caught) {
    if (uploads.length) await bucket.remove(uploads.map((upload) => upload.path));
    throw caught;
  }
}

export function errorText(caught: unknown, fallback: string) {
  const message = (caught as { message?: unknown } | null)?.message;
  return typeof message === "string" && message ? message : fallback;
}
