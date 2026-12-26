import Link from "next/link";
import { PostTimestamp } from "@/app/components/PostTimestamp";
import type { Catalog, Post, Profile } from "@/types/database";
import { createClient } from "@/utils/supabase/server";

export async function PostList({ posts }: { posts: Post[] }) {
  const supabase = await createClient();
  const profileIds = Array.from(new Set(posts.map((post) => post.user_id)));
  const catalogIds = Array.from(
    new Set(
      posts
        .map((post) => post.catalog_id)
        .filter((id): id is string => Boolean(id)),
    ),
  );

  const [{ data: profiles }, { data: catalogs }] = await Promise.all([
    supabase.from("profiles").select("*").in("id", profileIds),
    catalogIds.length
      ? supabase.from("catalogs").select("id, user_id, title, description").in("id", catalogIds)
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
      {posts.map((post) => {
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
                  {catalog ? (
                    <>
                      <Link
                        href={`/catalog/${catalog.id}`}
                        className="hover:text-stone-900 hover:underline"
                      >
                        {catalog.title}
                      </Link>
                      {" · "}
                    </>
                  ) : null}
                  <PostTimestamp iso={post.created_at} />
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
