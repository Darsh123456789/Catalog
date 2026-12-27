"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireMember } from "@/lib/member";
import type { FormState } from "@/types/database";

const refreshAll = () => revalidatePath("/", "layout");

export async function setLike(postId: string, liked: boolean): Promise<FormState> {
  const { supabase, userId } = await requireMember();
  const { error } = liked
    ? await supabase.from("likes").insert({ post_id: postId, user_id: userId })
    : await supabase.from("likes").delete().eq("post_id", postId).eq("user_id", userId);
  // 23505: already liked, for example from another tab.
  if (error && error.code !== "23505") return { error: "That didn't save. Try again." };
  refreshAll();
  return {};
}

export async function vote(postId: string, optionId: string): Promise<FormState> {
  const { supabase, userId } = await requireMember();
  await supabase.from("poll_votes").delete().eq("post_id", postId).eq("user_id", userId);
  const { error } = await supabase
    .from("poll_votes")
    .insert({ post_id: postId, option_id: optionId, user_id: userId });
  if (error) return { error: "Your vote didn't save. Try again." };
  refreshAll();
  return {};
}

export async function settle(postId: string, optionId: string): Promise<FormState> {
  const { supabase } = await requireMember();
  const { error } = await supabase.rpc("resolve_prediction", { p_post: postId, p_option: optionId });
  refreshAll();
  return error ? { error: "It wasn't settled. Try again." } : {};
}

export async function addComment(_: FormState, form: FormData): Promise<FormState> {
  const { supabase, userId } = await requireMember();
  const body = String(form.get("body") ?? "").trim();
  if (!body) return { error: "Write a note first." };
  if (body.length > 1000) return { error: "Notes can be up to 1,000 characters." };
  const { error } = await supabase
    .from("comments")
    .insert({ post_id: String(form.get("postId")), user_id: userId, body });
  if (error) return { error: "Your note didn't save. Try again." };
  refreshAll();
  return { saved: true };
}

export async function deleteComment(id: string): Promise<void> {
  const { supabase } = await requireMember();
  await supabase.from("comments").delete().eq("id", id);
  refreshAll();
}

export async function editPost(_: FormState, form: FormData): Promise<FormState> {
  const { supabase, userId } = await requireMember();
  const id = String(form.get("postId"));
  const caption = String(form.get("caption") ?? "").trim();
  if (caption.length > 2200) return { error: "Keep it under 2,200 characters." };

  const audience = String(form.get("audience") ?? "");
  const people = form.getAll("person").map(String);
  if (audience && audience !== "everyone" && !people.length) {
    return { error: "Pick at least one person." };
  }

  const { count } = await supabase
    .from("post_media")
    .select("post_id", { count: "exact", head: true })
    .eq("post_id", id);
  const { data: post } = await supabase
    .from("posts")
    .select("image_url")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();
  if (!post) return { error: "That card is gone." };
  if (!caption && !count && !post.image_url) return { error: "Write something first." };

  const { error } = await supabase
    .from("posts")
    .update({ caption: caption || null, catalog_id: String(form.get("catalogId") ?? "") || null })
    .eq("id", id)
    .eq("user_id", userId);
  if (error) return { error: "Your changes didn't save. Try again." };
  if (audience) {
    const { error: failed } = await supabase.rpc("set_audience", {
      p_post: id,
      p_audience: audience,
      p_people: people,
    });
    if (failed) return { error: "Who can see it didn't change. Try again." };
  }
  refreshAll();
  redirect(`/post/${id}`);
}

export async function deletePost(id: string): Promise<FormState> {
  const { supabase, userId } = await requireMember();
  const { data: post } = await supabase
    .from("posts")
    .select("image_url")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();
  if (!post) return { error: "That card is already gone." };
  const { data: media } = await supabase.from("post_media").select("path").eq("post_id", id);

  const { error } = await supabase.from("posts").delete().eq("id", id).eq("user_id", userId);
  if (error) return { error: "The card wasn't deleted. Try again." };

  if (media?.length) {
    await supabase.storage.from("post-media").remove(media.map((item) => item.path));
  }
  const oldPath = post.image_url?.split("/post-images/")[1];
  if (oldPath) await supabase.storage.from("post-images").remove([decodeURIComponent(oldPath)]);
  refreshAll();
  redirect("/me");
}

export async function reportPost(postId: string): Promise<FormState> {
  const { supabase, userId } = await requireMember();
  const { error } = await supabase
    .from("reports")
    .insert({ post_id: postId, reporter_id: userId });
  if (error && error.code !== "23505") return { error: "The report didn't send. Try again." };
  refreshAll();
  return { saved: true };
}
