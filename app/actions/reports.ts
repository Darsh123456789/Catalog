"use server";

import { revalidatePath } from "next/cache";
import { requireMember } from "@/lib/member";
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

export async function closeReport(id: string, takeDown: boolean): Promise<FormState> {
  const { supabase } = await requireMember();
  const { error } = await supabase.rpc("close_report", { p_report: id, p_take_down: takeDown });
  revalidatePath("/", "layout");
  return error ? { error: "That didn't save. Try again." } : {};
}
