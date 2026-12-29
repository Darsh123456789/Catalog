import Link from "next/link";
import { Avatar } from "@/app/components/Avatar";
import { Icon } from "@/app/components/Icon";
import { displayName } from "@/lib/people";
import { PAPERS } from "@/lib/stickies";
import type { FeedPost } from "@/types/database";

/** `faces` says whose each one is, for grids with more than one person's cards. */
export function PostGrid({ posts, across = 3, faces = false }: { posts: FeedPost[]; across?: 2 | 3; faces?: boolean }) {
  return (
    <ul className={`grid gap-0.5 ${across === 2 ? "grid-cols-2" : "grid-cols-3"}`}>
      {posts.map((post) => {
        const photo = post.photos[0];
        return (
          <li key={post.id}>
            <Link
              href={`/post/${post.id}`}
              transitionTypes={["deeper"]}
              className="relative block aspect-[4/5] overflow-hidden bg-wash hover:opacity-85"
            >
              {photo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={photo.url}
                  alt={post.caption?.slice(0, 120) || "Photo card"}
                  loading="lazy"
                  decoding="async"
                  className="size-full object-cover"
                />
              ) : (
                <span className={`block h-full ${post.words.paper ? PAPERS[post.words.paper].style : ""}`}>
                  <span className={`line-clamp-6 break-words p-2.5 text-base leading-snug tracking-[-0.01em] md:text-xl ${post.words.lettering ?? "font-light"}`}>{post.caption}</span>
                </span>
              )}
              {post.pinned ? (
                <span className="absolute left-0 top-0 grid size-6 place-items-center bg-tab text-on-tab">
                  <Icon name="pin" className="size-4" />
                  <span className="sr-only">Pinned</span>
                </span>
              ) : null}
              {faces ? (
                <span className="absolute bottom-1 left-1 rounded-full ring-2 ring-paper">
                  <Avatar person={post.author} />
                  <span className="sr-only">{displayName(post.author)}</span>
                </span>
              ) : null}
              {photo?.video ? (
                <span className={`absolute bottom-0 grid size-6 place-items-center bg-paper ${faces ? "right-0" : "left-0"}`}>
                  <Icon name="play" className="size-3.5" />
                  <span className="sr-only">Video</span>
                </span>
              ) : null}
              {post.returnedFrom || post.audience === "me" ? (
                <span className="absolute bottom-0 right-0 grid size-6 place-items-center bg-ink text-paper">
                  <Icon name="lock" className="size-3.5" />
                  <span className="sr-only">Only you can see this</span>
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
