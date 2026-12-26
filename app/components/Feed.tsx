import Link from "next/link";
import { connection } from "next/server";
import { PostList } from "@/app/components/PostList";
import type { Post } from "@/types/database";
import { createClient } from "@/utils/supabase/server";

export async function Feed() {
  await connection();
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub as string | undefined;

  if (!userId) {
    return (
      <EmptyCard
        title="Welcome to Catalog"
        body="Log in to see photos from the friends you follow."
        href="/login"
        cta="Log in"
      />
    );
  }

  const { data: follows, error: followError } = await supabase
    .from("follows")
    .select("following_id")
    .eq("follower_id", userId);

  if (followError) {
    return <ErrorCard message={followError.message} />;
  }

  const authorIds = Array.from(
    new Set([userId, ...(follows ?? []).map((row) => row.following_id as string)]),
  );

  const { data: posts, error: postsError } = await supabase
    .from("posts")
    .select("id, user_id, catalog_id, caption, image_url, created_at")
    .in("user_id", authorIds)
    .order("created_at", { ascending: false });

  if (postsError) {
    return <ErrorCard message={postsError.message} />;
  }

  const feedPosts = (posts ?? []) as Post[];

  if (feedPosts.length === 0) {
    return (
      <EmptyCard
        title="No photos yet"
        body="Follow friends or publish your first photo to fill this feed."
        href="/create"
        cta="Post a photo"
      />
    );
  }

  return <PostList posts={feedPosts} />;
}

export function EmptyCard({
  title,
  body,
  href,
  cta,
}: {
  title: string;
  body: string;
  href: string;
  cta: string;
}) {
  return (
    <div className="rounded-2xl border border-stone-200 bg-white px-6 py-12 text-center">
      <h2 className="font-serif text-2xl text-stone-900">{title}</h2>
      <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-stone-600">{body}</p>
      <Link
        href={href}
        className="mt-6 inline-flex rounded-full bg-stone-900 px-4 py-2 text-sm text-white hover:bg-stone-700"
      >
        {cta}
      </Link>
    </div>
  );
}

export function ErrorCard({ message }: { message: string }) {
  return (
    <div className="rounded-2xl border border-red-200 bg-red-50 px-6 py-8 text-sm text-red-800">
      Something went wrong: {message}
    </div>
  );
}
