import { cache } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import type { Streak } from "@/types/database";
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

// All cached per request, because the page and several of its parts ask for the same things.
const session = cache(async () => {
  await connection();
  const supabase = await createClient();
  // Checked against Supabase's public key right here, so this isn't a trip anywhere.
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  return userId ? { supabase, userId } : null;
});

const load = cache(async () => {
  const who = await session();
  if (!who) return null;
  const { data: settings, error } = await who.supabase
    .from("account_settings")
    .select(
      "birth_date, discoverable, ask_first, notify_posts, notify_likes, notify_comments, push_booth, push_calls, push_news, streak_target, time_zone",
    )
    .eq("user_id", who.userId)
    .maybeSingle();
  // This account was closed while they were here.
  if (error?.code === "PT403") redirect("/login?link=closed");
  if (error) throw new Error(error.message);
  return { ...who, settings: settings as Settings | null };
});

/**
 * Who is signed in, without waiting for their settings, so a page can fetch its own things
 * at the same time. Await `ready` before showing anything: it sends people who haven't
 * finished signing up to the step they still need.
 */
export async function startMember() {
  const who = await session();
  if (!who) redirect("/login");
  const ready = requireMember();
  // Whoever awaits it hears about a failure or a redirect. Nobody else should.
  ready.catch(() => {});
  return { ...who, ready };
}

export type Frame = { booths: number; requests: number; unread: number; streak: Streak | null };

/** The dots, the Booth count and the streak that sit around every page. */
export const getFrame = cache(async () => {
  const member = await load();
  if (!member?.settings) return null;
  const { data } = await member.supabase.rpc("my_frame");
  return data ? { ...(data as Frame), userId: member.userId } : null;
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

/** 18 on their own calendar, the same way the database counts it (private.is_18). */
export function isAdult(birthDate: string, timeZone: string) {
  const day = (zone: string) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format();
  let today: string;
  try {
    today = day(timeZone);
  } catch {
    today = day("UTC");
  }
  return `${Number(birthDate.slice(0, 4)) + 18}${birthDate.slice(4)}` <= today;
}
