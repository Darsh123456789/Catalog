"use server";

import { revalidatePath } from "next/cache";
import { requireMember } from "@/lib/member";
import type { Reason } from "@/lib/reports";
import type { FormState } from "@/types/database";

export type ReportKind = "card" | "note" | "slip" | "person" | "sticky";

export async function report(
  kind: ReportKind,
  id: string,
  reason: string,
  details: string,
): Promise<FormState> {
  const { supabase, userId } = await requireMember();
  const { error } = await supabase.rpc("report", {
    p_kind: kind,
    p_id: id,
    p_reason: reason,
    p_details: details.slice(0, 500),
  });
  if (error) return { error: "The report didn't send. Try again." };
  // You shouldn't have to keep looking at something you reported.
  if (kind === "card") await supabase.from("hidden_posts").insert({ post_id: id, user_id: userId });
  // The page refreshes when the sheet closes: doing it here would take the card away,
  // and the thank-you with it.
  return { saved: true };
}

/** "Block them too", right after reporting. The page only knows what was reported, not by whom. */
export async function blockReported(kind: ReportKind, id: string): Promise<FormState> {
  const { supabase } = await requireMember();
  const { error } = await supabase.rpc("block_reported", { p_kind: kind, p_id: id });
  return error ? { error: "That didn't work. Try again." } : { saved: true };
}

/** One chance to write back about something of yours that was taken down. */
export async function answerTakedown(_: FormState, form: FormData): Promise<FormState> {
  const words = String(form.get("words") ?? "").trim();
  if (!words) return { error: "Write something first." };
  if (words.length > 1000) return { error: "Keep it under 1,000 characters." };
  const result = await ask("answer_takedown", { p_id: String(form.get("id")), p_words: words });
  return result.error ? result : { saved: true };
}

// For moderators ---------------------------------------------------------------------
// The database checks who's asking in every one of these.

async function ask(name: string, values: Record<string, unknown>): Promise<FormState> {
  const { supabase } = await requireMember();
  const { error } = await supabase.rpc(name, values);
  revalidatePath("/", "layout");
  // The database writes its own messages for people. Anything else stays vague.
  return error ? { error: error.code === "P0001" ? error.message : "That didn't save. Try again." } : {};
}

export async function closeReport(id: string, takeDown: boolean, rule?: Reason) {
  return ask("close_report", { p_report: id, p_take_down: takeDown, p_rule: rule ?? null });
}
export async function settleTakedown(id: string, back: boolean) {
  return ask("settle_takedown", { p_report: id, p_back: back });
}
export async function saveReportNote(id: string, note: string) {
  return ask("note_report", { p_report: id, p_note: note.slice(0, 2000) });
}
export async function keepAYear(id: string) {
  return ask("keep_a_year", { p_report: id });
}
export async function closeAccount(id: string) {
  return ask("close_account", { p_report: id });
}
export async function reopenAccount(personId: string) {
  return ask("reopen_account", { p_person: personId });
}

export type NearSlip = {
  id: string;
  who: string;
  /** Written by the person who was reported. */
  theirs: boolean;
  reported: boolean;
  body: string | null;
  has: "photo" | "video" | "voice" | "card" | "taken back" | null;
  created_at: string;
};
/** Three slips before and after a reported one. The database writes down that you looked. */
export async function slipsAround(id: string): Promise<{ slips?: NearSlip[]; error?: string }> {
  const { supabase } = await requireMember();
  const { data, error } = await supabase.rpc("slip_around", { p_report: id });
  return error ? { error: "Those didn't open. Try again." } : { slips: data as NearSlip[] };
}
