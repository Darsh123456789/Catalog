import type { ShelfItem } from "@/app/components/Shelf";
import { CATALOG_COLUMNS, isSealed } from "@/lib/catalog";
import type { Supabase } from "@/lib/member";
import { displayName } from "@/lib/people";
import { PROFILE_COLUMNS, signPhotos } from "@/lib/posts";
import type { Catalog, Profile } from "@/types/database";

/** Catalogs and friendship pages (not passes) you own, ones you've joined, and ones you've been invited to. */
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
      .neq("kind", "pass")
      .order("created_at", { ascending: false }),
    supabase
      .from("catalogs")
      .select(CATALOG_COLUMNS)
      .in("id", memberships.map((row) => row.catalog_id))
      .neq("kind", "pass")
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

const listNames = (names: string[]) =>
  names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

/** Adds what each catalog's cover shows: its newest photo, how many cards, and who with. */
export async function getShelf(
  supabase: Supabase,
  userId: string,
  catalogs: Catalog[],
): Promise<ShelfItem[]> {
  if (catalogs.length === 0) return [];
  const ids = catalogs.map((catalog) => catalog.id);
  const [posts, members] = await Promise.all([
    supabase
      .from("posts")
      .select("id, catalog_id, image_url")
      .in("catalog_id", ids)
      .order("created_at", { ascending: false })
      .limit(1000),
    supabase.from("catalog_members").select("catalog_id, user_id").in("catalog_id", ids).eq("status", "joined"),
  ]);
  if (posts.error || members.error) throw new Error((posts.error ?? members.error)!.message);

  const inside = (id: string) => posts.data.filter((post) => post.catalog_id === id);
  const recent = ids.flatMap((id) => inside(id).slice(0, 5).map((post) => post.id));
  const [{ data: media }, { data: people }] = await Promise.all([
    supabase.from("post_media").select("post_id, path").in("post_id", recent).eq("position", 0),
    supabase
      .from("profiles")
      .select(PROFILE_COLUMNS)
      .in("id", [...new Set([...members.data.map((m) => m.user_id), ...catalogs.map((c) => c.user_id)])]),
  ]);
  const paths = new Map((media ?? []).map((item) => [item.post_id as string, item.path as string]));
  const urls = await signPhotos(supabase, [...paths.values()], { size: "s", viewer: userId });
  const names = new Map(((people ?? []) as Profile[]).map((p) => [p.id, displayName(p).split(" ")[0]]));

  return catalogs.map((catalog) => {
    const cards = inside(catalog.id);
    const covered = cards.slice(0, 5).find((post) => paths.has(post.id));
    const joined = members.data.filter((m) => m.catalog_id === catalog.id).map((m) => m.user_id);
    // On a friend's profile it's plain whose catalog it is, so only name the owner in shared ones.
    const others = (joined.includes(userId) ? [catalog.user_id, ...joined] : joined)
      .filter((person) => person !== userId)
      .flatMap((person) => names.get(person) ?? []);
    const count = `${cards.length} ${cards.length === 1 ? "card" : "cards"}`;
    return {
      id: catalog.id,
      title: catalog.title,
      color: catalog.color,
      cover: covered
        ? (urls.get(paths.get(covered.id)!) ?? null)
        : (cards.find((post) => post.image_url?.startsWith("http"))?.image_url ?? null),
      sealedUntil: isSealed(catalog) ? catalog.opens_at : null,
      meta: others.length
        ? `${count} with ${others.length > 3 ? `${others.length} people` : listNames(others)}`
        : catalog.user_id === userId
          ? `${count}, just yours`
          : count,
    };
  });
}
