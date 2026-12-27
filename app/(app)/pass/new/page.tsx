import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Loading, Narrow, PageTitle } from "@/app/components/Page";
import { TurnForm } from "@/app/components/PassForms";
import { requireMember } from "@/lib/member";
import { getFriends } from "@/lib/people";

export const metadata: Metadata = { title: "Pass the Camera" };

export default function NewPassPage() {
  return (
    <Narrow>
      <PageTitle>Pass the Camera</PageTitle>
      <Suspense fallback={<Loading />}>
        <Start />
      </Suspense>
    </Narrow>
  );
}

async function Start() {
  const { supabase, userId } = await requireMember();
  const friends = await getFriends(supabase, userId);
  return (
    <div className="px-3 md:px-0">
      <p className="mb-5">
        Take the first photo, then pick who goes next. They have 24 hours, and nobody sees the photos
        until they&apos;ve added their own.
      </p>
      {friends.length ? (
        <TurnForm userId={userId} friends={friends} />
      ) : (
        <Link href="/friends" className="btn btn-main">
          Add a friend first
        </Link>
      )}
    </div>
  );
}
