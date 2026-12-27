"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { buzz, hapticsOn, setHaptics } from "@/lib/haptics";
import { getPushState, turnOffPush, turnOnPush, type PushState } from "@/lib/push";

function usePushState() {
  const [state, setState] = useState<PushState>("loading");
  useEffect(() => {
    let gone = false;
    void getPushState().then((now) => !gone && setState(now));
    return () => {
      gone = true;
    };
  }, []);
  return [state, setState] as const;
}

export function PushSwitch() {
  const [state, setState] = usePushState();
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const run = (action: () => Promise<PushState>) => () =>
    start(async () => {
      try {
        setState(await action());
        setError(undefined);
      } catch {
        setError("That didn't work. Check your connection and try again.");
      }
    });
  return (
    <div>
      {state === "install" ? (
        <p>
          On iPhone and iPad, notifications work once Catalog is on your Home Screen. Tap Share in
          Safari, then Add to Home Screen. Open Catalog from there and come back to this page.
        </p>
      ) : state === "unsupported" ? (
        <p>This browser can&apos;t show notifications.</p>
      ) : state === "blocked" ? (
        <p>Notifications are blocked for Catalog. Allow them in your browser or phone settings, then come back.</p>
      ) : state === "not ready" ? (
        <p>Phone notifications aren&apos;t switched on for Catalog yet. Try again later.</p>
      ) : (
        <div className="flex items-center justify-between gap-4">
          <p>{state === "on" ? "On for this device." : "Get told even when Catalog is closed."}</p>
          <button
            type="button"
            disabled={pending || state === "loading"}
            className={`btn ${state === "on" ? "btn-quiet" : "btn-main"}`}
            onClick={run(state === "on" ? () => turnOffPush().then(() => "off" as const) : turnOnPush)}
          >
            {state === "on" ? "Turn off" : "Turn on"}
          </button>
        </div>
      )}
      {error ? (
        <p role="alert" className="mt-2 text-alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** One line on the Booth, only for people who haven't decided yet. */
export function PushNudge() {
  const [state] = usePushState();
  if (state !== "off" && state !== "install") return null;
  return (
    <Link href="/settings#phone" className="mx-3 mb-2 block bg-wash px-3 py-2.5 hover:bg-track">
      Get told when someone writes or calls. <span className="font-medium underline">Turn on notifications</span>
    </Link>
  );
}

export function HapticsSwitch() {
  const [on, setOn] = useState<boolean>();
  useEffect(() => {
    const timer = setTimeout(() => setOn(hapticsOn()));
    return () => clearTimeout(timer);
  }, []);
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4">
      <span>
        <span className="block font-medium">Vibration</span>
        <span className="block text-muted">
          A small tap when you react, post, send or add a friend. Works on Android. Newer iPhones
          don&apos;t let websites vibrate.
        </span>
      </span>
      <input
        type="checkbox"
        role="switch"
        checked={on ?? true}
        onChange={(event) => {
          setHaptics(event.target.checked);
          setOn(event.target.checked);
          buzz("sent");
        }}
        className="switch"
      />
    </label>
  );
}

export function SignOutButton({ action }: { action: () => Promise<void> }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      className="btn btn-quiet"
      onClick={() =>
        start(async () => {
          await turnOffPush().catch(() => {});
          await action();
        })
      }
    >
      Sign out
    </button>
  );
}
