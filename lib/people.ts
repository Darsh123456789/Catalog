import type { Supabase } from "@/lib/member";
import type { Friendship, Profile } from "@/types/database";

export type Connection = { requester_id: string; addressee_id: string; status: string; agreed: boolean };

/** What one connection means from where you sit. */
export function standing(row: Connection, userId: string): Friendship {
  if (row.status === "accepted") return "friends";
  if (row.requester_id === userId) return row.agreed ? "added" : "asked";
  return row.agreed ? "received" : "requested";
}

/** How you stand with everyone you have a connection with, keyed by their id. */
export async function getFriendships(supabase: Supabase, userId: string) {
  const { data, error } = await supabase
    .from("connections")
    .select("requester_id, addressee_id, status, agreed")
    .order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  return new Map<string, Friendship>(
    data.map((row) => [row.requester_id === userId ? row.addressee_id : row.requester_id, standing(row, userId)]),
  );
}

export const displayName = (p: { full_name: string | null; username: string }) =>
  p.full_name || p.username;

export async function getFriends(supabase: Supabase, userId: string) {
  const friendships = await getFriendships(supabase, userId);
  const ids = [...friendships].filter(([, kind]) => kind === "friends").map(([id]) => id);
  const { data, error } = await supabase
    .from("profiles")
    .select("id, username, full_name, avatar_url, bio")
    .in("id", ids)
    .order("full_name");
  if (error) throw new Error(error.message);
  return data as Profile[];
}
