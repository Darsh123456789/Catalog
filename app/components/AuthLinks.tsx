"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { signOut } from "@/app/actions/auth";
import { createClient } from "@/utils/supabase/client";

export function AuthLinks() {
  const [loggedIn, setLoggedIn] = useState<boolean | null>(null);

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getUser().then(({ data }) => {
      setLoggedIn(Boolean(data.user));
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setLoggedIn(Boolean(session?.user));
    });

    return () => subscription.unsubscribe();
  }, []);

  if (loggedIn === null) {
    return <span className="h-4 w-16" />;
  }

  if (!loggedIn) {
    return (
      <div className="flex items-center gap-4">
        <Link href="/login" className="hover:text-stone-900">
          Log in
        </Link>
        <Link
          href="/signup"
          className="rounded-full bg-stone-900 px-3 py-1 text-stone-50 hover:bg-stone-700"
        >
          Sign up
        </Link>
      </div>
    );
  }

  return (
    <form action={signOut}>
      <button type="submit" className="hover:text-stone-900">
        Sign out
      </button>
    </form>
  );
}