import Link from "next/link";
import { connection } from "next/server";
import type { Catalog, Post, Profile } from "@/types/database";
import { createClient } from "@/utils/supabase/server";

function formatWhen(iso: string) {
  const date = new Date(iso);
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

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

  const profileIds = Array.from(new Set(feedPosts.map((post) => post.user_id)));
  const catalogIds = Array.from(
    new Set(
      feedPosts
        .map((post) => post.catalog_id)
        .filter((id): id is string => Boolean(id)),
    ),
  );

  const [{ data: profiles }, { data: catalogs }] = await Promise.all([
    supabase.from("profiles").select("*").in("id", profileIds),
    catalogIds.length
      ? supabase.from("catalogs").select("id, user_id, title").in("id", catalogIds)
      : Promise.resolve({ data: [] as Catalog[] }),
  ]);

  const profileById = new Map(
    ((profiles ?? []) as Profile[]).map((profile) => [profile.id, profile]),
  );
  const catalogById = new Map(
    ((catalogs ?? []) as Catalog[]).map((catalog) => [catalog.id, catalog]),
  );

  return (
    <ol className="flex flex-col gap-8">
      {feedPosts.map((post) => {
        const profile = profileById.get(post.user_id);
        const catalog = post.catalog_id ? catalogById.get(post.catalog_id) : undefined;
        const imageUrl = post.image_url
          ? post.image_url.startsWith("http")
            ? post.image_url
            : supabase.storage.from("post-images").getPublicUrl(post.image_url).data
                .publicUrl
          : null;
        const name = profile?.full_name || profile?.username || "Someone";

        return (
          <li
            key={post.id}
            className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-[0_1px_0_rgba(28,25,23,0.04)]"
          >
            <div className="flex items-center justify-between px-4 py-3">
              <div>
                <p className="text-sm font-medium text-stone-900">{name}</p>
                <p className="text-xs text-stone-500">
                  {catalog?.title ? `${catalog.title} · ` : ""}
                  {formatWhen(post.created_at)}
                </p>
              </div>
            </div>
            {imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={imageUrl}
                alt={post.caption || "Photo"}
                className="max-h-[600px] w-full bg-stone-50 object-contain"
              />
            ) : (
              <div className="aspect-square bg-stone-100" />
            )}
            {post.caption ? (
              <p className="px-4 py-3 text-sm leading-6 text-stone-800">
                <span className="font-medium">{name}</span> {post.caption}
              </p>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

function EmptyCard({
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

function ErrorCard({ message }: { message: string }) {
  return (
    <div className="rounded-2xl border border-red-200 bg-red-50 px-6 py-8 text-sm text-red-800">
      Could not load the feed: {message}
    </div>
  );
}