"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isUuid } from "@/lib/ids";
import { isColor } from "@/lib/look";
import { requireMember } from "@/lib/member";
import { removeFiles } from "@/lib/photos";
import type { FormState } from "@/types/database";

const refreshAll = () => revalidatePath("/", "layout");
const CANT_INVITE =
  "You can only invite friends, and adults can't share a catalog with someone under 18 unless they're friends with each other.";

export async function createCatalog(_: FormState, form: FormData): Promise<FormState> {
  const { supabase, userId } = await requireMember();
  const title = String(form.get("title") ?? "").trim();
  const description = String(form.get("description") ?? "").trim();
  const opensAt = String(form.get("opensAt") ?? "");
  const friends = form.getAll("friend").map(String);
  if (!title || title.length > 80) return { error: "Give it a name, up to 80 characters." };
  if (description.length > 500) return { error: "Keep the description under 500 characters." };
  if (form.get("sealed")) {
    const time = Date.parse(opensAt);
    if (isNaN(time)) return { error: "Pick when it opens." };
    if (time <= Date.now()) return { error: "The opening time needs to be in the future." };
    if (time > Date.now() + 364 * 86_400_000) return { error: "Pick a time within the next year." };
  }

  const { data, error } = await supabase
    .from("catalogs")
    .insert({
      user_id: userId,
      title,
      description: description || null,
      color: isColor(form.get("color")) ? form.get("color") : null,
      is_private: form.get("visibility") === "private",
      opens_at: form.get("sealed") ? opensAt : null,
    })
    .select("id")
    .single();
  if (error) return { error: "Your catalog wasn't created. Try again." };

  // One at a time, so one person who can't be invited doesn't stop the rest.
  let refused = 0;
  for (const friend of friends) {
    const { error: failed } = await supabase
      .from("catalog_members")
      .insert({ catalog_id: data.id, user_id: friend });
    if (failed) refused++;
  }
  refreshAll();
  redirect(`/catalog/${data.id}${refused ? `?refused=${refused}` : ""}`);
}

export async function editCatalog(_: FormState, form: FormData): Promise<FormState> {
  const { supabase, userId } = await requireMember();
  const id = String(form.get("catalogId"));
  const title = String(form.get("title") ?? "").trim();
  const description = String(form.get("description") ?? "").trim();
  if (!title || title.length > 80) return { error: "Give it a name, up to 80 characters." };
  if (description.length > 500) return { error: "Keep the description under 500 characters." };
  const { error } = await supabase
    .from("catalogs")
    .update({ title, description: description || null, color: isColor(form.get("color")) ? form.get("color") : null })
    .eq("id", id)
    .eq("user_id", userId);
  if (error) return { error: "Your changes didn't save. Try again." };
  refreshAll();
  return { saved: true };
}

export type Fate = "everyone" | "me" | "delete";

/** Deletes a catalog once its owner has said what happens to each of their cards in it. */
export async function takeApart(id: string, fates: Record<string, Fate>): Promise<FormState> {
  const { supabase } = await requireMember();
  const cards = Object.entries(fates).filter(([card]) => isUuid(card));
  const pick = (fate: Fate) => cards.filter(([, chosen]) => chosen === fate).map(([card]) => card);
  const { data, error } = await supabase.rpc("delete_catalog", {
    p_catalog: id,
    p_public: pick("everyone"),
    p_private: pick("me"),
    p_delete: pick("delete"),
  });
  if (error) return { error: "The catalog wasn't deleted. Someone may have just added a card, so try again." };
  await removeFiles(supabase, data as string[]);
  refreshAll();
  redirect("/me");
}

export async function invite(catalogId: string, personId: string): Promise<FormState> {
  const { supabase } = await requireMember();
  const { error } = await supabase
    .from("catalog_members")
    .insert({ catalog_id: catalogId, user_id: personId });
  refreshAll();
  return error && error.code !== "23505" ? { error: CANT_INVITE } : {};
}

export async function joinCatalog(catalogId: string): Promise<FormState> {
  const { supabase, userId } = await requireMember();
  const { error } = await supabase
    .from("catalog_members")
    .update({ status: "joined" })
    .eq("catalog_id", catalogId)
    .eq("user_id", userId);
  refreshAll();
  return error ? { error: "That didn't work. Try again." } : {};
}

/** Leaves, declines an invitation, or removes someone from your own catalog. */
export async function removeMember(catalogId: string, personId: string): Promise<FormState> {
  const { supabase } = await requireMember();
  const { error } = await supabase
    .from("catalog_members")
    .delete()
    .eq("catalog_id", catalogId)
    .eq("user_id", personId);
  refreshAll();
  return error ? { error: "That didn't work. Try again." } : {};
}

export async function markNotificationsRead(): Promise<void> {
  const { supabase } = await requireMember();
  await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .is("read_at", null);
}
