import type { Metadata } from "next";
import Form from "next/form";
import { Suspense } from "react";
import { Loading, Narrow, PageTitle } from "@/app/components/Page";
import { PersonRow } from "@/app/components/PersonRow";
import { PostTimestamp } from "@/app/components/PostTimestamp";
import { requireMember, type Supabase } from "@/lib/member";
import { getFriendships } from "@/lib/people";
import { PROFILE_COLUMNS } from "@/lib/posts";
import type { Friendship, Profile } from "@/types/database";

export const metadata: Metadata = { title: "Regulars" };

export default function FriendsPage({ searchParams }: PageProps<"/friends">) {
  return (
    <Narrow>
      <PageTitle note="Friends who said yes. You see each other's cards.">Your regulars</PageTitle>
      <Suspense fallback={<Loading />}>
        <FriendsView searchParams={searchParams} />
      </Suspense>
    </Narrow>
  );
}

async function FriendsView({ searchParams }: { searchParams: PageProps<"/friends">["searchParams"] }) {
  const raw = (await searchParams).q;
  const typed = typeof raw === "string" ? raw.slice(0, 60) : "";
  // Keep only characters that can't change the meaning of the filter below.
  const term = typed.replace(/[^\p{L}\p{N}._ -]/gu, "").trim();
  const { supabase, userId } = await requireMember();
  const friendships = await getFriendships(supabase, userId);

  const [connected, found] = await Promise.all([
    supabase.from("profiles").select(PROFILE_COLUMNS).in("id", [...friendships.keys()]),
    term.length > 1
      ? supabase
          .from("profiles")
          .select(PROFILE_COLUMNS)
          .or(`username.ilike."%${term}%",full_name.ilike."%${term}%"`)
          .neq("id", userId)
          .order("username")
          .limit(20)
      : null,
  ]);
  if (connected.error || found?.error) throw new Error((connected.error ?? found?.error)!.message);
  const people = connected.data as Profile[];
  const group = (kind: Friendship) => people.filter((person) => friendships.get(person.id) === kind);
  const friends = group("friends");
  const activity = await getActivity(supabase, friends.map((friend) => friend.id));

  return (
    <div className="flex flex-col gap-7 px-3 md:px-0">
      <Form action="/friends" role="search" className="flex gap-2">
        <input
          type="search"
          name="q"
          key={typed}
          defaultValue={typed}
          aria-label="Search by name or username"
          placeholder="Search by name or username"
          className="field"
        />
        <button type="submit" className="btn btn-main">
          Search
        </button>
      </Form>
      {found ? (
        <People
          title="Search results"
          people={found.data as Profile[]}
          friendships={friendships}
          empty={`No one found for "${term}". Check the spelling, or ask for their username.`}
        />
      ) : null}
      <People title="Asked to be friends" people={group("received")} friendships={friendships} />
      <People
        title={friends.length ? undefined : "Nobody here yet"}
        people={friends}
        activity={activity}
        friendships={friendships}
        empty="Search for someone you know. When they accept, they're one of your regulars and you see each other's cards."
      />
      <People title="Waiting for an answer" people={group("sent")} friendships={friendships} />
    </div>
  );
}

function People({
  title,
  people,
  friendships,
  activity,
  empty,
}: {
  title?: string;
  people: Profile[];
  activity?: Map<string, { text: string; at: string }>;
  friendships: Map<string, Friendship>;
  empty?: string;
}) {
  if (!people.length && !empty) return null;
  return (
    <section>
      {title ? <h2 className="subtitle mb-1">{title}</h2> : <h2 className="sr-only">Regulars</h2>}
      {people.length ? (
        <ul className="flex flex-col">
          {people.map((person) => {
            const last = activity?.get(person.id);
            return (
              <li key={person.id}>
                <PersonRow
                  person={person}
                  friendship={friendships.get(person.id) ?? "none"}
                  note={
                    last ? (
                      <>
                        {last.text}, <PostTimestamp iso={last.at} />
                      </>
                    ) : undefined
                  }
                />
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-muted">{empty}</p>
      )}
    </section>
  );
}

/** What each friend shared last, from the newest cards you can see. */
async function getActivity(supabase: Supabase, ids: string[]) {
  const latest = new Map<string, { text: string; at: string }>();
  if (!ids.length) return latest;
  const { data: posts } = await supabase
    .from("posts")
    .select("id, user_id, image_url, created_at")
    .in("user_id", ids)
    .order("created_at", { ascending: false })
    .limit(300);
  const newest = (posts ?? []).filter(
    (post, i, all) => all.findIndex((other) => other.user_id === post.user_id) === i,
  );
  const newestIds = newest.map((post) => post.id);
  const [{ data: media }, { data: polls }] = await Promise.all([
    supabase.from("post_media").select("post_id").in("post_id", newestIds),
    supabase.from("poll_options").select("post_id").in("post_id", newestIds),
  ]);
  for (const post of newest) {
    const photos =
      (media ?? []).filter((item) => item.post_id === post.id).length || (post.image_url ? 1 : 0);
    const text = photos
      ? `Added ${photos === 1 ? "a photo" : `${photos} photos`}`
      : polls?.some((option) => option.post_id === post.id)
        ? "Asked for a show of hands"
        : "Wrote something";
    latest.set(post.user_id, { text, at: post.created_at });
  }
  return latest;
}
