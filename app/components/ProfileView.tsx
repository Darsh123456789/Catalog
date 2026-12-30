import Link from "next/link";
import { notFound } from "next/navigation";
import { Avatar } from "@/app/components/Avatar";
import { BackLink } from "@/app/components/BackLink";
import { sitWith } from "@/app/actions/booth";
import { FriendButton } from "@/app/components/FriendButton";
import { Icon } from "@/app/components/Icon";
import { MyPasses } from "@/app/components/MyPasses";
import { Pills } from "@/app/components/Pills";
import { PeopleCount } from "@/app/components/PeopleCount";
import { PersonMenu } from "@/app/components/PersonMenu";
import { PostGrid } from "@/app/components/PostGrid";
import { FriendshipPages, Together } from "@/app/components/Together";
import { Shelf } from "@/app/components/Shelf";
import { CATALOG_COLUMNS } from "@/lib/catalog";
import { getMyCatalogs, getShelf } from "@/lib/catalogs";
import { startMember } from "@/lib/member";
import { monthIn } from "@/lib/months";
import { displayName, standing, type Connection } from "@/lib/people";
import { hydratePosts, type CardDetails } from "@/lib/posts";
import type { Catalog, FullProfile, PostRow, Streak } from "@/types/database";

async function sitDown(personId: string) {
  "use server";
  await sitWith(personId);
}

function Fact({ value, label }: { value: string | number; label: string }) {
  return (
    <div className="flex flex-col-reverse">
      <span className="text-[12.5px] text-muted">{label}</span>
      <span className="text-[22px] font-light leading-tight tabular-nums">{value}</span>
    </div>
  );
}

/** What `open_profile` gathers in one trip. */
type Opened = {
  person: FullProfile;
  connection: Connection | null;
  blocked: boolean;
  quieted: boolean;
  streak: Streak | null;
  stats: { cards: number | null; friends: number | null; followers?: number | null; mutual: number; since: string | null } | null;
  score: { correct: number; total: number } | null;
  pages: number | null;
  rows: PostRow[];
  details: CardDetails | null;
};

/** Someone's profile, or your own when there's no username. */
export async function ProfileView({ username, show }: { username?: string; show?: string | string[] }) {
  if (username !== undefined && !/^[\w.%-]{1,40}$/.test(username)) notFound();
  const section = (["together", "catalogs"] as const).find((id) => id === show) ?? "cards";
  const { supabase, userId, ready } = await startMember();
  const mine = username === undefined ? getMyCatalogs(supabase, userId) : null;
  mine?.catch(() => {}); // Awaited below, where a failure is reported.
  const [{ data, error }, { settings }] = await Promise.all([
    supabase.rpc("open_profile", { p_username: username ?? null, p_show: section }),
    ready,
  ]);
  if (error) throw new Error(error.message);
  if (!data) notFound();
  const found = data as Opened;
  const { person, stats, streak, score, quieted } = found;
  const pages = found.pages ?? 0;
  const isMe = person.id === userId;
  const name = displayName(person);
  const friendship = found.blocked ? "blocked" : found.connection ? standing(found.connection, userId) : "none";

  const [catalogs, cards] = await Promise.all([
    isMe
      ? (mine ?? getMyCatalogs(supabase, userId))
      : section === "catalogs"
        ? supabase
            .from("catalogs")
            .select(CATALOG_COLUMNS)
            .eq("user_id", person.id)
            .eq("kind", "catalog")
            .order("created_at", { ascending: false })
            .then((result) => ({ mine: (result.data ?? []) as Catalog[], joined: [], invited: [] }))
        : { mine: [], joined: [], invited: [] },
    hydratePosts(supabase, userId, found.rows, { size: "s", details: found.details }),
  ]);
  const posts = [...cards.filter((post) => post.pinned), ...cards.filter((post) => !post.pinned)];
  const inside = [...catalogs.mine, ...catalogs.joined];
  // Covers only matter on the tab that shows them.
  const shelf =
    section === "catalogs"
      ? await getShelf(supabase, userId, inside.filter((catalog) => catalog.kind === "catalog"))
      : [];

  const root = isMe ? "/me" : `/u/${encodeURIComponent(person.username)}`;
  const sees = isMe || friendship === "friends" || friendship === "received";
  const facts = [
    stats && !isMe && stats.mutual ? [stats.mutual, "in common"] : null,
    streak?.days ? [streak.days, "day streak"] : null,
    score?.total ? [`${score.correct}/${score.total}`, "predictions right"] : null,
  ].filter((fact): fact is [string | number, string] => fact !== null);

  return (
    <div data-accent={person.color ?? undefined} className="mx-auto max-w-2xl pb-6 md:pt-4 lg:max-w-3xl">
      <header>
        <div className="relative h-28 border-b-2 border-tab bg-track md:h-44">
          {username === undefined ? null : <BackLink over />}
          {person.cover_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={person.cover_url} alt="" className="size-full object-cover" />
          ) : null}
        </div>
        <div className="px-3">
          <div className="flex items-end justify-between gap-3">
            <span className={`relative -mt-9 md:-mt-11 ${person.photo_shape === "tab" ? "" : "ring-4 ring-paper"} ${person.photo_shape ? "" : "rounded-full"}`}>
              <Avatar person={person} size="lg" shape={person.photo_shape} />
            </span>
            <div className="flex min-h-14 flex-wrap items-center justify-end gap-2 pt-3">
              {isMe ? (
                <Link href="/settings#profile" className="btn btn-quiet">
                  <Icon name="settings" className="size-5" />
                  Edit
                </Link>
              ) : friendship === "friends" ? (
                <form action={sitDown.bind(null, person.id)}>
                  <button type="submit" className="btn btn-main">
                    <Icon name="booth" className="size-5" />
                    Booth
                  </button>
                </form>
              ) : (
                <FriendButton personId={person.id} name={name} friendship={friendship} />
              )}
              {isMe ? null : <PersonMenu person={person} name={name} friendship={friendship} quieted={quieted} />}
            </div>
          </div>
          <h1 className="title mt-2 break-words">{name}</h1>
          <p className="text-muted">@{person.username}</p>
          {person.now_line ? (
            <p className="mt-2 w-fit max-w-full break-words bg-tab px-2.5 py-1 text-on-tab">
              <span className="sr-only">Right now: </span>
              {person.now_line}
            </p>
          ) : null}
          {person.bio ? (
            <p className="read mt-2 whitespace-pre-line break-words">{person.bio}</p>
          ) : isMe ? (
            <Link href="/settings#profile" className="flex min-h-11 w-fit items-center text-muted hover:underline">
              Add a line about yourself
            </Link>
          ) : null}
          {person.link ? (
            <a href={person.link} target="_blank" rel="noreferrer noopener nofollow ugc" className="flex min-h-11 w-fit max-w-full items-center gap-1.5 hover:underline">
              <Icon name="link" className="size-4" />
              <span className="truncate">{person.link.replace(/^https:\/\/(www\.)?/, "").replace(/\/$/, "")}</span>
            </a>
          ) : null}
          {facts.length || stats?.friends != null || (stats?.cards != null && sees) ? (
            <div className="mt-4 flex flex-wrap gap-x-7 gap-y-2">
              {stats?.cards != null && sees ? <Fact value={stats.cards} label={stats.cards === 1 ? "card" : "cards"} /> : null}
              {stats?.friends != null ? (
                <div>
                  <PeopleCount person={person.id} me={userId} name={name} kind="regulars" count={stats.friends} label={stats.friends === 1 ? "regular" : "regulars"} />
                </div>
              ) : null}
              {stats?.followers != null ? (
                <div>
                  <PeopleCount person={person.id} me={userId} name={name} kind="followers" count={stats.followers} label={stats.followers === 1 ? "follower" : "followers"} />
                </div>
              ) : null}
              {facts.map(([value, label]) => (
                <Fact key={label} value={value} label={label} />
              ))}
            </div>
          ) : null}
          {friendship === "received" ? (
            <p className="mt-3 text-muted">{name} added you, so you see their cards. Add them back to share yours.</p>
          ) : friendship === "added" ? (
            <p className="mt-3 text-muted">{name} can see your cards. You&apos;ll see theirs when they add you back.</p>
          ) : null}
        </div>
      </header>

      <div className="mt-5 md:px-3">
        <Pills
          label="Parts of this profile"
          items={[
            { href: root, label: "Cards", on: section === "cards" },
            { href: `${root}?show=together`, label: isMe ? "With regulars" : "Together", on: section === "together" },
            { href: `${root}?show=catalogs`, label: "Catalogs", on: section === "catalogs", count: catalogs.invited.length },
          ].filter((item) => isMe || sees || item.on)}
        />
      </div>

      {section === "catalogs" ? (
        <section aria-label="Catalogs">
          {catalogs.invited.map((catalog) => (
            <Link
              key={catalog.id}
              href={`/catalog/${catalog.id}`}
              className="flex min-h-12 items-center justify-between border-b border-line bg-wash px-3 hover:bg-track"
            >
              <span className="min-w-0 truncate">
                You&apos;re invited to <span className="font-medium">{catalog.title}</span>
              </span>
              <Icon name="right" className="size-5" />
            </Link>
          ))}
          <Shelf items={shelf} />
          {isMe ? (
            <Link href="/catalog/new" className="flex min-h-12 items-center gap-2 px-3 hover:bg-wash">
              <Icon name="add" className="size-5" />
              New catalog
            </Link>
          ) : shelf.length ? null : (
            <p className="px-3 text-muted">No open catalogs yet.</p>
          )}
        </section>
      ) : null}

      {section === "together" ? (
        <>
          {isMe ? (
            <>
              <Together
                pages={pages}
                month={monthIn(settings!.time_zone)}
                lastMonth={monthIn(settings!.time_zone, -1)}
              />
              <FriendshipPages pages={inside.filter((catalog) => catalog.kind === "friendship")} />
              <MyPasses />
            </>
          ) : friendship === "friends" ? (
            <div className="mb-5 flex flex-wrap gap-2 px-3">
              <Link href={`/pages/${encodeURIComponent(person.username)}`} className="btn btn-quiet">
                <Icon name="page" className="size-5" />
                Fill a page
              </Link>
              <Link href={`/friendship/new?with=${person.id}`} className="btn btn-quiet">
                <Icon name="pair" className="size-5" />
                Start a friendship page
              </Link>
            </div>
          ) : null}
          <section aria-label="Cards with regulars" className="mt-6">
            <h2 className="subtitle mb-2 px-3">{isMe ? "Cards you're on" : `Cards ${name.split(" ")[0]} is on`}</h2>
            {posts.length ? (
              <PostGrid posts={posts} across={person.grid} />
            ) : (
              <p className="px-3 text-muted">
                {isMe ? "When one of your regulars puts you on their card and you say yes, it shows up here." : "None yet."}
              </p>
            )}
          </section>
        </>
      ) : null}

      {section === "cards" ? (
        <section aria-label="Cards">
          {posts.length ? (
            <PostGrid posts={posts} across={person.grid} />
          ) : (
            <p className="px-3 text-muted">
              {isMe
                ? "Nothing yet. Your cards will collect here."
                : sees
                  ? `${name} hasn't shared anything yet.`
                  : `You'll see ${name}'s cards here once they add you.`}
            </p>
          )}
        </section>
      ) : null}
    </div>
  );
}
