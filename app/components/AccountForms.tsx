"use client";

import { useActionState, useState, useTransition } from "react";
import { PasswordField } from "@/app/components/PasswordField";
import { changePassword, provePassword, type AuthState } from "@/lib/auth";
import { keepValues } from "@/lib/forms";
import { dropPhotos } from "@/lib/keep";
import { turnOffPush } from "@/lib/push";
import { createClient } from "@/utils/supabase/client";

const start: AuthState = { error: null, message: null };

function Current() {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="font-medium">Current password</span>
      <input name="current" type="password" required autoComplete="current-password" className="field" />
    </label>
  );
}

export function PasswordForm() {
  const [state, action, pending] = useActionState(changePassword, start);
  const [open, setOpen] = useState(false);
  if (state.message) return <p role="status">{state.message}</p>;
  if (!open) {
    return (
      <button type="button" className="btn btn-quiet" onClick={() => setOpen(true)}>
        Change password
      </button>
    );
  }
  return (
    <form action={action} onSubmit={keepValues(action)} className="flex flex-col gap-4">
      <Current />
      <PasswordField label="New password" isNew />
      {state.error ? (
        <p role="alert" className="text-alert">
          {state.error}
        </p>
      ) : null}
      <button type="submit" disabled={pending} className="btn btn-main self-start">
        Save password
      </button>
    </form>
  );
}

export function SignOutOthers() {
  const [said, setSaid] = useState<string>();
  const [pending, run] = useTransition();
  if (said) return <p role="status">{said}</p>;
  return (
    <button
      type="button"
      disabled={pending}
      className="btn btn-quiet"
      onClick={() =>
        run(async () => {
          const { error } = await createClient().auth.signOut({ scope: "others" });
          setSaid(error ? "That didn't work. Try again later." : "Every other phone and computer is signed out.");
        })
      }
    >
      Sign out everywhere else
    </button>
  );
}

/** Storage has to be emptied file by file before the account can go. */
async function deleteFiles() {
  const supabase = createClient();
  const { data } = await supabase.auth.getSession();
  const me = data.session?.user.id;
  if (!me) throw new Error("signed out");
  for (const name of ["post-media", "avatars", "voice", "videos", "post-images"]) {
    const bucket = supabase.storage.from(name);
    for (;;) {
      const { data: files, error } = await bucket.list(me, { limit: 100 });
      if (error) throw error;
      if (!files.length) break;
      const { data: gone, error: failed } = await bucket.remove(files.map((file) => `${me}/${file.name}`));
      if (failed) throw failed;
      if (!gone.length) break;
    }
  }
}

export function DeleteAccount() {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, run] = useTransition();
  if (!open) {
    return (
      <button type="button" className="btn btn-quiet text-alert" onClick={() => setOpen(true)}>
        Delete my account
      </button>
    );
  }
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const password = String(new FormData(event.currentTarget).get("current") ?? "");
        run(async () => {
          const problem = await provePassword(password);
          if (problem) return setError(problem);
          try {
            await Promise.all([turnOffPush(), dropPhotos()]).catch(() => {});
            await deleteFiles();
            const supabase = createClient();
            const { error: failed } = await supabase.rpc("delete_account");
            if (failed) throw failed;
            await supabase.auth.signOut({ scope: "local" });
            location.replace("/login");
          } catch {
            setError("Something didn't get deleted. Check your connection and try again.");
          }
        });
      }}
    >
      <p>
        Your cards, photos, notes, slips and friendships will be deleted for good, for you and for
        everyone who can see them. There&apos;s no way to get them back.
      </p>
      <Current />
      {error ? (
        <p role="alert" className="text-alert">
          {error}
        </p>
      ) : null}
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className="btn bg-alert text-paper">
          {pending ? "Deleting…" : "Delete everything"}
        </button>
        <button type="button" className="btn btn-quiet" onClick={() => setOpen(false)}>
          Keep my account
        </button>
      </div>
    </form>
  );
}
