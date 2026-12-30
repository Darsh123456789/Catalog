import Link from "next/link";
import { Avatar } from "@/app/components/Avatar";
import { Icon } from "@/app/components/Icon";
import { CardQuestion } from "@/app/components/CardQuestion";
import { LatestNotes, NotesBeside, NotesButton, NotesPanel } from "@/app/components/Notes";
import { Photos } from "@/app/components/Photos";
import { Hands, React } from "@/app/components/PostActions";
import { PostMenu } from "@/app/components/PostMenu";
import { PostTimestamp } from "@/app/components/PostTimestamp";
import { Tab } from "@/app/components/Tab";
import { displayName } from "@/lib/people";
import { lettered } from "@/lib/paper";
import { PAPERS } from "@/lib/stickies";
import type { FeedPost, Profile } from "@/types/database";

function Head({ post }: { post: FeedPost }) {
  const name = displayName(post.author);
  return (
    <div className="flex h-[50px] items-end justify-between gap-2 pr-1 lg:h-[54px]">
      <div className="flex h-12 min-w-0 items-center gap-[9px] pl-3 lg:h-[52px]">
        <Link href={`/u/${post.author.username}`} className="flex min-h-11 min-w-0 items-center gap-[9px] hover:underline">
          <Avatar person={post.author} />
          <span className="truncate font-medium">{name}</span>
        </Link>
        {post.people.length ? <With people={post.people} /> : null}
        <Link
          href={`/post/${post.id}`}
          className="flex min-h-11 min-w-11 shrink-0 items-center gap-1 text-[12.5px] text-muted hover:underline lg:text-[13.5px]"
        >
          <PostTimestamp iso={post.createdAt} />
          {post.audience ? (
            <>
              <Icon name="lock" className="size-3.5" />
              <span className="sr-only">
                {post.audience === "me"
                  ? "Only you can see this"
                  : post.audience === "only"
                    ? "Only some people can see this"
                    : "Hidden from some people"}
              </span>
            </>
          ) : null}
        </Link>
      </div>
      <div className="flex min-w-0 max-w-[55%] shrink-0 items-end">
        {post.catalog ? (
          <Link href={`/catalog/${post.catalog.id}`} className="flex h-11 min-w-0 items-end">
            <Tab>{post.catalog.title}</Tab>
          </Link>
        ) : null}
        <span className="self-center">
          <PostMenu post={post} />
        </span>
      </div>
    </div>
  );
}

/** Everyone else on the card. */
function With({ people }: { people: Profile[] }) {
  const [first, ...rest] = people;
  return (
    <span className="min-w-0 shrink truncate text-muted">
      with{" "}
      <Link href={`/u/${first.username}`} className="text-ink hover:underline">
        {displayName(first).split(" ")[0]}
      </Link>
      {rest.length ? ` and ${rest.length} more` : ""}
    </span>
  );
}

/** `whole` is for a card on its own page: every note is open, beside it on a laptop. */
export function PostCard({ post, whole = false, beside = false }: { post: FeedPost; whole?: boolean; beside?: boolean }) {
  const hands = post.poll?.options.reduce((sum, option) => sum + option.votes, 0) ?? 0;
  const photos = post.photos.length > 0;
  const long = (post.caption?.length ?? 0) > 280;
  const paper = post.poll ? null : post.words.paper;
  // A card in a catalog takes on its color.
  const color = post.catalog?.color ?? undefined;
  const actions = (
    <div className="flex shrink-0 items-start">
      <React post={post} />
      <NotesButton post={post} />
    </div>
  );
  const body = photos ? (
    <>
      <div className={post.catalog ? "border-t-2 border-tab" : ""}>
        <Photos
          photos={post.photos}
          wide={whole}
          alt={post.caption?.slice(0, 120) || `Photo by ${displayName(post.author)}`}
        />
      </div>
      {/* The buttons float, so a longer caption carries on underneath them. */}
      <div className={`flow-root pl-3 pr-1 ${whole ? "pb-3 lg:pb-0" : ""}`}>
        <div className="float-right ml-2">{actions}</div>
        <p className="read whitespace-pre-line break-words pr-2 pt-3 md:text-base">{post.caption}</p>
      </div>
      {post.poll ? (
        <div className="px-3">
          <Hands postId={post.id} poll={post.poll} isMine={post.isMine} />
        </div>
      ) : null}
    </>
  ) : (
    <>
      <div className={post.catalog ? "md:border-t-2 md:border-tab" : ""}>
        <p
          className={`whitespace-pre-line break-words ${
            !paper
              ? `px-3 ${post.catalog ? "pt-3 lg:pt-4" : "pt-1"}`
              : `${PAPERS[paper].style} ${
                  long ? "p-5 md:p-7" : `grid min-h-56 place-items-center px-6 py-10 md:min-h-72 md:px-10 ${post.words.align ? "" : "text-center"}`
                }`
          } ${post.poll ? "pb-1.5 text-[19px] leading-tight tracking-[-0.015em] lg:text-[22px] lg:font-light" : lettered(post.words, long)}`}
        >
          <span className="read block">{post.caption}</span>
        </p>
        {post.poll ? (
          <div className="px-3">
            <Hands postId={post.id} poll={post.poll} isMine={post.isMine} />
          </div>
        ) : null}
      </div>
      <div className="flex items-start pl-3 pr-1">
        <p className="min-w-0 flex-1 pt-3 text-muted">
          {post.poll ? (hands ? `${hands} ${hands === 1 ? "hand" : "hands"} up.` : "No hands up yet.") : ""}
        </p>
        {actions}
      </div>
    </>
  );

  if (!whole) {
    return (
      <article data-accent={color}>
        <Head post={post} />
        <CardQuestion post={post} />
        {body}
        <LatestNotes post={post} beside={beside} />
      </article>
    );
  }
  return (
    <article data-accent={color} className="lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start xl:grid-cols-[minmax(0,1fr)_380px]">
      <div className="min-w-0">
        <Head post={post} />
        <CardQuestion post={post} />
        {body}
      </div>
      <section aria-labelledby="notes" className="border-t border-line lg:mt-[54px] lg:border-l lg:border-t-0">
        <h2 id="notes" className="subtitle px-3 pt-4">
          Notes
        </h2>
        <NotesPanel post={post} />
      </section>
    </article>
  );
}

/**
 * One card after another, the same width on every screen, each in its own frame. With
 * `beside`, a laptop shows each card's notes in the empty space to its right.
 */
export function PostList({ posts, beside = false }: { posts: FeedPost[]; beside?: boolean }) {
  return (
    <ol className="mx-auto max-w-2xl md:flex md:flex-col md:gap-6">
      {posts.map((post) => (
        <li key={post.id} className={`relative min-w-0 ${beside ? "xl:min-h-52" : ""} ${post.fresh ? "card-in" : ""}`}>
          <div className="border-b border-line pb-3 md:border md:pb-1.5">
            <PostCard post={post} beside={beside} />
          </div>
          {beside ? <NotesBeside post={post} /> : null}
        </li>
      ))}
    </ol>
  );
}
