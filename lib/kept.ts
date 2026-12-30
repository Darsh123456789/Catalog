import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Copies of what was reported live in their own bucket, `kept`, that only a moderator can
// open. See part 3 of 013_reports.sql for how long they stay.

type Errand = { what: "copy" | "erase"; bucket: string; path: string; to: string | null };

/**
 * Copies and erases the files the database asked for. The pass works once, and only opens
 * the files on its own list. The database checks storage afterwards, so nothing here has to
 * say how it went, and whatever didn't work is asked for again.
 */
export async function runErrands(pass: string) {
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false },
    global: { headers: { "x-catalogs-pass": pass } },
  });
  const { data, error } = await supabase.rpc("take_errands", { p_pass: pass });
  if (error || !data) return false;
  await Promise.all(
    (data as Errand[]).map(async ({ what, bucket, path, to }) => {
      const files = supabase.storage.from(bucket);
      if (what === "erase") await files.remove([path]);
      else if (to) await files.copy(path, to, { destinationBucket: "kept" });
    }),
  );
  await supabase.rpc("finish_errands", { p_pass: pass });
  return true;
}

export type KeptFile = {
  kind: "photo" | "still" | "video" | "voice";
  position: number;
  bucket: string;
  path: string;
  /** There was no such file when it was reported. */
  missing: boolean;
  /** The copy is made. Until then this is the original. */
  copied: boolean;
};

/** Links to look at files with, for ten minutes. Only a moderator gets any. */
export async function openFiles(supabase: SupabaseClient, files: KeptFile[]) {
  const urls = new Map<string, string>();
  const here = files.filter((file) => !file.missing);
  await Promise.all(
    [...new Set(here.map((file) => file.bucket))].map(async (bucket) => {
      const paths = here.filter((file) => file.bucket === bucket).map((file) => file.path);
      const { data } = await supabase.storage.from(bucket).createSignedUrls(paths, 600);
      for (const { path, signedUrl } of data ?? []) if (path && signedUrl) urls.set(path, signedUrl);
    }),
  );
  return urls;
}
