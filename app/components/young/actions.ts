"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireMember } from "@/lib/member";
import type { FormState } from "@/types/database";

const FAILED = "That didn't save. Try again.";
export type YoungCardName = "ask_first" | "safety" | "eighteen";

/** Puts one of the cards about being under 18, or turning 18, away. */
export async function closeYoungCard(card: YoungCardName): Promise<FormState> {
  const { supabase } = await requireMember();
  const { error } = await supabase.rpc("close_young_card", { p_card: card });
  revalidatePath("/", "layout");
  return error ? { error: FAILED } : {};
}

const CHOICES = ["open_to_adults", "discoverable"] as const;
export type AdultChoice = (typeof CHOICES)[number];

/** What opens up at 18, and only for someone who asks for it. */
export async function chooseAsAdult(choice: AdultChoice, on: boolean): Promise<FormState> {
  const { supabase, userId } = await requireMember();
  if (!CHOICES.includes(choice)) return { error: FAILED };
  const { error } = await supabase
    .from("account_settings")
    .update({ [choice]: on === true })
    .eq("user_id", userId);
  revalidatePath("/", "layout");
  return error ? { error: FAILED } : {};
}

/** Yes sits you down. No tells nobody, and takes you back to your booths. */
export async function answerBooth(boothId: string, yes: boolean): Promise<FormState> {
  const { supabase } = await requireMember();
  const { error } = await supabase.rpc("answer_booth", { p_booth: boothId, p_yes: yes === true });
  if (error) return { error: error.code === "P0001" ? error.message : "That didn't work. Try again." };
  revalidatePath("/booth", "layout");
  redirect(yes ? `/booth/${boothId}` : "/booth");
}
