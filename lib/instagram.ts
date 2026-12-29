import type { Entry, FileEntry } from "@zip.js/zip.js";

export type ImportedPost = { caption: string; createdAt: string; photos: FileEntry[] };

type Media = { uri?: string; creation_timestamp?: number; title?: string };
type Post = { media?: Media[]; title?: string; creation_timestamp?: number };

/** Instagram writes each UTF-8 byte as its own character, which mangles emoji and accents. */
export function fixText(text: string) {
  if (!/^[\u0000-\u00ff]*$/.test(text)) return text;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(
      Uint8Array.from(text, (character) => character.charCodeAt(0)),
    );
  } catch {
    return text;
  }
}

/** Reads the ZIP files of an Instagram export without unpacking them. */
export async function readExport(files: File[]) {
  const { BlobReader, TextWriter, ZipReader } = await import("@zip.js/zip.js");
  const entries: Entry[] = [];
  for (const file of files) {
    try {
      entries.push(...(await new ZipReader(new BlobReader(file)).getEntries()));
    } catch {
      throw new Error(`"${file.name}" isn't a ZIP file. Choose the file Instagram gave you, unopened.`);
    }
  }
  const isFile = (entry: Entry): entry is FileEntry => !entry.directory;
  const lists = entries.filter(isFile).filter((e) => /(^|\/)posts_\d+\.json$/.test(e.filename));
  if (lists.length === 0) {
    throw new Error(
      entries.some((entry) => /posts_\d+\.html$/.test(entry.filename))
        ? "This export is in HTML. Request a new one and choose JSON as the format."
        : "There are no posts in this file. When you request the export, include Posts and choose JSON.",
    );
  }

  const photos = new Map<string, FileEntry>();
  for (const entry of entries.filter(isFile)) {
    const at = entry.filename.lastIndexOf("media/posts/");
    if (at >= 0) photos.set(entry.filename.slice(at), entry);
  }

  const posts: ImportedPost[] = [];
  for (const list of lists) {
    const parsed: unknown = JSON.parse(await list.getData(new TextWriter()));
    for (const post of (Array.isArray(parsed) ? parsed : [parsed]) as Post[]) {
      const media = post.media ?? [];
      const seconds = post.creation_timestamp ?? media[0]?.creation_timestamp;
      const found = media.flatMap((item) => {
        const at = item.uri?.lastIndexOf("media/posts/") ?? -1;
        const entry = at >= 0 ? photos.get(item.uri!.slice(at)) : undefined;
        return entry && /\.(jpe?g|png|webp|heic)$/i.test(entry.filename) ? [entry] : [];
      });
      if (!seconds || found.length === 0) continue;
      const caption = fixText(post.title || media[0]?.title || "").slice(0, 2200);
      // Instagram allows more photos per post than Catalogs, so long ones are split up.
      for (let i = 0; i < found.length; i += 10) {
        posts.push({
          caption: i === 0 ? caption : "",
          createdAt: new Date((seconds - i / 10) * 1000).toISOString(),
          photos: found.slice(i, i + 10),
        });
      }
    }
  }
  if (posts.length === 0) throw new Error("There are no photo posts in this file.");
  return posts.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
