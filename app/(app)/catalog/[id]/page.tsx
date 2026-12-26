import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { Avatar } from "@/app/components/Avatar";
import { ConfirmButton, Invitation } from "@/app/components/CatalogForms";
import { Countdown } from "@/app/components/Countdown";
import { Icon } from "@/app/components/Icon";
import { Loading } from "@/app/components/Page";
import { PostList } from "@/app/components/PostCard";
import { PostTimestamp } from "@/app/components/PostTimestamp";
import { CATALOG_COLUMNS, isSealed } from "@/lib/catalog";
import { isUuid } from "@/lib/ids";
import { requireMember } from "@/lib/member";
import { displayName } from "@/lib/people";
import { hydratePosts, POST_COLUMNS, PROFILE_COLUMNS } from "@/lib/posts";
import type { Catalog, PostRow, Profile } from "@/types/database";

export default function CatalogPage({ params, searchParams }: PageProps<"/catalog/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      <CatalogView params={params} searchParams={searchParams} />
    </Suspense>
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
    <>
      <header className="mb-7 px-4 md:px-0">
        <div className={`flex border-b-[3px] ${sealed ? "border-ink" : "border-tab"}`}>
          <h1
            className={`max-w-full break-words rounded-t-xl px-4 py-1.5 text-3xl font-extrabold tracking-tight ${
              sealed ? "bg-ink text-white" : "bg-tab"
            }`}
          >
            {catalog.title}
          </h1>
        </div>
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
              ? `${joined.length + 1} people add to this`
              : `Kept by ${isOwner ? "you" : owner ? displayName(owner) : "a friend"}`}
            {catalog.is_private ? ". Only people invited can see it." : ""}
          </p>
        </div>
        {mine === "invited" ? (
          <Invitation catalogId={id} userId={userId} from={owner ? displayName(owner) : "A friend"} />
        ) : null}
        {canAdd ? (
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href={`/create?catalog=${id}`} className="btn btn-main">
              Add to it
            </Link>
            {isOwner ? (
              <Link href={`/catalog/${id}/manage`} className="btn btn-quiet">
                Invite and edit
              </Link>
            ) : null}
          </div>
        ) : null}
        {isOwner && refused ? (
          <p role="status" className="mt-3 text-alert">
            Some friends weren&apos;t invited. Adults can&apos;t share a catalog with someone under 18
            unless they&apos;re friends with each other.
          </p>
        ) : null}
      </header>

      {sealed ? (
        <section className="mb-8 flex flex-col items-center bg-ink px-6 py-12 text-center text-white md:rounded-lg">
          <Icon name="lock" className="size-12 text-tab" />
          <h2 className="mt-4 text-2xl font-extrabold">
            <Countdown opensAt={catalog.opens_at!} />
          </h2>
          <p className="mt-1">
            <PostTimestamp iso={catalog.opens_at!} />
          </p>
          {canAdd ? (
            <p className="mt-4">
              {count === 0
                ? "Nothing inside yet. Be the first."
                : `${count} ${count === 1 ? "post" : "posts"} waiting inside.`}
            </p>
          ) : null}
        </section>
      ) : null}

      {posts.length ? (
        <>
          {sealed ? (
            <h2 className="mb-5 px-4 text-lg font-bold md:px-0">What you&apos;ve added</h2>
          ) : null}
          <PostList posts={posts} />
        </>
      ) : sealed ? null : (
        <p className="px-4 text-muted md:px-0">Nothing here yet.</p>
      )}

      {mine === "joined" ? (
        <div className="mt-6 px-4 md:px-0">
          <ConfirmButton
            kind="leave"
            label="Leave catalog"
            question="Leave this catalog? What you've added stays in it unless you delete it."
            catalogId={id}
            userId={userId}
          />
        </div>
      ) : null}
    </>
  );
}
