"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireMember } from "@/lib/member";
import { removeFiles } from "@/lib/photos";
import type { FormState } from "@/types/database";

const refreshAll = () => revalidatePath("/", "layout");
const FAILED = "That didn't work. Try again.";
// Postgres uses P0001 for messages these features raise on purpose, written to be read.
const explain = (error: { code?: string; message: string } | null) =>
  !error ? {} : { error: error.code === "P0001" ? error.message : FAILED };

export async function openPage(id: string): Promise<FormState> {
  const { supabase } = await requireMember();
  const { error } = await supabase.rpc("open_page", { p_page: id });
  refreshAll();
  return explain(error);
}

export async function sharePage(id: string, shared: boolean): Promise<FormState> {
  const { supabase } = await requireMember();
  const { error } = await supabase.rpc("share_page", { p_page: id, p_shared: shared });
  refreshAll();
  return explain(error);
}

export async function removePage(id: string): Promise<FormState> {
  const { supabase, userId } = await requireMember();
  const { data: path, error } = await supabase.rpc("remove_page", { p_page: id });
  // Storage only lets people delete their own uploads. Anyone else's is unreachable by now.
  if (typeof path === "string" && path.startsWith(userId)) {
    await removeFiles(supabase, [path]);
  }
  refreshAll();
  return explain(error);
}

export async function startFriendship(_: FormState, form: FormData): Promise<FormState> {
  const { supabase } = await requireMember();
  const { data, error } = await supabase.rpc("start_friendship", {
    p_title: String(form.get("title") ?? ""),
    p_people: form.getAll("friend").map(String),
  });
  if (error) return explain(error);
  refreshAll();
  redirect(`/catalog/${data}`);
}
