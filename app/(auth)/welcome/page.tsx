import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AuthCard } from "@/app/components/AuthCard";
import { WelcomeForm } from "@/app/components/WelcomeForm";
import { requireMember } from "@/lib/member";

export const metadata: Metadata = { title: "Welcome" };

export default function WelcomePage() {
  return (
    <AuthCard title="About you">
      <Suspense>
        <Welcome />
      </Suspense>
    </AuthCard>
  );
}

async function Welcome() {
  const { supabase, userId, settings } = await requireMember({ allowNew: true });
  if (settings) redirect("/");
  const { data } = await supabase.from("profiles").select("full_name").eq("id", userId).maybeSingle();
  return <WelcomeForm name={data?.full_name ?? ""} />;
}
