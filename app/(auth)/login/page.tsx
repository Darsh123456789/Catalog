import type { Metadata } from "next";
import { AuthForm } from "@/app/components/AuthForm";

export const metadata: Metadata = { title: "Log in" };

export default function Page() {
  return (
    <>
      <h1 className="subtitle mb-5">Log in</h1>
      <AuthForm mode="login" />
    </>
  );
}
