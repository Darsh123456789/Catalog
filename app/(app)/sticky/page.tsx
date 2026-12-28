import type { Metadata } from "next";
import { Suspense } from "react";
import { Loading, Narrow, PageTitle } from "@/app/components/Page";
import { StickyForm } from "@/app/components/StickyForm";
import { requireMember } from "@/lib/member";

export const metadata: Metadata = { title: "New sticky" };

export default function StickyPage() {
  return (
    <Narrow>
      <PageTitle>New sticky</PageTitle>
      <Suspense fallback={<Loading />}>
        <Form />
      </Suspense>
    </Narrow>
  );
}

async function Form() {
  const { userId } = await requireMember();
  return <StickyForm userId={userId} />;
}
