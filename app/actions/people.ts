"use server";

import { revalidatePath } from "next/cache";
import { requireMember } from "@/lib/member";
import type { FormState } from "@/types/database";

const refreshAll = () => revalidatePath("/", "layout");
const FAILED = "That didn't work. Try again.";

export async function sendRequest(personId: string): Promise<FormState> {
  const { supabase, userId } = await requireMember();
  const { error } = await supabase
    .from("connections")
    .insert({ requester_id: userId, addressee_id: personId });
  refreshAll();
  // 23505: one of you already asked. The refreshed page shows where it stands.
  if (error && error.code !== "23505") return { error: "You can't send this person a request." };
  return {};
}

export async function acceptRequest(personId: string): Promise<FormState> {
  const { supabase, userId } = await requireMember();
  const { error } = await supabase
    .from("connections")
    .update({ status: "accepted" })
    .eq("requester_id", personId)
    .eq("addressee_id", userId);
  refreshAll();
  return error ? { error: FAILED } : {};
}

/** Declines, cancels or unfriends, depending on where things stand. */
export async function endConnection(personId: string): Promise<FormState> {
  const { supabase, userId } = await requireMember();
  const [sent, received] = await Promise.all([
    supabase.from("connections").delete().eq("requester_id", userId).eq("addressee_id", personId),
    supabase.from("connections").delete().eq("requester_id", personId).eq("addressee_id", userId),
  ]);
  refreshAll();
  return sent.error || received.error ? { error: FAILED } : {};
}

export async function setBlocked(personId: string, blocked: boolean): Promise<FormState> {
  const { supabase, userId } = await requireMember();
  const { error } = blocked
    ? await supabase.from("blocks").insert({ blocker_id: userId, blocked_id: personId })
    : await supabase.from("blocks").delete().eq("blocker_id", userId).eq("blocked_id", personId);
  refreshAll();
  return error && error.code !== "23505" ? { error: FAILED } : {};
}

/** Keeps someone's cards out of your Drawer without unfriending them. They aren't told. */
export async function setQuiet(personId: string, quiet: boolean): Promise<FormState> {
  const { supabase, userId } = await requireMember();
  const { error } = quiet
    ? await supabase.from("quieted").insert({ user_id: userId, person_id: personId })
    : await supabase.from("quieted").delete().eq("user_id", userId).eq("person_id", personId);
  refreshAll();
  return error && error.code !== "23505" ? { error: FAILED } : {};
}
