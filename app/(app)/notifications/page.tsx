import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Avatar } from "@/app/components/Avatar";
import { Icon } from "@/app/components/Icon";
import { MarkRead } from "@/app/components/MarkRead";
import { Loading, Narrow, PageTitle } from "@/app/components/Page";
import { PostTimestamp } from "@/app/components/PostTimestamp";
import { requireMember } from "@/lib/member";
import { monthIn } from "@/lib/months";
import { displayName } from "@/lib/people";
import { PROFILE_COLUMNS } from "@/lib/posts";
import type { NotificationKind, Profile } from "@/types/database";

export const metadata: Metadata = { title: "Notifications" };

export default function NotificationsPage() {
  return (
    <Narrow>
      <PageTitle>Notifications</PageTitle>
      <Suspense fallback={<Loading />}>
        <Notifications />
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
};

const sentences: Record<NotificationKind, (who: string, catalog: string) => string> = {
  request: (who) => `${who} wants to be friends`,
  accepted: (who) => `${who} is one of your regulars now`,
  post: (who) => `${who} shared a new card`,
  like: (who) => `${who} nodded at your card`,
  comment: (who) => `${who} left a note on your card`,
  invite: (who, catalog) => `${who} invited you to ${catalog}`,
  joined: (who, catalog) => `${who} joined ${catalog}`,
  catalog_post: (who, catalog) => `${who} added to ${catalog}`,
  turn: (who, catalog) => `${who} passed you the camera for ${catalog}. You have 24 hours`,
  turn_missed: (who, catalog) => `${who} missed their turn in ${catalog}. Pass it to someone else?`,
  turn_declined: (who, catalog) => `${who} can't take the camera for ${catalog}. Pass it to someone else?`,
  page: (who) => `${who} filled one of your Missing Pages`,
  issue: () => "Your monthly issue is here",
  resolved: (who) => `${who} settled a prediction you voted on`,
  opened: (_, catalog) => `${catalog} is open. Go look!`,
};

async function Notifications() {
  const { supabase, settings } = await requireMember();
  const { data, error } = await supabase
    .from("notifications")
    .select("id, actor_id, kind, post_id, catalog_id, created_at, read_at")
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) throw new Error(error.message);
  const rows = data as Row[];
  if (!rows.length) {
    return (
      <p className="px-3 text-muted md:px-0">
        Nothing yet. Friend requests, nods, notes and catalog news show up here.
      </p>
    );
  }
  const [{ data: profiles }, { data: catalogs }] = await Promise.all([
    supabase
      .from("profiles")
      .select(PROFILE_COLUMNS)
      .in("id", [...new Set(rows.flatMap((row) => row.actor_id ?? []))]),
    supabase
      .from("catalogs")
      .select("id, title")
      .in("id", [...new Set(rows.flatMap((row) => row.catalog_id ?? []))]),
  ]);
  const people = new Map(((profiles ?? []) as Profile[]).map((person) => [person.id, person]));
  const titles = new Map((catalogs ?? []).map((c) => [c.id as string, c.title as string]));

  return (
    <>
      {rows.some((row) => !row.read_at) ? <MarkRead /> : null}
      <ul className="divide-y divide-line">
        {rows.map((row) => {
          const actor = row.actor_id ? people.get(row.actor_id) : undefined;
          const href =
            row.kind === "request"
              ? "/friends"
              : row.kind === "page"
                ? "/pages"
                : row.kind === "issue"
                  ? `/issue/${monthIn(settings!.time_zone, -1, new Date(row.created_at))}`
              : row.post_id
                ? `/post/${row.post_id}`
                : row.catalog_id
                  ? `/catalog/${row.catalog_id}`
                  : actor
                    ? `/u/${actor.username}`
                    : "/friends";
          return (
            <li key={row.id}>
              <Link href={href} className="flex items-center gap-3 px-3 py-3 hover:bg-wash md:px-0">
                {actor ? (
                  <Avatar person={actor} />
                ) : (
                  <span className="grid size-[30px] shrink-0 place-items-center rounded-full bg-tab text-on-tab lg:size-8">
                    <Icon name={row.kind === "opened" ? "lock" : row.kind === "issue" ? "issue" : "bell"} className="size-4" />
                  </span>
                )}
                <span className="min-w-0 flex-1 leading-snug">
                  <span className={`block break-words ${row.read_at ? "" : "font-medium"}`}>
                    {sentences[row.kind](
                      actor ? displayName(actor) : "Someone",
                      (row.catalog_id && titles.get(row.catalog_id)) || "a catalog",
                    )}
                  </span>
                  <span className="text-muted">
                    <PostTimestamp iso={row.created_at} />
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}
