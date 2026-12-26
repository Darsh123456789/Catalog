import Link from "next/link";
import type { FeedPost } from "@/types/database";

export function PostGrid({ posts }: { posts: FeedPost[] }) {
  return (
    <ul className="grid grid-cols-3 gap-0.5 md:gap-2">
      {posts.map((post) => {
        const photo = post.photos[0];
        return (
          <li key={post.id}>
            <Link
              href={`/post/${post.id}`}
              className="relative block aspect-square overflow-hidden bg-wash hover:opacity-85 md:rounded"
            >
              {photo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={photo.url}
                  alt={post.caption?.slice(0, 120) || "Photo post"}
                  loading="lazy"
                  className="size-full object-cover"
                />
              ) : (
                <span className="line-clamp-4 break-words p-2 text-sm font-semibold leading-snug md:p-3 md:text-base">
                  {post.caption}
                </span>
              )}
              {post.photos.length > 1 ? (
                <span className="absolute right-1.5 top-1.5 rounded bg-ink/85 px-1.5 text-xs font-bold tabular-nums text-white">
                  {post.photos.length}
                  <span className="sr-only"> photos</span>
                </span>
              ) : null}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
