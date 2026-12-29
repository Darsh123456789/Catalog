"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { BACKDROPS, type Table } from "@/lib/booth";
import { isColor } from "@/lib/look";
import { requireMember } from "@/lib/member";
import type { FormState } from "@/types/database";

/** The database writes its own messages for people. Anything else stays vague. */
const say = (error: { code?: string; message: string } | null, fallback: string): FormState =>
  error ? { error: error.code === "P0001" ? error.message : fallback } : {};

/** Goes to the booth you share with a friend, setting one up the first time. */
export async function sitWith(personId: string, cardId?: string): Promise<FormState> {
  const { supabase } = await requireMember();
  const { data, error } = await supabase.rpc("open_booth", { p_person: personId });
  if (error) return say(error, "That booth didn't open. Try again.");
  redirect(`/booth/${data}${cardId ? `?card=${encodeURIComponent(cardId)}` : ""}`);
}

export async function startBooth(_: FormState, form: FormData): Promise<FormState> {
  const people = form.getAll("friend").map(String);
  const card = String(form.get("card") ?? "") || undefined;
  if (!people.length) return { error: "Pick someone first." };
  if (people.length === 1) return sitWith(people[0], card);
  const { supabase } = await requireMember();
  const { data, error } = await supabase.rpc("start_booth", {
    p_title: String(form.get("title") ?? "").slice(0, 60),
    p_people: people,
  });
  if (error) return say(error, "That booth didn't open. Try again.");
  redirect(`/booth/${data}${card ? `?card=${encodeURIComponent(card)}` : ""}`);
}

export async function addToBooth(boothId: string, people: string[]): Promise<FormState> {
  const { supabase } = await requireMember();
  const { error } = await supabase.rpc("add_to_booth", { p_booth: boothId, p_people: people });
  revalidatePath("/booth", "layout");
  return say(error, "They weren't added. Try again.");
}

export async function nameBooth(boothId: string, title: string): Promise<FormState> {
  const { supabase } = await requireMember();
  const { error } = await supabase.rpc("name_booth", { p_booth: boothId, p_title: title.slice(0, 60) });
  revalidatePath("/booth", "layout");
  return say(error, "The name didn't change. Try again.");
}

export async function muteBooth(boothId: string, muted: boolean): Promise<FormState> {
  const { supabase, userId } = await requireMember();
  const { error } = await supabase
    .from("booth_members")
    .update({ muted })
    .eq("booth_id", boothId)
    .eq("user_id", userId);
  revalidatePath("/booth", "layout");
  return say(error, "That didn't save. Try again.");
}

export async function setTable(boothId: string, table: Table): Promise<FormState> {
  const { supabase, userId } = await requireMember();
  const { error } = await supabase
    .from("booth_members")
    .update({
      color: isColor(table.color) ? table.color : null,
      backdrop: table.backdrop && table.backdrop in BACKDROPS ? table.backdrop : null,
    })
    .eq("booth_id", boothId)
    .eq("user_id", userId);
  revalidatePath("/booth", "layout");
  return say(error, "That didn't save. Try again.");
}

export async function leaveBooth(boothId: string): Promise<FormState> {
  const { supabase } = await requireMember();
  const { error } = await supabase.rpc("leave_booth", { p_booth: boothId });
  if (error) return say(error, "You're still in. Try again.");
  revalidatePath("/booth", "layout");
  redirect("/booth");
}
