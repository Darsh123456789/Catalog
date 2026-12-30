import type { Metadata } from "next";
import { Suspense } from "react";
import AuthLayout from "@/app/(auth)/layout";
import { OpenLink } from "@/app/auth/email/OpenLink";
import { AuthCard } from "@/app/components/AuthCard";

export const metadata: Metadata = { title: "Your link", robots: { index: false } };

/** Where the links for a new email address and for an invitation lead. */
export default function Page({ searchParams }: PageProps<"/auth/email">) {
  return (
    <AuthLayout>
      <AuthCard title="One last tap">
        <Suspense>
          <Link searchParams={searchParams} />
        </Suspense>
      </AuthCard>
    </AuthLayout>
  );
}

async function Link({ searchParams }: Pick<PageProps<"/auth/email">, "searchParams">) {
  const { token_hash: token, type, code } = await searchParams;
  const good = typeof token === "string" && /^[\w-]{10,200}$/.test(token);
  return <OpenLink token={good ? token : null} invited={type === "invite"} done={typeof code === "string"} />;
}
