import { CATALOG_COLUMNS } from "@/lib/catalog";
import type { Supabase } from "@/lib/member";
import type { Catalog } from "@/types/database";

/** Ordinary catalogs (not passes) you own, ones you've joined, and ones you've been invited to. */
export async function getMyCatalogs(supabase: Supabase, userId: string) {
  const { data: memberships, error } = await supabase
    .from("catalog_members")
    .select("catalog_id, status")
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
  const [own, shared] = await Promise.all([
    supabase
      .from("catalogs")
      .select(CATALOG_COLUMNS)
      .eq("user_id", userId)
      .eq("kind", "catalog")
      .order("created_at", { ascending: false }),
    supabase
      .from("catalogs")
      .select(CATALOG_COLUMNS)
      .in("id", memberships.map((row) => row.catalog_id))
      .eq("kind", "catalog")
      .order("created_at", { ascending: false }),
  ]);
  if (own.error || shared.error) throw new Error((own.error ?? shared.error)!.message);
  const joinedIds = new Set(
    memberships.filter((row) => row.status === "joined").map((row) => row.catalog_id),
  );
  const others = shared.data as Catalog[];
  return {
    mine: own.data as Catalog[],
    joined: others.filter((catalog) => joinedIds.has(catalog.id)),
    invited: others.filter((catalog) => !joinedIds.has(catalog.id)),
  };
}
