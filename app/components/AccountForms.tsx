"use client";

import { useActionState, useEffect, useState, useSyncExternalStore, useTransition } from "react";
import { unhideCard } from "@/app/actions/account";
import { PasswordField } from "@/app/components/PasswordField";
import { SignOutButton } from "@/app/components/PushSwitch";
import { changePassword, explain, provePassword, type AuthState } from "@/lib/auth";
import type { Progress } from "@/lib/export/run";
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

/** What Supabase keeps about your email. A new one waits in `next` until its link is opened. */
export type Address = { email: string | null; next: string | null; sentAt: string | null };
type FoundUser = { email?: string; new_email?: string; email_change_sent_at?: string };
export const addressOf = (user: FoundUser | null | undefined): Address => ({
  email: user?.email || null,
  next: user?.new_email || null,
  sentAt: user?.email_change_sent_at || null,
});

const HOUR = 3_600_000;

/** Your email, and a way to change it. Nothing changes until the link in the new inbox is opened. */
export function EmailForm({ start }: { start: Address }) {
  const [address, setAddress] = useState(start);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string>();
  const [said, setSaid] = useState<string>();
  const [old, setOld] = useState(false);
  const [pending, run] = useTransition();
  const { email, next, sentAt } = address;

  // The link often opens in another tab, or on another phone. Look again on the way back.
  useEffect(() => {
    let gone = false;
    const look = async () => {
      if (document.visibilityState !== "visible") return;
      const { data } = await createClient().auth.getUser();
      if (gone || !data.user) return;
      const now = addressOf(data.user);
      setAddress(now);
      setOld(Boolean(now.sentAt && Date.now() - Date.parse(now.sentAt) > HOUR));
    };
    void look();
    document.addEventListener("visibilitychange", look);
    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", look);
    };
  }, []);

  async function change(form: FormData) {
    const wanted = String(form.get("email") ?? "").trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(wanted)) return setError("Check that email address.");
    if (wanted.toLowerCase() === email?.toLowerCase()) return setError("That's already your email.");
    const problem = await provePassword(String(form.get("current") ?? ""));
    if (problem) return setError(problem);
    const { data, error: failed } = await createClient().auth.updateUser(
      { email: wanted },
      { emailRedirectTo: `${location.origin}/auth/email` },
    );
    if (failed) {
      return setError(
        failed.code === "email_exists" || failed.code === "email_address_invalid" || failed.code === "email_address_not_authorized"
          ? "That address can't be used here. Try another one."
          : explain(failed),
      );
    }
    setAddress(addressOf(data.user));
    setOld(false);
    setOpen(false);
    setSaid(undefined);
  }

  const again = () =>
    run(async () => {
      const { error: failed } = await createClient().auth.resend({
        type: "email_change",
        email: email!,
        options: { emailRedirectTo: `${location.origin}/auth/email` },
      });
      setSaid(failed ? explain(failed) : "Sent again. Only the newest link works.");
      if (!failed) setOld(false);
    });

  return (
    <div className="flex w-full flex-col items-start gap-3">
      <p className="max-w-full break-words">
        <span className="text-muted">Your email: </span>
        {email ?? "none yet"}
      </p>
      {next ? (
        <div role="status" className="w-full border-l-[3px] border-tab bg-wash px-3 py-3">
          <p className="break-words font-medium">{old || !sentAt ? `${next} isn't confirmed yet` : `Waiting for you to confirm ${next}`}</p>
          <p className="mt-1 break-words">
            {old || !sentAt ? "The link has probably run out by now. " : "Open the link we sent there. "}
            {email ? `If ${email} got a link as well, open that one too. Until then, nothing changes and you log in the way you do now.` : null}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
            {/* Supabase looks the account up by the email it has now. */}
            {email ? (
              <button type="button" disabled={pending} className="btn btn-quiet" onClick={again}>
                Send it again
              </button>
            ) : null}
            {said ? <span>{said}</span> : null}
          </div>
        </div>
      ) : null}
      {open ? (
        <form
          className="flex w-full flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            setError(undefined);
            run(() => change(form));
          }}
        >
          <label className="flex flex-col gap-1.5">
            <span className="font-medium">New email</span>
            <input name="email" type="email" required autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} className="field" />
          </label>
          <Current />
          <p className="text-muted">
            We&apos;ll send a link to the new address{email ? ", and tell the old one" : ""}.
          </p>
          {error ? (
            <p role="alert" className="text-alert">
              {error}
            </p>
          ) : null}
          <div className="flex gap-2">
            <button type="submit" disabled={pending} className="btn btn-main">
              {pending ? "One moment…" : "Send the link"}
            </button>
            <button type="button" className="btn btn-quiet" onClick={() => setOpen(false)}>
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <button
          type="button"
          className="btn btn-quiet"
          onClick={() => {
            setError(undefined);
            setOpen(true);
          }}
        >
          {next ? "Use a different email" : email ? "Change email" : "Add an email"}
        </button>
      )}
    </div>
  );
}

const idle: Progress = { step: "idle" };
const megabytes = (bytes: number) => (bytes < 1e9 ? `${Math.max(1, Math.round(bytes / 1e6))} MB` : `${(bytes / 1e9).toFixed(1)} GB`);

/** Makes a zip of everything you've put in Catalogs, right here on this device. */
export function DownloadThings({ username }: { username: string }) {
  // Only fetched on this page, since hardly anyone needs it on any given day.
  const [tool, setTool] = useState<typeof import("@/lib/export/run")>();
  useEffect(() => {
    let gone = false;
    import("@/lib/export/run").then((loaded) => !gone && setTool(loaded), () => {});
    return () => {
      gone = true;
    };
  }, []);
  const now = useSyncExternalStore(tool?.watchExport ?? nothing, tool?.exportNow ?? (() => idle), () => idle);
  const [problem, setProblem] = useState<string>();

  if (tool && !tool.canSaveHere()) {
    return (
      <p>
        The Android app can&apos;t save files yet. Open Catalogs in your phone&apos;s browser or on a computer, log in, and
        come back to this page there.
      </p>
    );
  }
  return (
    <div className="flex flex-col items-start gap-4">
      {now.step === "idle" ? (
        <>
          <p>
            One zip file with your cards, photos, videos, notes, catalogs, profile and the slips you wrote, plus pages to
            look through them. What other people made is theirs, so it isn&apos;t in there.
          </p>
          <p className="text-muted">With a lot of photos this takes a while. Use Wi-Fi, and keep Catalogs open.</p>
          {now.error ? (
            <p role="alert" className="text-alert">
              {now.error}
            </p>
          ) : now.stopped ? (
            <p role="status">Stopped. Nothing was saved.</p>
          ) : null}
          <button type="button" disabled={!tool} className="btn btn-main" onClick={() => void tool?.startExport(username)}>
            Make my zip file
          </button>
        </>
      ) : now.step === "ready" ? (
        <>
          <p role="status">
            {now.file ? `Your zip file is ready. It's ${megabytes(now.file.size)}.` : "Saved where you chose."} Open start-here
            inside it, on a computer if you can.
            {now.missing ? ` ${now.missing} ${now.missing === 1 ? "file" : "files"} couldn't be downloaded. They're listed in missing.txt.` : ""}
          </p>
          <div className="flex flex-wrap gap-2">
            {now.file ? (
              <button
                type="button"
                className="btn btn-main"
                onClick={() => {
                  setProblem(undefined);
                  // Closing the share sheet isn't a problem.
                  tool?.saveExport(now.file!).catch((caught: Error) => caught.name !== "AbortError" && setProblem("That didn't save. Try again."));
                }}
              >
                Save it
              </button>
            ) : null}
            <button type="button" className="btn btn-quiet" onClick={() => void tool?.forgetExport()}>
              Done
            </button>
          </div>
          {problem ? (
            <p role="alert" className="text-alert">
              {problem}
            </p>
          ) : null}
          {now.file ? <p className="text-muted">Save it before you press Done, which clears it from Catalogs.</p> : null}
        </>
      ) : (
        <>
          <div className="w-full">
            <label htmlFor="export-progress" className="block tabular-nums">
              {now.step === "looking"
                ? "Finding your things…"
                : now.done < now.total
                  ? `${now.done.toLocaleString("en-US")} of ${now.total.toLocaleString("en-US")} photos and other files, ${megabytes(now.bytes)} so far`
                  : "Finishing up…"}
            </label>
            <progress
              id="export-progress"
              max={1}
              value={now.step === "getting" ? (now.total ? now.done / now.total : 1) : undefined}
              className="mt-2 h-3 w-full accent-ink"
            />
          </div>
          <p className="text-muted">You can look around Catalogs while it works. Don&apos;t close it, or let your phone go to sleep.</p>
          <button type="button" className="btn btn-quiet" onClick={() => tool?.stopExport()}>
            Stop
          </button>
        </>
      )}
    </div>
  );
}
const nothing = () => () => {};

/** Signing out also clears a zip file you made and didn't put away. */
export function SignOut({ action }: { action: () => Promise<void> }) {
  return (
    <SignOutButton
      action={async () => {
        await import("@/lib/export/run").then((tool) => tool.forgetExport()).catch(() => {});
        await action();
      }}
    />
  );
}

export type HiddenCard = { id: string; by: string; caption: string | null; photo: string | null };

/** Cards you hid from your Drawer. Whoever made them is never told. */
export function HiddenCards({ cards }: { cards: HiddenCard[] }) {
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState<string>();
  const [, run] = useTransition();
  if (!cards.length) {
    return <p className="text-muted">None right now. To hide one, open the three dots on a card and choose Hide this card.</p>;
  }
  return (
    <>
      <ul>
        {cards.map((card) => (
          <li key={card.id} className="flex min-h-[66px] items-center gap-3 border-b border-line py-2 last:border-0">
            <span className="grid size-[50px] shrink-0 place-items-center overflow-hidden bg-track">
              {card.photo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={card.photo} alt="" className="size-full object-cover" />
              ) : null}
            </span>
            <span className="min-w-0 flex-1 leading-snug">
              <span className="block truncate font-medium">{card.by}</span>
              <span className="block truncate text-muted">{card.caption || "Photo card"}</span>
            </span>
            <button
              type="button"
              disabled={busy === card.id}
              aria-label={`Show ${card.by}'s card again`}
              className="btn btn-quiet shrink-0"
              onClick={() => {
                setBusy(card.id);
                run(async () => {
                  setError((await unhideCard(card.id)).error);
                  setBusy(undefined);
                });
              }}
            >
              Show again
            </button>
          </li>
        ))}
      </ul>
      {error ? (
        <p role="alert" className="mt-2 text-alert">
          {error}
        </p>
      ) : null}
    </>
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
  const [error, setError] = useState<string>();
  const [pending, run] = useTransition();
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
            await Promise.all([turnOffPush(), dropPhotos(), import("@/lib/export/run").then((tool) => tool.forgetExport())]).catch(() => {});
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
        Your cards, photos, notes, slips and list of regulars will be deleted for good, for you and for
        everyone who can see them. There&apos;s no way to get them back. If you want to keep a copy,
        use Download your things first.
      </p>
      <Current />
      {error ? (
        <p role="alert" className="text-alert">
          {error}
        </p>
      ) : null}
      <button type="submit" disabled={pending} className="btn self-start bg-alert text-paper">
        {pending ? "Deleting…" : "Delete everything"}
      </button>
    </form>
  );
}
