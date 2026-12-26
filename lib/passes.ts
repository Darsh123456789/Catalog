import type { Supabase } from "@/lib/member";
import type { Pass } from "@/types/database";

export const isLate = (pass: Pass) => Date.parse(pass.due_at) <= Date.now();

/** What a pass needs from you: a photo, a new person to pass to, or nothing. */
export function yourMove(pass: Pass, userId: string): "photo" | "repass" | null {
  if (pass.finished) return null;
  if (pass.holder_id === userId && !isLate(pass)) return "photo";
  if (pass.last_id === userId && (!pass.holder_id || isLate(pass))) return "repass";
  return null;
}

export async function getMyPasses(supabase: Supabase) {
  const { data, error } = await supabase
    .from("passes")
    .select("catalog_id, holder_id, last_id, due_at, finished")
    .order("due_at", { ascending: false })
    .limit(30);
  if (error) throw new Error(error.message);
  const passes = data as Pass[];
  const { data: catalogs } = await supabase
    .from("catalogs")
    .select("id, title")
    .in("id", passes.map((pass) => pass.catalog_id));
  const titles = new Map((catalogs ?? []).map((c) => [c.id as string, c.title as string]));
  return passes.map((pass) => ({ ...pass, title: titles.get(pass.catalog_id) ?? "Pass the Camera" }));
}
