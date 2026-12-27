import type { Metadata } from "next";
import { AuthForm } from "@/app/components/AuthForm";

export const metadata: Metadata = { title: "Create your account" };

export default function Page() {
  return (
    <>
      <h1 className="subtitle mb-5">Create your account</h1>
      <AuthForm mode="signup" />
    </>
  );
}
