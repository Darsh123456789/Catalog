import type { Metadata } from "next";
import { AuthCard } from "@/app/components/AuthCard";
import { AuthForm } from "@/app/components/AuthForm";

export const metadata: Metadata = { title: "Sign up" };

export default function Page() {
  return (
    <AuthCard title="Sign up" other={{ href: "/login", label: "Log in" }}>
      <AuthForm mode="signup" />
    </AuthCard>
  );
}
