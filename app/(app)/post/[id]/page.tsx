import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { deleteComment } from "@/app/actions/posts";
import { Avatar } from "@/app/components/Avatar";
import { CommentForm } from "@/app/components/CommentForm";
import { Loading } from "@/app/components/Page";
import { PostCard } from "@/app/components/PostCard";
import { PostTimestamp } from "@/app/components/PostTimestamp";
import { isUuid } from "@/lib/ids";
import { requireMember } from "@/lib/member";
import { displayName } from "@/lib/people";
import { hydratePosts, POST_COLUMNS, PROFILE_COLUMNS } from "@/lib/posts";
import type { PostRow, Profile } from "@/types/database";

export default function PostPage({ params }: PageProps<"/post/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      <PostView params={params} />
    </Suspense>
  );
}

async function PostView({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, userId } = await requireMember();
  if (!isUuid(id)) notFound();
  const [{ data: row, error }, { data: comments, error: commentsError }] = await Promise.all([
    supabase.from("posts").select(POST_COLUMNS).eq("id", id).maybeSingle(),
    supabase.from("comments").select("id, user_id, body, created_at").eq("post_id", id).order("created_at"),
  ]);
  if (error || commentsError) throw new Error((error ?? commentsError)!.message);
  if (!row) notFound();
  const [post] = await hydratePosts(supabase, userId, [row as PostRow]);
  if (!post) notFound();

  // Commenters can be friends of the author whom you aren't allowed to find.
  const { data: people } = await supabase
    .from("profiles")
    .select(PROFILE_COLUMNS)
    .in("id", [...new Set(comments!.map((comment) => comment.user_id))]);
  const authors = new Map(((people ?? []) as Profile[]).map((person) => [person.id, person]));

  return (
    <>
      <h1 className="sr-only">Post by {displayName(post.author)}</h1>
      <PostCard post={post} />
      <section id="comments" className="mt-4 scroll-mt-4 border-t border-line px-4 pt-5 md:px-0">
        <h2 className="mb-4 text-lg font-bold">Comments</h2>
        <ul className="mb-5 flex flex-col gap-4">
          {comments!.map((comment) => {
            const author = authors.get(comment.user_id);
            return (
              <li key={comment.id} className="flex gap-3">
                <Avatar person={author ?? { full_name: null, username: "?", avatar_url: null }} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-muted">
                    {author ? (
                      <Link href={`/u/${author.username}`} className="font-bold text-ink hover:underline">
                        {displayName(author)}
                      </Link>
                    ) : (
                      <span className="font-bold text-ink">Someone</span>
                    )}{" "}
                    <PostTimestamp iso={comment.created_at} />
                  </p>
                  <p className="whitespace-pre-line break-words">{comment.body}</p>
                  {comment.user_id === userId || post.isMine ? (
                    <form action={deleteComment.bind(null, comment.id)}>
                      <button type="submit" className="min-h-8 text-sm text-muted hover:text-alert hover:underline">
                        Delete
                      </button>
                    </form>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
        <CommentForm postId={post.id} />
      </section>
    </>
  );
}
