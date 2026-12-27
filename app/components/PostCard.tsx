import Link from "next/link";
import { Avatar } from "@/app/components/Avatar";
import { Icon } from "@/app/components/Icon";
import { NoteForm, NoteList, NotesButton } from "@/app/components/Notes";
import { Photos } from "@/app/components/Photos";
import { Hands, NodButton, PostMenu } from "@/app/components/PostActions";
import { PostTimestamp } from "@/app/components/PostTimestamp";
import { Tab } from "@/app/components/Tab";
import { displayName } from "@/lib/people";
import type { FeedPost } from "@/types/database";

function Head({ post }: { post: FeedPost }) {
  const name = displayName(post.author);
  return (
    <div className="flex h-[50px] items-end justify-between gap-3 pr-2.5 lg:h-[54px]">
      <div className="flex h-12 min-w-0 items-center gap-[9px] pl-3 lg:h-[52px]">
        <Link href={`/u/${post.author.username}`} className="flex min-w-0 items-center gap-[9px] hover:underline">
          <Avatar person={post.author} />
          <span className="truncate font-medium">{name}</span>
        </Link>
        <Link
          href={`/post/${post.id}`}
          className="flex shrink-0 items-center gap-1 text-[12.5px] text-muted hover:underline lg:text-[13.5px]"
        >
          <PostTimestamp iso={post.createdAt} />
          {post.audience ? (
            <>
              <Icon name="lock" className="size-3.5" />
              <span className="sr-only">
                {post.audience === "only" ? "Only some people can see this" : "Hidden from some people"}
              </span>
            </>
          ) : null}
        </Link>
      </div>
      {post.catalog ? (
        <Link href={`/catalog/${post.catalog.id}`} className="flex h-11 min-w-0 max-w-[50%] shrink-0 items-end">
          <Tab>{post.catalog.title}</Tab>
        </Link>
      ) : null}
    </div>
  );
}

function Menu({ post }: { post: FeedPost }) {
  return (
    <PostMenu
      postId={post.id}
      authorId={post.author.id}
      authorName={displayName(post.author)}
      isMine={post.isMine}
    />
  );
}

/** `whole` is for a card on its own page, where its notes are already open. */
export function PostCard({ post, whole = false }: { post: FeedPost; whole?: boolean }) {
  const hands = post.poll?.options.reduce((sum, option) => sum + option.votes, 0) ?? 0;
  const recent = whole ? post.notes : post.notes.slice(-4);

  if (post.photos.length) {
    return (
      <article className="lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(290px,24%)]">
        <div className="min-w-0">
          <Head post={post} />
          <div className={post.catalog ? "border-t-2 border-tab" : ""}>
            <Photos
              photos={post.photos}
              alt={post.caption?.slice(0, 120) || `Photo by ${displayName(post.author)}`}
            />
          </div>
          <div className="flex items-start pb-3 pl-3 pr-1 lg:hidden">
            <p className="min-w-0 flex-1 whitespace-pre-line break-words pr-2 pt-3">{post.caption}</p>
            <NodButton postId={post.id} liked={post.liked} likes={post.likes} />
            <NotesButton postId={post.id} notes={post.notes} />
            <Menu post={post} />
          </div>
        </div>
        <div className="hidden min-w-0 flex-col px-6 pb-3 pt-[58px] lg:flex">
          {post.caption ? (
            <p className="whitespace-pre-line break-words text-[22px] font-light leading-[1.28] tracking-[-0.015em]">
              {post.caption}
            </p>
          ) : null}
          {post.poll ? <Hands postId={post.id} poll={post.poll} isMine={post.isMine} /> : null}
          <div className="-ml-1.5 mb-2.5 mt-1.5 flex items-center">
            <NodButton words postId={post.id} liked={post.liked} likes={post.likes} />
            <NotesButton words postId={post.id} notes={post.notes} />
            <Menu post={post} />
          </div>
          {recent.length ? (
            <div className="border-t border-line pb-4 pt-4">
              <NoteList notes={recent} />
            </div>
          ) : null}
          <div className="border-y border-line">
            <NoteForm postId={post.id} />
          </div>
        </div>
        {post.poll ? (
          <div className="px-3 pb-3 lg:hidden">
            <Hands postId={post.id} poll={post.poll} isMine={post.isMine} />
          </div>
        ) : null}
        {whole ? <OpenNotes post={post} className="lg:hidden" /> : null}
      </article>
    );
  }

  return (
    <article>
      <Head post={post} />
      <div className={post.catalog ? "lg:border-t-2 lg:border-tab" : ""}>
        <p
          className={`whitespace-pre-line break-words px-3 ${post.catalog ? "pt-3 lg:pt-4" : "pt-1"} ${
            post.poll
              ? "pb-1.5 text-[19px] leading-tight tracking-[-0.015em] lg:text-[22px] lg:font-light"
              : (post.caption?.length ?? 0) > 280
                ? "text-base"
                : "text-[25px] font-light leading-[1.24] tracking-[-0.02em] lg:text-[31px]"
          }`}
        >
          {post.caption}
        </p>
        {post.poll ? (
          <div className="px-3">
            <Hands postId={post.id} poll={post.poll} isMine={post.isMine} />
          </div>
        ) : null}
      </div>
      <div className="flex items-start pb-3 pl-3 pr-1">
        <p className="min-w-0 flex-1 pt-3 text-muted">
          {post.poll ? (hands ? `${hands} ${hands === 1 ? "hand" : "hands"} up.` : "No hands up yet.") : ""}
        </p>
        <NodButton postId={post.id} liked={post.liked} likes={post.likes} />
        <NotesButton postId={post.id} notes={post.notes} />
        <Menu post={post} />
      </div>
      {whole ? <OpenNotes post={post} /> : null}
    </article>
  );
}

function OpenNotes({ post, className = "" }: { post: FeedPost; className?: string }) {
  return (
    <section className={`border-t border-line px-3 pt-4 ${className}`}>
      <h2 className="sr-only">Notes</h2>
      <NoteList notes={post.notes} />
      <div className="mt-4 border-y border-line">
        <NoteForm postId={post.id} />
      </div>
    </section>
  );
}

/** On a laptop, neighbouring words and hands sit side by side. A lone one gets the full row. */
function fullRows(posts: FeedPost[]) {
  let run = 0;
  return posts.map((post, i) => {
    if (post.photos.length) {
      run = 0;
      return true;
    }
    run++;
    const next = posts[i + 1];
    return run % 2 === 1 && (!next || next.photos.length > 0);
  });
}

export function PostList({ posts }: { posts: FeedPost[] }) {
  const wide = fullRows(posts);
  return (
    <ol className="mx-auto max-w-2xl gap-x-6 lg:grid lg:max-w-[1280px] lg:grid-cols-2 lg:gap-y-6">
      {posts.map((post, i) => (
        <li
          key={post.id}
          className={`min-w-0 border-line lg:border-b lg:pb-4 ${wide[i] ? "lg:col-span-2" : ""} ${
            post.fresh ? "card-in" : ""
          }`}
        >
          <div>
            <PostCard post={post} />
          </div>
        </li>
      ))}
    </ol>
  );
}
