import type { Metadata } from "next";
import { Suspense } from "react";
import { Loading } from "@/app/components/Page";
import { ProfileView } from "@/app/components/ProfileView";

export const metadata: Metadata = { title: "You" };

export default function MePage({ searchParams }: PageProps<"/me">) {
  return (
    <Suspense fallback={<Loading />}>
      <Me searchParams={searchParams} />
    </Suspense>
  );
}

async function Me({ searchParams }: Pick<PageProps<"/me">, "searchParams">) {
  return <ProfileView show={(await searchParams).show} />;
}
