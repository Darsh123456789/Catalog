import type { Metadata } from "next";
import { Suspense } from "react";
import { ProfileShape } from "@/app/(app)/u/[username]/loading";
import { ProfileView } from "@/app/components/ProfileView";

export const metadata: Metadata = { title: "You" };

export default function MePage({ searchParams }: PageProps<"/me">) {
  return (
    <Suspense fallback={<ProfileShape mine />}>
      <Me searchParams={searchParams} />
    </Suspense>
  );
}

async function Me({ searchParams }: Pick<PageProps<"/me">, "searchParams">) {
  return <ProfileView show={(await searchParams).show} />;
}
