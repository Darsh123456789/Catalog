import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { Avatar } from "@/app/components/Avatar";
import { BackLink } from "@/app/components/BackLink";
import { Invitation, LeaveButton } from "@/app/components/CatalogForms";
import { Countdown } from "@/app/components/Countdown";
import { Icon } from "@/app/components/Icon";
import { PersonRow } from "@/app/components/PersonRow";
import { Loading } from "@/app/components/Page";
import { PostList } from "@/app/components/PostCard";
import { PostTimestamp } from "@/app/components/PostTimestamp";
import { Tab } from "@/app/components/Tab";
import { CATALOG_COLUMNS, isSealed } from "@/lib/catalog";
import { isUuid } from "@/lib/ids";
import { requireMember } from "@/lib/member";
import { displayName, getFriendships } from "@/lib/people";
import { hydratePosts, POST_COLUMNS, PROFILE_COLUMNS } from "@/lib/posts";
import type { Catalog, PostRow, Profile } from "@/types/database";

export default function CatalogPage({ params, searchParams }: PageProps<"/catalog/[id]">) {
  return (
    <>
      <div className="mx-auto -mb-3 max-w-2xl md:pt-3">
        <BackLink />
      </div>
      <Suspense fallback={<Loading />}>
        <CatalogView params={params} searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function CatalogView({
  params,
  searchParams,
}: Pick<PageProps<"/catalog/[id]">, "params" | "searchParams">) {
  const { id } = await params;
  const { refused } = await searchParams;
  const { supabase, userId } = await requireMember();
  if (!isUuid(id)) notFound();
  const { data, error } = await supabase
    .from("catalogs")
    .select(CATALOG_COLUMNS)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) notFound();
  const catalog = data as Catalog;
  if (catalog.kind === "pass") redirect(`/pass/${id}`);
  const sealed = isSealed(catalog);

  const [members, postRows, waiting] = await Promise.all([
    supabase.from("catalog_members").select("user_id, status").eq("catalog_id", id).order("created_at"),
    supabase
      .from("posts")
      .select(POST_COLUMNS)
      .eq("catalog_id", id)
      .order("created_at", { ascending: false })
      .limit(60),
    sealed ? supabase.rpc("catalog_post_count", { cid: id }) : null,
  ]);
  if (members.error || postRows.error) throw new Error((members.error ?? postRows.error)!.message);

  const mine = members.data.find((member) => member.user_id === userId)?.status;
  const isOwner = catalog.user_id === userId;
  const friendship = catalog.kind === "friendship";
  const canAdd = isOwner || mine === "joined";
  const joined = members.data.filter((member) => member.status === "joined").map((m) => m.user_id);
  const { data: profiles } = await supabase
    .from("profiles")
    .select(PROFILE_COLUMNS)
    .in("id", [catalog.user_id, ...joined]);
  const people = new Map(((profiles ?? []) as Profile[]).map((person) => [person.id, person]));
  const owner = people.get(catalog.user_id);
  const contributors = [catalog.user_id, ...joined].flatMap((person) => people.get(person) ?? []);
  const posts = await hydratePosts(supabase, userId, postRows.data as PostRow[]);
  const count = (waiting?.data as number | null) ?? 0;

  return (
    <div data-accent={catalog.color ?? undefined}>
      <header className="mx-auto mb-3 max-w-2xl">
        <h1 className={`flex border-b-2 pl-2.5 pt-3 ${sealed ? "border-seal" : "border-tab"}`}>
          <Tab size="lg" tone={sealed ? "seal" : "tab"}>
            {catalog.title}
          </Tab>
        </h1>
        <div className="px-3">
        {/* The tab cuts a long name short. A screen reader already has all of it from the heading. */}
        {catalog.title.length > 22 ? (
          <p aria-hidden="true" className="subtitle mt-3 break-words">
            {catalog.title}
          </p>
        ) : null}
        {catalog.description ? (
          <p className="mt-3 whitespace-pre-line break-words">{catalog.description}</p>
        ) : null}
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-3">
          <ul className="flex -space-x-2">
            {contributors.slice(0, 8).map((person) => (
              <li key={person.id}>
                <Link
                  href={`/u/${person.username}`}
                  aria-label={displayName(person)}
                  className="block rounded-full ring-2 ring-paper"
                >
                  <Avatar person={person} />
                </Link>
              </li>
            ))}
          </ul>
          <p className="min-w-0 flex-1 text-muted">
            {joined.length
              ? `${joined.length + 1} people add to this.`
              : `Kept by ${isOwner ? "you" : owner ? displayName(owner) : "someone"}.`}
            {friendship ? " A friendship page." : ""}
            {catalog.is_private ? " Only people invited can see it." : ""}
          </p>
        </div>
        {mine === "invited" ? (
          <Invitation catalogId={id} userId={userId} from={owner ? displayName(owner) : "Someone"} />
        ) : null}
        {canAdd ? (
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href={`/create?catalog=${id}`} className="btn btn-main">
              Post to this
            </Link>
            {isOwner || friendship ? (
              <Link href={`/catalog/${id}/manage`} className="btn btn-quiet">
                {isOwner ? "Invite and edit" : "Invite regulars"}
              </Link>
            ) : null}
          </div>
        ) : null}
        {isOwner && refused ? (
          <p role="status" className="mt-3 text-alert">
            Some people weren&apos;t invited. Adults can&apos;t share a catalog with someone under 18
            unless they&apos;ve added each other.
          </p>
        ) : null}
        </div>
      </header>

      {sealed ? (
        <section className="mx-auto mb-6 flex max-w-2xl flex-col items-center bg-seal px-6 py-14 text-center text-white">
          <Icon name="lock" className="size-12 text-tab" />
          <h2 className="title mt-4">
            <Countdown opensAt={catalog.opens_at!} />
          </h2>
          <p className="mt-1">
            <PostTimestamp iso={catalog.opens_at!} style="full" />
          </p>
          {canAdd ? (
            <p className="mt-4">
              {count === 0
                ? "Nothing inside yet. Be the first."
                : `${count} ${count === 1 ? "card" : "cards"} waiting inside.`}
            </p>
          ) : null}
        </section>
      ) : null}

      {friendship && canAdd ? (
        <NewFaces people={contributors.filter((person) => person.id !== userId)} />
      ) : null}

      {posts.length ? (
        <>
          {sealed ? (
            <h2 className="subtitle mx-auto max-w-2xl px-3">What you&apos;ve added</h2>
          ) : null}
          <PostList posts={posts} />
        </>
      ) : sealed ? null : (
        <p className="mx-auto max-w-2xl px-3 text-muted">Nothing here yet.</p>
      )}

      {mine === "joined" ? (
        <div className="mx-auto mt-6 max-w-2xl px-3">
          <LeaveButton
            label="Leave"
            question="Leave this one? What you've added stays in it unless you delete it."
            catalogId={id}
            userId={userId}
          />
        </div>
      ) : null}
    </div>
  );
}

/** People on a friendship page whom you aren't friends with yet. */
async function NewFaces({ people }: { people: Profile[] }) {
  const { supabase, userId } = await requireMember();
  const friendships = await getFriendships(supabase, userId);
  const strangers = people.filter((person) => friendships.get(person.id) !== "friends");
  if (!strangers.length) return null;
  return (
    <section className="mx-auto mb-4 max-w-2xl px-3">
      <h2 className="subtitle">New faces here</h2>
      <ul className="lg:grid lg:grid-cols-2 lg:gap-x-6">
        {strangers.map((person) => (
          <li key={person.id}>
            <PersonRow person={person} friendship={friendships.get(person.id) ?? "none"} />
          </li>
        ))}
      </ul>
    </section>
  );
}
