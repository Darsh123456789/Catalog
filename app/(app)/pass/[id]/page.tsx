import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Avatar } from "@/app/components/Avatar";
import { Icon } from "@/app/components/Icon";
import { Loading } from "@/app/components/Page";
import { DeclineButton, RepassForm, TurnForm } from "@/app/components/PassForms";
import { PostList } from "@/app/components/PostCard";
import { TimeLeft } from "@/app/components/TimeLeft";
import { isUuid } from "@/lib/ids";
import { requireMember } from "@/lib/member";
import { isLate, yourMove } from "@/lib/passes";
import { displayName, getFriends } from "@/lib/people";
import { hydratePosts, POST_COLUMNS, PROFILE_COLUMNS } from "@/lib/posts";
import type { Pass, PostRow, Profile } from "@/types/database";

export default function PassPage({ params }: PageProps<"/pass/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      <PassView params={params} />
    </Suspense>
  );
}

async function PassView({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, userId } = await requireMember();
  if (!isUuid(id)) notFound();
  const [{ data: passRow, error }, { data: catalog }, { data: rows, error: postsError }, friends] =
    await Promise.all([
      supabase
        .from("passes")
        .select("catalog_id, holder_id, last_id, due_at, finished")
        .eq("catalog_id", id)
        .maybeSingle(),
      supabase.from("catalogs").select("title").eq("id", id).maybeSingle(),
      supabase.from("posts").select(POST_COLUMNS).eq("catalog_id", id).order("created_at"),
      getFriends(supabase, userId),
    ]);
  if (error || postsError) throw new Error((error ?? postsError)!.message);
  if (!passRow || !catalog) notFound();
  const pass = passRow as Pass;

  const [posts, { data: people }] = await Promise.all([
    hydratePosts(supabase, userId, rows as PostRow[]),
    supabase
      .from("profiles")
      .select(PROFILE_COLUMNS)
      .in("id", [pass.holder_id, pass.last_id].filter((person) => person !== null)),
  ]);
  const find = (person: string | null) =>
    ((people ?? []) as Profile[]).find((profile) => profile.id === person);
  const holder = find(pass.holder_id);
  const holderName = holder ? displayName(holder) : "Someone";
  const from = find(pass.last_id);
  const move = yourMove(pass, userId);
  const late = isLate(pass);

  return (
    <>
      <header className="mx-auto max-w-2xl px-3 pb-4 pt-4 lg:max-w-[1280px]">
        <h1 className="title flex items-start gap-3 break-words">
          <Icon name="camera" className="mt-0.5 size-7 lg:size-9" />
          {catalog.title}
        </h1>
      </header>

      {move === "photo" ? (
        <section className="mx-auto mb-8 max-w-2xl px-3">
          <h2 className="subtitle">It&apos;s your turn</h2>
          <p className="mb-4">
            {from ? displayName(from) : "A friend"} passed you the camera.{" "}
            <TimeLeft until={pass.due_at} />
            {posts.length ? "" : " Add your photo to see what's here so far."}
          </p>
          <TurnForm userId={userId} friends={friends} passId={id} />
          <DeclineButton passId={id} />
        </section>
      ) : move === "repass" ? (
        <section className="mx-auto mb-8 max-w-2xl px-3">
          <h2 className="subtitle">
            {pass.holder_id ? `${holderName} ran out of time` : "The camera came back to you"}
          </h2>
          <p className="mb-4">Pass it to someone else, or call it finished.</p>
          <RepassForm passId={id} friends={friends} />
        </section>
      ) : (
        <div className="mx-auto mb-3 flex max-w-2xl items-center gap-3 border-y border-line px-3 py-3 lg:max-w-[1280px]">
          {holder && !pass.finished && !late ? <Avatar person={holder} /> : null}
          <p>
            {pass.finished ? (
              `Finished, with ${posts.length} ${posts.length === 1 ? "photo" : "photos"}.`
            ) : late || !pass.holder_id ? (
              "Between people right now."
            ) : (
              <>
                <strong>{holderName}</strong> has the camera. <TimeLeft until={pass.due_at} />
              </>
            )}
          </p>
        </div>
      )}
      {posts.length ? <PostList posts={posts} /> : null}
    </>
  );
}
