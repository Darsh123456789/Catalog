"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { openEmailLink } from "@/lib/auth";

export function ConfirmButton({ token, reset }: { token: string; reset: boolean }) {
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  if (error) {
    return (
      <>
        <p role="alert" className="mb-4">
          {error}
        </p>
        <Link href={reset ? "/forgot" : "/login"} className="btn btn-main">
          {reset ? "Get a new link" : "Go to log in"}
        </Link>
      </>
    );
  }
  return (
    <button
      type="button"
      disabled={pending}
      className="btn btn-main min-h-12 w-full"
      onClick={() => start(async () => setError((await openEmailLink(token, reset)) ?? undefined))}
    >
      {pending ? "One moment…" : reset ? "Choose a new password" : "Confirm and come in"}
    </button>
  );
}
