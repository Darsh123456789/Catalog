import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Avatar } from "@/app/components/Avatar";
import { Icon } from "@/app/components/Icon";
import { MarkRead } from "@/app/components/MarkRead";
import { Loading, Narrow, PageTitle } from "@/app/components/Page";
import { PostTimestamp } from "@/app/components/PostTimestamp";
import { PushAsk } from "@/app/components/PushSwitch";
import { ReactionIcon } from "@/app/components/ReactionIcon";
import { Pills } from "@/app/components/Pills";
import { startMember } from "@/lib/member";
import { GROUPS, newsHref, newsLine, newsLook, type Group } from "@/lib/news";
import { displayName } from "@/lib/people";
import { getSortCards, PROFILE_COLUMNS } from "@/lib/posts";
import { REACTIONS, type ReactionKind } from "@/lib/reactions";
import type { NotificationKind, Profile } from "@/types/database";

export const metadata: Metadata = { title: "Notifications" };

export default function NotificationsPage({ searchParams }: PageProps<"/notifications">) {
  return (
    <Narrow>
      <PageTitle>Notifications</PageTitle>
      <PushAsk />
      <Suspense fallback={<Loading as="rows" />}>
        <Notifications searchParams={searchParams} />
      </Suspense>
    </Narrow>
  );
}

type Row = {
  id: string;
  actor_id: string | null;
  kind: NotificationKind;
  post_id: string | null;
  catalog_id: string | null;
  created_at: string;
  read_at: string | null;
  detail: string | null;
};

const kindsIn = (group: Group) =>
  (
    [
      "post", "catalog_post", "issue", "like", "note_like", "comment", "reply", "request", "added", "accepted",
      "with", "invite", "joined", "opened", "returned", "turn", "turn_missed", "turn_declined", "page", "resolved",
      "report", "looked", "taken_down", "put_back",
    ] as NotificationKind[]
  ).filter((kind) => newsLook(kind).group === group);

async function Notifications({ searchParams }: Pick<PageProps<"/notifications">, "searchParams">) {
  const { show } = await searchParams;
  const group = typeof show === "string" && show in GROUPS ? (show as Group) : null;
  const { supabase, userId, ready } = await startMember();
  let query = supabase
    .from("notifications")
    .select("id, actor_id, kind, post_id, catalog_id, created_at, read_at, detail");
  if (group) query = query.in("kind", kindsIn(group));
  const [{ data, error }, { settings }] = await Promise.all([
    query.order("created_at", { ascending: false }).limit(60),
    ready,
  ]);
  if (error) throw new Error(error.message);
  const rows = data as Row[];
  const ids = (key: "actor_id" | "catalog_id" | "post_id") => [...new Set(rows.flatMap((row) => row[key] ?? []))];
  const [{ data: profiles }, { data: catalogs }, { data: posts }] = await Promise.all([
    supabase.from("profiles").select(PROFILE_COLUMNS).in("id", ids("actor_id")),
    supabase.from("catalogs").select("id, title").in("id", ids("catalog_id")),
    supabase.from("posts").select("id, caption").in("id", ids("post_id")),
  ]);
  const people = new Map(((profiles ?? []) as Profile[]).map((person) => [person.id, person]));
  const titles = new Map((catalogs ?? []).map((c) => [c.id as string, c.title as string]));
  const cards = new Map((await getSortCards(supabase, userId, posts ?? [])).map((card) => [card.id, card]));
  const isNew = rows.filter((row) => !row.read_at);
  const seen = rows.filter((row) => row.read_at);

  const list = (items: Row[]) => (
    <ul>
      {items.map((row) => {
        const actor = row.actor_id ? people.get(row.actor_id) : undefined;
        const card = row.post_id ? cards.get(row.post_id) : undefined;
        const look = newsLook(row.kind);
        const reaction = row.kind === "note_like" ? "love" : row.detail && row.detail in REACTIONS ? (row.detail as ReactionKind) : null;
        const href = newsHref({
          kind: row.kind,
          postId: row.post_id,
          catalogId: row.catalog_id,
          username: actor?.username,
          at: row.created_at,
          timeZone: settings!.time_zone,
        });
        return (
          <li key={row.id}>
            <Link href={href} className={`flex items-center gap-3 border-b border-line px-3 py-3 hover:bg-wash ${row.read_at ? "" : "bg-wash"}`}>
              <span className="relative block shrink-0">
                {actor ? (
                  <Avatar person={actor} size="md" />
                ) : (
                  <span className={`grid size-[42px] place-items-center rounded-full ${look.tone}`}>
                    <Icon name={look.icon} className="size-5" />
                  </span>
                )}
                {actor ? (
                  <span className={`absolute -bottom-1 -right-1.5 grid size-6 place-items-center rounded-full border-2 border-paper ${look.tone}`}>
                    {look.group === "reactions" && reaction ? (
                      <ReactionIcon kind={reaction} className="size-3.5 [--tab:transparent]" />
                    ) : (
                      <Icon name={look.icon} className="size-3" />
                    )}
                  </span>
                ) : null}
              </span>
              <span className="min-w-0 flex-1 leading-snug">
                <span className="line-clamp-3 break-words">
                  {newsLine(row.kind, {
                    who: actor ? displayName(actor) : "Someone",
                    catalog: (row.catalog_id && titles.get(row.catalog_id)) || "a catalog",
                    detail: row.detail,
                  })}
                </span>
                <span className="text-[12.5px] text-muted">
                  <PostTimestamp iso={row.created_at} />
                </span>
              </span>
              {card?.photo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={card.photo} alt="" loading="lazy" className="h-[52px] w-[42px] shrink-0 bg-wash object-cover" />
              ) : null}
            </Link>
          </li>
        );
      })}
    </ul>
  );

  return (
    <>
      <Pills
        label="Kinds of notifications"
        items={[
          { href: "/notifications", label: "All", on: !group },
          ...Object.entries(GROUPS).map(([id, label]) => ({ href: `/notifications?show=${id}`, label, on: group === id })),
        ]}
      />
      {rows.some((row) => !row.read_at) ? <MarkRead /> : null}
      {rows.length ? null : (
        <p className="px-3 text-muted md:px-0">
          {group ? "Nothing here yet." : "Nothing yet. Reactions, notes, new cards and people adding you show up here."}
        </p>
      )}
      {isNew.length ? (
        <section className="mb-5">
          <h2 className="subtitle px-3 pb-1.5 md:px-0">New</h2>
          {list(isNew)}
        </section>
      ) : null}
      {seen.length ? (
        <section>
          <h2 className={isNew.length ? "subtitle px-3 pb-1.5 md:px-0" : "sr-only"}>Earlier</h2>
          {list(seen)}
        </section>
      ) : null}
    </>
  );
}
