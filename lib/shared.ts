import { ask, shell } from "@/lib/app";

type Item = { id: string; kind: "photo" | "video" | "text"; name: string; type: string; size: number; text?: string };
const PIECE = 2 * 1024 * 1024;

async function fileOf(item: Item) {
  const pieces: BlobPart[] = [];
  for (let offset = 0; offset < item.size; ) {
    const found = (await ask("CatalogsShare", "read", { id: item.id, offset, length: PIECE })) as { data: string } | undefined;
    if (!found) throw new Error("One of those couldn't be opened. Try sharing it again.");
    const piece = Uint8Array.from(atob(found.data), (letter) => letter.charCodeAt(0));
    if (!piece.length) break;
    pieces.push(piece);
    offset += piece.length;
  }
  return new File(pieces, item.name, { type: item.type });
}

/**
 * What someone shared into Catalogs from another app. The page can't open files on the phone,
 * so the app hands them over in pieces. Once they're here, the phone forgets them.
 */
export async function takeShared() {
  if (!shell()) return null;
  const items = ((await ask("CatalogsShare", "waiting")) as { items: Item[] } | undefined)?.items ?? [];
  if (!items.length) return null;
  try {
    const files: File[] = [];
    // One at a time, so ten videos don't fill the phone's memory at once.
    for (const item of items) if (item.kind !== "text") files.push(await fileOf(item));
    return { files, text: items.flatMap((item) => item.text ?? []).join("\n") };
  } finally {
    await ask("CatalogsShare", "done");
  }
}
