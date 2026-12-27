import type { Metadata } from "next";
import { Suspense } from "react";
import { Loading } from "@/app/components/Page";
import { ProfileView } from "@/app/components/ProfileView";

export const metadata: Metadata = { title: "You" };

export default function MePage() {
  return (
    <Suspense fallback={<Loading />}>
      <ProfileView />
    </Suspense>
  );
}
