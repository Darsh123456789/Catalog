import type { Metadata } from "next";
import { AuthCard } from "@/app/components/AuthCard";
import { AuthForm } from "@/app/components/AuthForm";

export const metadata: Metadata = { title: "Reset password" };

export default function Page() {
  return (
    <AuthCard title="Reset password" other={{ href: "/login", label: "Log in" }}>
      <p className="mb-5">Enter your email and we&apos;ll send you a link to choose a new password.</p>
      <AuthForm mode="forgot" />
    </AuthCard>
  );
}
