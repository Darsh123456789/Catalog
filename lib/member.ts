import { cache } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";

export type Settings = {
  birth_date: string;
  discoverable: boolean;
  ask_first: boolean;
  notify_posts: boolean;
  notify_likes: boolean;
  notify_comments: boolean;
  push_booth: boolean;
  push_calls: boolean;
  push_news: boolean;
  streak_target: number;
  time_zone: string;
};

// Cached per request, because the page and several of its parts all ask.
const load = cache(async () => {
  await connection();
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) return null;
  const { data: settings, error } = await supabase
    .from("account_settings")
    .select(
      "birth_date, discoverable, ask_first, notify_posts, notify_likes, notify_comments, push_booth, push_calls, push_news, streak_target, time_zone",
    )
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return { supabase, userId, settings: settings as Settings | null };
});

/** The signed-in member, or a redirect to whatever step they still need. */
export async function requireMember({ allowNew = false } = {}) {
  const member = await load();
  if (!member) redirect("/login");
  if (!member.settings && !allowNew) redirect("/welcome");
  return member;
}

/** The same, without redirecting. For parts of the frame around a page. */
export const getMember = load;

export type Supabase = Awaited<ReturnType<typeof createClient>>;

export function isAdult(birthDate: string) {
  const cutoff = new Date();
  cutoff.setUTCFullYear(cutoff.getUTCFullYear() - 18);
  return new Date(birthDate) <= cutoff;
}
