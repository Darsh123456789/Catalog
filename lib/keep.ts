import { uploadCopies } from "@/lib/photos";
import { createClient } from "@/utils/supabase/client";

const PAGE = 1000;

/** Starts the worker that keeps photos on this phone, so they're only downloaded once. */
export async function keepPhotos() {
  if (!("serviceWorker" in navigator)) return;
  await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {});
}

/** Throws the kept photos away. Runs when signing out, so nothing of yours stays behind. */
export async function dropPhotos() {
  if (!("caches" in window)) return;
  for (const name of await caches.keys()) await caches.delete(name);
}

/**
 * Photos from before smaller copies existed get theirs here, on their owner's own phone,
 * a few at a time. Once there are none left, this never looks again.
 */
export async function tidyMyPhotos() {
  const supabase = createClient();
  const { data: session } = await supabase.auth.getSession();
  const me = session.session?.user.id;
  if (!me) return;
  // Each person who uses this browser has their own photos to finish.
  const done = `catalog-copies-${me}`;
  try {
    if (localStorage.getItem(done)) return;
  } catch {
    return;
  }
  const bucket = supabase.storage.from("post-media");
  const names = new Set<string>();
  for (;;) {
    const { data: files, error } = await bucket.list(me, { limit: PAGE, offset: names.size });
    if (error) return;
    for (const file of files) names.add(file.name);
    if (files.length < PAGE) break;
  }
  const missing = [...names].filter((name) => /^[0-9a-f-]{36}\.jpg$/.test(name) && !names.has(name.replace(".jpg", "_s.jpg")));
  for (const name of missing.slice(0, 8)) {
    const { data: photo } = await bucket.download(`${me}/${name}`);
    if (photo) await uploadCopies(supabase, `${me}/${name}`, photo);
  }
  if (missing.length <= 8) {
    try {
      localStorage.setItem(done, "1");
    } catch {}
  }
}
