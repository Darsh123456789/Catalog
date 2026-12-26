import type { Metadata } from "next";
import { AuthForm } from "@/app/components/AuthForm";

export const metadata: Metadata = { title: "Create your account" };

export default function Page() {
  return (
    <>
      <h1 className="mb-5 text-2xl font-bold">Create your account</h1>
      <AuthForm mode="signup" />
    </>
  );
}
