"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireMember } from "@/lib/member";
import { removeFiles, type SavedPhoto } from "@/lib/photos";
import type { ReactionKind } from "@/lib/reactions";
import { isUuid } from "@/lib/ids";
import type { FormState } from "@/types/database";

const refreshAll = () => revalidatePath("/", "layout");

export async function react(postId: string, kind: ReactionKind | null): Promise<FormState> {
  const { supabase, userId } = await requireMember();
  const mine = { post_id: postId, user_id: userId };
  let error;
  if (kind === null) {
    ({ error } = await supabase.from("likes").delete().match(mine));
  } else {
    const changed = await supabase.from("likes").update({ kind }).match(mine).select("kind");
    error = changed.error;
    if (!error && !changed.data?.length) {
      ({ error } = await supabase.from("likes").insert({ ...mine, kind }));
    }
  }
  // 23505: already there, for example from another tab.
  if (error && error.code !== "23505") return { error: "That didn't save. Try again." };
  return {};
}

export async function vote(postId: string, optionId: string): Promise<FormState> {
  const { supabase, userId } = await requireMember();
  await supabase.from("poll_votes").delete().eq("post_id", postId).eq("user_id", userId);
  const { error } = await supabase
    .from("poll_votes")
    .insert({ post_id: postId, option_id: optionId, user_id: userId });
  if (error) return { error: "Your vote didn't save. Try again." };
  refreshAll(); // The count of hands is part of the page.
  return {};
}

export async function settle(postId: string, optionId: string): Promise<FormState> {
  const { supabase } = await requireMember();
  const { error } = await supabase.rpc("resolve_prediction", { p_post: postId, p_option: optionId });
  refreshAll();
  return error ? { error: "It wasn't settled. Try again." } : {};
}

export async function addNote(
  postId: string,
  text: string,
  photo: SavedPhoto | null,
  parentId: string | null = null,
): Promise<FormState> {
  const { supabase, userId } = await requireMember();
  const body = text.trim();
  if (!body && !photo) return { error: "Write a note or add a photo first." };
  if (body.length > 1000) return { error: "Notes can be up to 1,000 characters." };
  const { error } = await supabase.from("comments").insert({
    post_id: postId,
    user_id: userId,
    body,
    parent_id: parentId,
    ...(photo ? { photo_path: photo.path, photo_width: photo.width, photo_height: photo.height } : {}),
  });
  if (error) return { error: "Your note didn't save. Try again." };
  refreshAll();
  return { saved: true };
}

export async function deleteNote(id: string): Promise<void> {
  const { supabase, userId } = await requireMember();
  const { data } = await supabase.from("comments").select("photo_path").eq("id", id).maybeSingle();
  await supabase.from("comments").delete().eq("id", id);
  const path = data?.photo_path as string | null | undefined;
  if (path?.startsWith(`${userId}/`)) await removeFiles(supabase, [path]);
  refreshAll();
}

const papers = ["tab", "ink", "sky", "rose", "sand"];
const letterings = ["hand", "type", "book"];

export async function editPost(_: FormState, form: FormData): Promise<FormState> {
  const { supabase, userId } = await requireMember();
  const id = String(form.get("postId"));
  const caption = String(form.get("caption") ?? "").trim();
  if (caption.length > 2200) return { error: "Keep it under 2,200 characters." };

  const audience = String(form.get("audience") ?? "");
  const people = form.getAll("person").map(String);
  if ((audience === "only" || audience === "except") && !people.length) {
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
    .update({
      caption: caption || null,
      catalog_id: String(form.get("catalogId") ?? "") || null,
      // Nobody else sees it until the choice of who can has gone through.
      ...(audience && { only_me: true }),
      ...(form.get("words") && {
        paper: papers.includes(String(form.get("paper"))) ? form.get("paper") : null,
        lettering: letterings.includes(String(form.get("lettering"))) ? form.get("lettering") : null,
        text_size: ["small", "big"].includes(String(form.get("size"))) ? form.get("size") : null,
        text_align: ["left", "center"].includes(String(form.get("align"))) ? form.get("align") : null,
      }),
    })
    .eq("id", id)
    .eq("user_id", userId);
  if (error) return { error: "Your changes didn't save. Try again." };
  if (audience) {
    const { error: failed } = await supabase.rpc("set_audience", {
      p_post: id,
      p_audience: audience,
      p_people: people,
    });
    if (failed) return { error: "That didn't finish, so only you can see it for now. Try again." };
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
  const { data: media } = await supabase.from("post_media").select("path, poster").eq("post_id", id);

  const { error } = await supabase.from("posts").delete().eq("id", id).eq("user_id", userId);
  if (error) return { error: "The card wasn't deleted. Try again." };

  await removeFiles(supabase, (media ?? []).flatMap((item) => [item.path, item.poster]));
  const oldPath = post.image_url?.split("/post-images/")[1];
  if (oldPath) await supabase.storage.from("post-images").remove([decodeURIComponent(oldPath)]);
  refreshAll();
  redirect("/me");
}

const FAILED = "That didn't save. Try again.";

/** What others can do on a card, and whether it's pinned. Your own cards only. */
export async function setCard(
  id: string,
  change: { notes_off: boolean } | { replies_off: boolean } | { note_likes_off: boolean } | { pinned: boolean },
): Promise<FormState> {
  const { supabase, userId } = await requireMember();
  const values =
    "pinned" in change
      ? { pinned_at: change.pinned ? new Date().toISOString() : null }
      : change;
  const { error } = await supabase.from("posts").update(values).eq("id", id).eq("user_id", userId);
  refreshAll();
  if (error) return { error: error.message.startsWith("You can pin") ? error.message : FAILED };
  return {};
}

export async function keepCard(id: string, keep: boolean): Promise<FormState> {
  const { supabase, userId } = await requireMember();
  const { error } = keep
    ? await supabase.from("keeps").insert({ post_id: id, user_id: userId })
    : await supabase.from("keeps").delete().eq("post_id", id).eq("user_id", userId);
  refreshAll();
  return error && error.code !== "23505" ? { error: FAILED } : {};
}

export async function hideCard(id: string): Promise<FormState> {
  const { supabase, userId } = await requireMember();
  const { error } = await supabase.from("hidden_posts").insert({ post_id: id, user_id: userId });
  refreshAll();
  return error && error.code !== "23505" ? { error: FAILED } : {};
}

export async function likeNote(id: string, on: boolean): Promise<FormState> {
  const { supabase, userId } = await requireMember();
  const mine = { comment_id: id, user_id: userId };
  const { error } = on
    ? await supabase.from("comment_likes").insert(mine)
    : await supabase.from("comment_likes").delete().match(mine);
  return error && error.code !== "23505" ? { error: FAILED } : {};
}

/** Stops people from writing, replying or liking on one card. They aren't told. */
export async function setLimits(id: string, people: string[]): Promise<FormState> {
  const { supabase } = await requireMember();
  const { data, error } = await supabase.from("post_limits").select("user_id").eq("post_id", id);
  if (error) return { error: FAILED };
  const before = data.map((row) => row.user_id as string);
  const gone = before.filter((person) => !people.includes(person));
  const added = people.filter((person) => isUuid(person) && !before.includes(person)).slice(0, 200);
  const results = await Promise.all([
    gone.length ? supabase.from("post_limits").delete().eq("post_id", id).in("user_id", gone) : null,
    ...added.map((person) => supabase.from("post_limits").insert({ post_id: id, user_id: person })),
  ]);
  refreshAll();
  return results.some((result) => result?.error) ? { error: FAILED } : {};
}

/** Being on someone's card: say yes, or take yourself off it. */
export async function answerWith(id: string, yes: boolean): Promise<FormState> {
  const { supabase } = await requireMember();
  const { error } = await supabase.rpc("answer_with", { p_post: id, p_yes: yes });
  refreshAll();
  return error ? { error: FAILED } : {};
}

/** Cards that came back from a deleted catalog: who sees them now. */
export async function decide(ids: string[], choice: "everyone" | "me" | "delete"): Promise<FormState> {
  const { supabase, userId } = await requireMember();
  const cards = ids.filter(isUuid).slice(0, 500);
  if (choice === "delete") {
    const { data: media } = await supabase.from("post_media").select("path, poster").in("post_id", cards);
    const { error } = await supabase.from("posts").delete().in("id", cards).eq("user_id", userId);
    if (error) return { error: FAILED };
    await removeFiles(supabase, (media ?? []).flatMap((item) => [item.path, item.poster]));
  } else {
    // Who could see each one before still counts, so nobody left out of it gets let in.
    const { error } = await supabase
      .from("posts")
      .update({ only_me: choice === "me", returned_from: null })
      .in("id", cards)
      .eq("user_id", userId);
    if (error) return { error: FAILED };
  }
  refreshAll();
  return {};
}
