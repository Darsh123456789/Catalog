import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { FriendshipForm } from "@/app/components/FriendshipForm";
import { Loading, Narrow, PageTitle } from "@/app/components/Page";
import { requireMember } from "@/lib/member";
import { displayName, getFriends } from "@/lib/people";
import { PROFILE_COLUMNS } from "@/lib/posts";
import type { Profile } from "@/types/database";

export const metadata: Metadata = { title: "Friendship page" };

export default function NewFriendshipPage({ searchParams }: PageProps<"/friendship/new">) {
  return (
    <Narrow>
      <PageTitle note="A private page you keep together. Anyone on it can invite their own regulars, so people get to meet.">
        Start a friendship page
      </PageTitle>
      <Suspense fallback={<Loading as="form" />}>
        <Start searchParams={searchParams} />
      </Suspense>
    </Narrow>
  );
}

async function Start({ searchParams }: { searchParams: PageProps<"/friendship/new">["searchParams"] }) {
  const { with: chosen } = await searchParams;
  const { supabase, userId } = await requireMember();
  const [friends, { data: me }] = await Promise.all([
    getFriends(supabase, userId),
    supabase.from("profiles").select(PROFILE_COLUMNS).eq("id", userId).single(),
  ]);
  if (!friends.length) {
    return (
      <p className="px-3 md:px-0">
        <Link href="/friends" className="btn btn-main">
          Add a friend first
        </Link>
      </p>
    );
  }
  const first = (person: Profile) => displayName(person).split(" ")[0];
  const friend = friends.find((person) => person.id === chosen);
  return (
    <FriendshipForm
      friends={friends}
      chosen={friend?.id}
      title={friend && me ? `${first(friend)} and ${first(me as Profile)}` : ""}
    />
  );
}
