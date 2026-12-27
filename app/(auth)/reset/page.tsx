import type { Metadata } from "next";
import { AuthCard } from "@/app/components/AuthCard";
import { AuthForm } from "@/app/components/AuthForm";

export const metadata: Metadata = { title: "New password" };

export default function Page() {
  return (
    <AuthCard title="New password" other={{ href: "/login", label: "Log in" }}>
      <AuthForm mode="reset" />
    </AuthCard>
  );
}
