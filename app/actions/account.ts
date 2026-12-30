"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isColor } from "@/lib/look";
import { requireMember } from "@/lib/member";
import type { FormState } from "@/types/database";

export async function finishSetup(_: FormState, form: FormData): Promise<FormState> {
  const { supabase, userId, settings } = await requireMember({ allowNew: true });
  if (settings) redirect("/");
  const name = String(form.get("name") ?? "").trim();
  const birthDate = String(form.get("birthDate") ?? "");
  if (!name || name.length > 60) return { error: "Enter your name, up to 60 characters." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) return { error: "Enter your birthday." };

  const { error } = await supabase
    .from("account_settings")
    .insert({ user_id: userId, birth_date: birthDate });
  if (error?.code === "42501") return { error: "You need to be 13 or older to use Catalogs." };
  if (error && error.code !== "23505") return { error: "That didn't save. Try again." };

  await supabase.from("profiles").update({ full_name: name }).eq("id", userId);
  revalidatePath("/", "layout");
  redirect("/import?new=1");
}

export async function saveProfile(_: FormState, form: FormData): Promise<FormState> {
  const { supabase, userId } = await requireMember();
  const name = String(form.get("name") ?? "").trim();
  const username = String(form.get("username") ?? "").trim().toLowerCase();
  const bio = String(form.get("bio") ?? "").trim();
  if (!name || name.length > 60) return { error: "Enter your name, up to 60 characters." };
  if (!/^[a-z0-9._]{3,30}$/.test(username)) {
    return { error: "Usernames are 3 to 30 letters, numbers, dots or underscores." };
  }
  const now = String(form.get("now") ?? "").trim();
  let link = String(form.get("link") ?? "").trim();
  if (now.length > 80) return { error: "Keep your status under 80 characters." };
  if (link) {
    if (!/^[a-z]+:/i.test(link)) link = `https://${link}`;
    link = link.replace(/^http:/i, "https:");
    if (!URL.canParse(link) || !/^https:\/\/[^\s<>"']+\.[^\s<>"']+$/.test(link) || link.length > 200) {
      return { error: "That link doesn't look right. Try something like example.com." };
    }
  }
  if (bio.length > 200) return { error: "Keep your bio under 200 characters." };

  const { error } = await supabase
    .from("profiles")
    .update({ full_name: name, username, bio: bio || null, now_line: now || null, link: link || null })
    .eq("id", userId);
  if (error?.code === "23505") return { error: "That username is taken." };
  if (error) return { error: "Your changes didn't save. Try again." };
  revalidatePath("/", "layout");
  return { saved: true };
}

export async function saveProfileLook(_: FormState, form: FormData): Promise<FormState> {
  const { supabase, userId } = await requireMember();
  const color = form.get("color");
  const shape = form.get("shape");
  const shown = form.getAll("shown");
  const { error } = await supabase
    .from("profiles")
    .update({
      color: isColor(color) ? color : null,
      photo_shape: shape === "square" || shape === "tab" ? shape : null,
      grid: form.get("grid") === "2" ? 2 : 3,
      hidden: ["cards", "friends", "streak", "score"].filter((fact) => !shown.includes(fact)),
    })
    .eq("id", userId);
  if (error) return { error: "Your changes didn't save. Try again." };
  revalidatePath("/", "layout");
  return { saved: true };
}

export async function setStreakTarget(target: number): Promise<FormState> {
  const { supabase, userId } = await requireMember();
  if (![1, 3, 5].includes(target)) return { error: "That didn't save. Try again." };
  const { error } = await supabase
    .from("account_settings")
    .update({ streak_target: target })
    .eq("user_id", userId);
  if (error) return { error: "That didn't save. Try again." };
  revalidatePath("/", "layout");
  return {};
}

/** Keeps "today" right for streaks. The browser reports its own time zone. */
export async function setTimeZone(timeZone: string): Promise<void> {
  const { supabase, userId } = await requireMember();
  try {
    new Intl.DateTimeFormat("en", { timeZone });
  } catch {
    return;
  }
  await supabase.from("account_settings").update({ time_zone: timeZone }).eq("user_id", userId);
  revalidatePath("/", "layout");
}

const SWITCHES = ["discoverable", "ask_first", "notify_posts", "notify_likes", "notify_comments", "push_booth", "push_calls", "push_news"] as const;
export type SwitchName = (typeof SWITCHES)[number];

export async function setSwitch(name: SwitchName, on: boolean): Promise<FormState> {
  const { supabase, userId } = await requireMember();
  if (!SWITCHES.includes(name)) return { error: "That didn't save. Try again." };
  const { error } = await supabase
    .from("account_settings")
    .update({ [name]: on })
    .eq("user_id", userId);
  if (error) return { error: "That didn't save. Try again." };
  revalidatePath("/", "layout");
  return {};
}

/** Puts a card you hid back where it was. Only you ever knew. */
export async function unhideCard(id: string): Promise<FormState> {
  const { supabase, userId } = await requireMember();
  const { error } = await supabase.from("hidden_posts").delete().eq("post_id", id).eq("user_id", userId);
  revalidatePath("/", "layout");
  return error ? { error: "That didn't save. Try again." } : {};
}
