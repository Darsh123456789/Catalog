import Link from "next/link";
import { Avatar } from "@/app/components/Avatar";
import { Icon } from "@/app/components/Icon";
import { Photos } from "@/app/components/Photos";
import { LikeButton, Poll, PostMenu } from "@/app/components/PostActions";
import { PostTimestamp } from "@/app/components/PostTimestamp";
import { displayName } from "@/lib/people";
import type { FeedPost } from "@/types/database";

export function PostCard({ post }: { post: FeedPost }) {
  const name = displayName(post.author);
  const hasPhotos = post.photos.length > 0;
  return (
    <article>
      <div className="mb-3 flex items-center gap-3 px-4 md:px-0">
        <Link href={`/u/${post.author.username}`} tabIndex={-1} aria-hidden="true">
          <Avatar person={post.author} />
        </Link>
        <div className="min-w-0 flex-1 leading-snug">
          <Link href={`/u/${post.author.username}`} className="block truncate font-bold hover:underline">
            {name}
          </Link>
          <Link href={`/post/${post.id}`} className="text-sm text-muted hover:underline">
            <PostTimestamp iso={post.createdAt} />
          </Link>
        </div>
        <PostMenu postId={post.id} authorId={post.author.id} authorName={name} isMine={post.isMine} />
      </div>

      {post.catalog ? (
        <div className={`flex px-4 md:px-0 ${hasPhotos ? "" : "mb-2 border-b-2 border-tab"}`}>
          <Link href={`/catalog/${post.catalog.id}`} className="divider-tab hover:bg-tab-deep">
            {post.catalog.title}
          </Link>
        </div>
      ) : null}
      {hasPhotos ? (
        <Photos photos={post.photos} alt={post.caption?.slice(0, 120) || `Photo by ${name}`} />
      ) : null}
      {post.caption ? (
        <p
          className={`whitespace-pre-line break-words px-4 md:px-0 ${
            hasPhotos ? "pt-3" : "text-xl leading-relaxed"
          }`}
        >
          {post.caption}
        </p>
      ) : null}
      {post.poll ? <Poll postId={post.id} poll={post.poll} /> : null}

      <div className="mt-1 flex items-center gap-2 px-2 md:-mx-2 md:px-0">
        <LikeButton postId={post.id} liked={post.liked} likes={post.likes} />
        <Link
          href={`/post/${post.id}#comments`}
          className="flex min-h-11 items-center gap-1.5 rounded-lg px-2 font-semibold tabular-nums hover:bg-wash"
        >
          <Icon name="comment" />
          {post.comments || ""}
          <span className="sr-only">{post.comments === 1 ? "comment" : "comments"}</span>
        </Link>
      </div>
    </article>
  );
}

export function PostList({ posts }: { posts: FeedPost[] }) {
  return (
    <ol className="flex flex-col divide-y divide-line">
      {posts.map((post) => (
        <li key={post.id} className="py-6 first:pt-0">
          <PostCard post={post} />
        </li>
      ))}
    </ol>
  );
}
