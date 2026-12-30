import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthCard } from "@/app/components/AuthCard";
import { AuthForm } from "@/app/components/AuthForm";

export const metadata: Metadata = { title: "Log in" };

export default function Page({ searchParams }: PageProps<"/login">) {
  return (
    <AuthCard title="Log in" other={{ href: "/signup", label: "Sign up" }}>
      <Suspense>
        <LinkNote searchParams={searchParams} />
      </Suspense>
      <AuthForm mode="login" />
    </AuthCard>
  );
}

async function LinkNote({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const { link } = await searchParams;
  if (link === "closed") return <p className="mb-5 bg-wash px-3 py-3">This account is closed.</p>;
  if (link !== "expired") return null;
  return (
    <p className="mb-5 bg-wash px-3 py-3">
      That link didn&apos;t work here. If you were confirming your email, try logging in. If you were
      resetting your password, ask for a new link.
    </p>
  );
}
