import Link from "next/link";
import { Icon } from "@/app/components/Icon";
import type { FeedPost } from "@/types/database";

export function PostGrid({ posts }: { posts: FeedPost[] }) {
  return (
    <ul className="grid grid-cols-3 gap-0.5 lg:grid-cols-4">
      {posts.map((post) => {
        const photo = post.photos[0];
        return (
          <li key={post.id}>
            <Link
              href={`/post/${post.id}`}
              className="relative block aspect-[4/5] overflow-hidden bg-wash hover:opacity-85"
            >
              {photo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={photo.url}
                  alt={post.caption?.slice(0, 120) || "Photo card"}
                  loading="lazy"
                  className="size-full object-cover"
                />
              ) : (
                <span className="line-clamp-6 break-words p-2.5 text-base font-light leading-snug tracking-[-0.01em] md:text-xl">
                  {post.caption}
                </span>
              )}
              {post.pinned ? (
                <span className="absolute left-0 top-0 grid size-6 place-items-center bg-tab text-on-tab">
                  <Icon name="pin" className="size-4" />
                  <span className="sr-only">Pinned</span>
                </span>
              ) : null}
              {post.photos.length > 1 ? (
                <span className="absolute right-0 top-0 grid size-6 place-items-center bg-paper text-[13px] tabular-nums">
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
