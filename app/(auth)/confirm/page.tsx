import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AuthCard } from "@/app/components/AuthCard";
import { ConfirmButton } from "@/app/components/ConfirmButton";

export const metadata: Metadata = { title: "Your link", robots: { index: false } };

/** Where the buttons in our emails lead. See supabase/emails. */
export default function Page({ searchParams }: PageProps<"/confirm">) {
  return (
    <AuthCard title="One last tap">
      <Suspense>
        <Confirm searchParams={searchParams} />
      </Suspense>
    </AuthCard>
  );
}

async function Confirm({ searchParams }: { searchParams: PageProps<"/confirm">["searchParams"] }) {
  const { token_hash: token, type } = await searchParams;
  if (typeof token !== "string" || !/^[\w-]{10,200}$/.test(token)) redirect("/login?link=expired");
  return <ConfirmButton token={token} reset={type === "recovery"} />;
}
