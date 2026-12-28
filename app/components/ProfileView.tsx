import Link from "next/link";
import { notFound } from "next/navigation";
import { Avatar } from "@/app/components/Avatar";
import { sitWith } from "@/app/actions/booth";
import { FriendButton } from "@/app/components/FriendButton";
import { Icon } from "@/app/components/Icon";
import { MyPasses } from "@/app/components/MyPasses";
import { Pills } from "@/app/components/Pills";
import { PersonMenu } from "@/app/components/PersonMenu";
import { PostGrid } from "@/app/components/PostGrid";
import { Together } from "@/app/components/Together";
import { Shelf } from "@/app/components/Shelf";
import { CATALOG_COLUMNS } from "@/lib/catalog";
import { getMyCatalogs, getShelf } from "@/lib/catalogs";
import { requireMember } from "@/lib/member";
import { monthIn } from "@/lib/months";
import { displayName, getFriendships } from "@/lib/people";
import { hydratePosts, POST_COLUMNS, PROFILE_COLUMNS } from "@/lib/posts";
import type { Catalog, FullProfile, PostRow, Streak } from "@/types/database";

async function sitDown(personId: string) {
  "use server";
  await sitWith(personId);
}

/** Someone's profile, or your own when there's no username. */
export async function ProfileView({ username, show }: { username?: string; show?: string | string[] }) {
  if (username !== undefined && !/^[\w.%-]{1,40}$/.test(username)) notFound();
  const { supabase, userId, settings } = await requireMember();
  const lookup = supabase.from("profiles").select(`${PROFILE_COLUMNS}, cover_url, link, now_line`);
  const { data, error } = await (username === undefined
    ? lookup.eq("id", userId)
    : lookup.eq("username", username)
  ).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) notFound();
  const person = data as unknown as FullProfile;
  const isMe = person.id === userId;
  const name = displayName(person);

  // "With friends" shows other people's cards that this person is on.
  const onThem =
    show === "together"
      ? await supabase.from("post_people").select("post_id").eq("user_id", person.id).eq("joined", true).limit(60)
      : null;
  const cards = supabase.from("posts").select(POST_COLUMNS);

  const [friendships, { data: block }, { data: quieted }, catalogs, posts, { data: streaks }, { data: numbers }] = await Promise.all([
    getFriendships(supabase, userId),
    supabase.from("blocks").select("blocked_id").eq("blocked_id", person.id).maybeSingle(),
    supabase.from("quieted").select("person_id").eq("person_id", person.id).maybeSingle(),
    isMe
      ? getMyCatalogs(supabase, userId)
      : supabase
          .from("catalogs")
          .select(CATALOG_COLUMNS)
          .eq("user_id", person.id)
          .eq("kind", "catalog")
          .order("created_at", { ascending: false })
          .then((result) => ({ mine: (result.data ?? []) as Catalog[], joined: [], invited: [] })),
    (onThem ? cards.in("id", (onThem.data ?? []).map((row) => row.post_id)) : cards.eq("user_id", person.id))
      .order("created_at", { ascending: false })
      .limit(60)
      .then((result) => {
        if (result.error) throw new Error(result.error.message);
        return hydratePosts(supabase, userId, result.data as PostRow[]);
      })
      .then((posts) => [...posts.filter((post) => post.pinned), ...posts.filter((post) => !post.pinned)]),
    supabase.rpc("get_streak", { person: person.id }),
    supabase.rpc("profile_stats", { p_person: person.id }),
  ]);
  const inside = [...catalogs.mine, ...catalogs.joined];
  const [shelf, { data: scores }, { data: filled }] = await Promise.all([
    getShelf(supabase, userId, inside.filter((catalog) => catalog.kind === "catalog")),
    supabase.rpc("guess_score", { person: person.id }),
    supabase.rpc("pages_filled", { p_people: [person.id] }),
  ]);
  const score = (scores as { correct: number; total: number }[] | null)?.[0];
  const pages = (filled as { filled: number }[] | null)?.[0]?.filled ?? 0;
  const streak = (streaks as Streak[] | null)?.[0];
  const friendship = block ? "blocked" : (friendships.get(person.id) ?? "none");

  const stats = numbers as { cards: number; friends: number | null; mutual: number; since: string | null } | null;
  const root = isMe ? "/me" : `/u/${encodeURIComponent(person.username)}`;
  const section = (["together", "catalogs"] as const).find((id) => id === show) ?? "cards";
  const sees = isMe || friendship === "friends" || friendship === "received";
  const facts = [
    stats && sees ? [stats.cards, stats.cards === 1 ? "card" : "cards"] : null,
    stats?.friends != null ? [stats.friends, stats.friends === 1 ? "regular" : "regulars"] : null,
    stats && !isMe && stats.mutual ? [stats.mutual, "in common"] : null,
    streak?.days ? [streak.days, "day streak"] : null,
    score?.total ? [`${score.correct}/${score.total}`, "predictions right"] : null,
  ].filter((fact): fact is [string | number, string] => fact !== null);

  return (
    <div className="mx-auto max-w-2xl pb-6 md:pt-4 lg:max-w-3xl">
      <header>
        <div className="relative h-28 border-b-2 border-tab bg-track md:h-44">
          {person.cover_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={person.cover_url} alt="" className="size-full object-cover" />
          ) : null}
        </div>
        <div className="px-3">
          <div className="flex items-end justify-between gap-3">
            <span className="relative -mt-9 rounded-full ring-4 ring-paper md:-mt-11">
              <Avatar person={person} size="lg" />
            </span>
            <div className="flex min-h-14 flex-wrap items-center justify-end gap-2 pt-3">
              {isMe ? (
                <Link href="/settings" className="btn btn-quiet">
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
              {isMe ? null : <PersonMenu person={person} name={name} friendship={friendship} quieted={Boolean(quieted)} />}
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
            <p className="mt-2 whitespace-pre-line break-words">{person.bio}</p>
          ) : isMe ? (
            <Link href="/settings" className="mt-2 block text-muted hover:underline">
              Add a line about yourself
            </Link>
          ) : null}
          {person.link ? (
            <a href={person.link} target="_blank" rel="noreferrer noopener nofollow ugc" className="mt-1.5 flex w-fit max-w-full items-center gap-1.5 hover:underline">
              <Icon name="link" className="size-4" />
              <span className="truncate">{person.link.replace(/^https:\/\/(www\.)?/, "").replace(/\/$/, "")}</span>
            </a>
          ) : null}
          {facts.length ? (
            <dl className="mt-4 flex flex-wrap gap-x-7 gap-y-2">
              {facts.map(([value, label]) => (
                <div key={label} className="flex flex-col-reverse">
                  <dt className="text-[12.5px] text-muted">{label}</dt>
                  <dd className="text-[22px] font-light leading-tight tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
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
            { href: `${root}?show=together`, label: isMe ? "With friends" : "Together", on: section === "together" },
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
                friendships={inside.filter((catalog) => catalog.kind === "friendship")}
              />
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
          <section aria-label="Cards with friends" className="mt-6">
            <h2 className="subtitle mb-2 px-3">{isMe ? "Cards you're on" : `Cards ${name.split(" ")[0]} is on`}</h2>
            {posts.length ? (
              <PostGrid posts={posts} />
            ) : (
              <p className="px-3 text-muted">
                {isMe ? "When a friend puts you on their card and you say yes, it shows up here." : "None yet."}
              </p>
            )}
          </section>
        </>
      ) : null}

      {section === "cards" ? (
        <section aria-label="Cards">
          {posts.length ? (
            <PostGrid posts={posts} />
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
