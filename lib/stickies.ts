import type { Supabase } from "@/lib/member";
import { signPhotos, signVideos } from "@/lib/posts";
import type { Sticky } from "@/types/database";

export type StickyPile = { person: Pick<Sticky, "user_id" | "username" | "full_name" | "avatar_url">; notes: Sticky[] };

/** Everyone's stickies from the last day, one pile per person. Yours first, then the ones you haven't seen. */
export async function getStickies(supabase: Supabase, userId: string): Promise<StickyPile[]> {
  const { data, error } = await supabase.rpc("sticky_row");
  if (error) return []; // Extra: the cards below should still show.
  const rows = data as Sticky[];
  const stills = rows.flatMap((row) => row.poster ?? row.path ?? []);
  const [photos, tiles, videos] = await Promise.all([
    signPhotos(supabase, stills, { viewer: userId }).catch(() => new Map<string, string>()),
    signPhotos(supabase, stills, { size: "s", viewer: userId }).catch(() => new Map<string, string>()),
    signVideos(supabase, rows.flatMap((row) => (row.seconds && row.path ? [row.path] : [])), userId),
  ]);
  const piles = new Map<string, StickyPile>();
  for (const row of rows) {
    const note: Sticky = {
      ...row,
      url: photos.get(row.poster ?? row.path ?? ""),
      tile: tiles.get(row.poster ?? row.path ?? ""),
      videoUrl: row.seconds && row.path ? videos.get(row.path) : undefined,
    };
    const pile = piles.get(row.user_id);
    if (pile) pile.notes.push(note);
    else piles.set(row.user_id, { person: note, notes: [note] });
  }
  const rank = (pile: StickyPile) =>
    pile.person.user_id === userId ? 0 : pile.notes.some((note) => !note.seen) ? 1 : 2;
  const newest = (pile: StickyPile) => Date.parse(pile.notes[pile.notes.length - 1].created_at);
  return [...piles.values()].sort((a, b) => rank(a) - rank(b) || newest(b) - newest(a));
}

export const PAPERS = {
  tab: { name: "Your color", style: "bg-tab text-[#1b2420]" },
  ink: { name: "Ink", style: "bg-[#1b2420] text-white" },
  sky: { name: "Sky", style: "bg-[#bfdcf3] text-[#1b2420]" },
  rose: { name: "Rose", style: "bg-[#f6c9c4] text-[#1b2420]" },
  sand: { name: "Sand", style: "bg-[#eadcc0] text-[#1b2420]" },
} as const;
