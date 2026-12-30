"use client";

import { createClient as createPlainClient, type AuthError } from "@supabase/supabase-js";
import Link from "next/link";
import { useState, useSyncExternalStore, useTransition } from "react";
import { createClient } from "@/utils/supabase/client";

type State = "waiting" | "offline" | "half" | "changed" | "expired" | "busy";

/** A link that never reached Supabase still works, so it isn't called expired. */
const whyNot = (error: AuthError): State => (error.status && error.status < 500 ? "expired" : "offline");
const never = () => () => {};

/**
 * Confirms a new email address. Supabase logs in whoever opens the link, so this happens
 * off to the side and is thrown away again. Otherwise someone could send you their own
 * link, and you'd be posting into their account without noticing.
 */
async function confirmEmail(token: string): Promise<State> {
  const aside = createPlainClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "catalog-link" },
  });
  const { data, error } = await aside.auth.verifyOtp({ token_hash: token, type: "email_change" });
  if (error) return whyNot(error);
  // When the old address has to agree too, the first of the two links logs nobody in.
  if (!data.session) return "half";
  await aside.auth.signOut({ scope: "local" });
  // If it's your own account that's open here, it learns its new email right away.
  const { auth } = createClient();
  const { data: here } = await auth.getSession();
  if (here.session && here.session.user.id === data.user?.id) await auth.refreshSession();
  return "changed";
}

/** An invitation makes the account but no password, so choosing one comes next. */
async function acceptInvitation(token: string): Promise<State> {
  const { auth } = createClient();
  if ((await auth.getSession()).data.session) return "busy";
  const { error } = await auth.verifyOtp({ token_hash: token, type: "invite" });
  if (error) return whyNot(error);
  location.replace("/reset");
  return "waiting";
}

export function OpenLink({ token, invited, done }: { token: string | null; invited: boolean; done: boolean }) {
  const [told, setState] = useState<State>(token ? "waiting" : done ? "changed" : "expired");
  // Supabase's own link comes back here after the first of two, with only a message to show for it.
  const first = useSyncExternalStore(never, () => location.hash.includes("message="), () => false);
  const state = !token && first ? "half" : told;
  const [pending, start] = useTransition();

  if (state === "waiting" || state === "offline") {
    return (
      <>
        <p className="mb-4">{invited ? "Next you'll choose a password, and then you're in." : "This confirms the change of email on your account."}</p>
        {state === "offline" && !pending ? (
          <p role="alert" className="mb-4 text-alert">
            That didn&apos;t go through. Check your connection and try again.
          </p>
        ) : null}
        <button
          type="button"
          disabled={pending}
          className="btn btn-main min-h-12 w-full"
          onClick={() => start(async () => setState(await (invited ? acceptInvitation(token!) : confirmEmail(token!)).catch(() => "offline" as const)))}
        >
          {pending ? "One moment…" : invited ? "Come in" : "Confirm"}
        </button>
      </>
    );
  }
  const [words, to, button] = {
    half: ["That's one of two. Now open the link we sent to your other address, and it's done.", "/", "Go to Catalogs"],
    changed: ["Your email is changed. Use the new one from now on when you log in.", "/", "Go to Catalogs"],
    expired: invited
      ? ["That invitation has expired or was already used. Ask for another one.", "/login", "Go to log in"]
      : ["That link has expired or was already used. You can send a new one from Settings.", "/settings#account", "Go to Settings"],
    busy: ["You're already logged in on this device. Sign out first if this invitation is for another account.", "/", "Go to Catalogs"],
  }[state];
  return (
    <div role="status">
      <p className="mb-4">{words}</p>
      <Link href={to} className="btn btn-main">
        {button}
      </Link>
    </div>
  );
}
