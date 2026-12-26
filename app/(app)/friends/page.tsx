import type { Metadata } from "next";
import Form from "next/form";
import { Suspense } from "react";
import { Loading, PageTitle } from "@/app/components/Page";
import { PersonRow } from "@/app/components/PersonRow";
import { requireMember } from "@/lib/member";
import { getFriendships } from "@/lib/people";
import { PROFILE_COLUMNS } from "@/lib/posts";
import type { Friendship, Profile } from "@/types/database";

export const metadata: Metadata = { title: "Friends" };

export default function FriendsPage({ searchParams }: PageProps<"/friends">) {
  return (
    <>
      <PageTitle>Friends</PageTitle>
      <Suspense fallback={<Loading />}>
        <FriendsView searchParams={searchParams} />
      </Suspense>
    </>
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

  return (
    <div className="flex flex-col gap-8 px-4 md:px-0">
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
      <People title="Wants to be friends" people={group("received")} friendships={friendships} />
      <People
        title="Your friends"
        people={friends}
        friendships={friendships}
        empty="No friends yet. Search for someone you know. When they accept, you'll see each other's posts."
      />
      <People title="Waiting for an answer" people={group("sent")} friendships={friendships} />
    </div>
  );
}

function People({
  title,
  people,
  friendships,
  empty,
}: {
  title: string;
  people: Profile[];
  friendships: Map<string, Friendship>;
  empty?: string;
}) {
  if (!people.length && !empty) return null;
  return (
    <section>
      <h2 className="mb-3 text-lg font-bold">{title}</h2>
      {people.length ? (
        <ul className="flex flex-col gap-3">
          {people.map((person) => (
            <li key={person.id}>
              <PersonRow person={person} friendship={friendships.get(person.id) ?? "none"} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted">{empty}</p>
      )}
    </section>
  );
}
