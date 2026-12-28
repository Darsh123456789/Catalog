"use server";

import { revalidatePath } from "next/cache";
import { requireMember } from "@/lib/member";
import type { FormState } from "@/types/database";

const refreshAll = () => revalidatePath("/", "layout");
const FAILED = "That didn't work. Try again.";

/** They see your cards from now on. You see theirs once they add you back. */
export async function addPerson(personId: string): Promise<FormState> {
  const { supabase, userId } = await requireMember();
  const { error } = await supabase
    .from("connections")
    .insert({ requester_id: userId, addressee_id: personId });
  // 23505: they added you first, so this makes it both ways.
  if (error?.code === "23505") return addBack(personId);
  refreshAll();
  return error ? { error: "You can't add this person." } : {};
}

export async function addBack(personId: string): Promise<FormState> {
  const { supabase, userId } = await requireMember();
  const { error } = await supabase
    .from("connections")
    .update({ status: "accepted" })
    .eq("requester_id", personId)
    .eq("addressee_id", userId)
    .eq("status", "pending");
  refreshAll();
  return error ? { error: FAILED } : {};
}

/** Says yes to someone who asked, without adding them back. */
export async function letIn(personId: string): Promise<FormState> {
  const { supabase } = await requireMember();
  const { error } = await supabase.rpc("let_in", { p_person: personId });
  refreshAll();
  return error ? { error: FAILED } : {};
}

/** Declines, takes back or unfriends, depending on where things stand. */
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
