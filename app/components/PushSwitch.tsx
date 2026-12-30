"use client";

import { useEffect, useState, useTransition } from "react";
import { Icon } from "@/app/components/Icon";
import { shell } from "@/lib/app";
import { emptyWidgets } from "@/lib/widgets";
import { buzz, hapticsOn, setHaptics } from "@/lib/haptics";
import { dropPhotos } from "@/lib/keep";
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
          On iPhone and iPad, notifications work once Catalogs is on your Home Screen. Tap Share in
          Safari, then Add to Home Screen. Open Catalogs from there and come back to this page.
        </p>
      ) : state === "unsupported" ? (
        <p>This browser can&apos;t show notifications.</p>
      ) : state === "blocked" ? (
        <p>Notifications are blocked for Catalogs. Allow them in your browser or phone settings, then come back.</p>
      ) : state === "not ready" ? (
        <p>Phone notifications aren&apos;t switched on for Catalogs yet. Try again later.</p>
      ) : (
        <div className="flex items-center justify-between gap-4">
          <p>{state === "on" ? "On for this device." : "Get told even when Catalogs is closed."}</p>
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

const LATER = "catalog-push-later";

/**
 * Every kind of notification starts out on, but only a tap from you makes a phone allow
 * them. So this asks once, in one tap, and leaves you alone for a month if you say no.
 */
export function PushAsk() {
  const [state, setState] = useState<PushState>("loading");
  const [pending, start] = useTransition();
  useEffect(() => {
    let gone = false;
    async function look() {
      try {
        if (Number(localStorage.getItem(LATER) ?? 0) > Date.now()) return;
      } catch {}
      const now = await getPushState();
      if (now !== "off" && now !== "install") return;
      if (shell()) {
        if (now === "off" && !gone) setState(now);
        return;
      }
      const { key } = (await fetch("/api/push").then((response) => response.json())) as { key: string | null };
      if (key && !gone) setState(now);
    }
    look().catch(() => {});
    return () => {
      gone = true;
    };
  }, []);
  if (state !== "off" && state !== "install") return null;
  const later = () => {
    try {
      localStorage.setItem(LATER, String(Date.now() + 30 * 86_400_000));
    } catch {}
    setState("loading");
  };
  return (
    <section aria-label="Notifications" className="mx-auto mb-3 flex max-w-2xl items-center gap-3 bg-wash px-3 py-3">
      <Icon name="bell" />
      <p className="min-w-0 flex-1">
        {state === "install"
          ? "To get notifications on iPhone, tap Share, then Add to Home Screen, and open Catalogs from there."
          : "Know when your regulars post, write or call."}
      </p>
      {state === "off" ? (
        <button
          type="button"
          disabled={pending}
          className="btn btn-main"
          onClick={() => start(async () => setState(await turnOnPush().catch(() => "loading" as const)))}
        >
          Turn on
        </button>
      ) : null}
      <button type="button" aria-label="Not now" onClick={later} className="grid size-11 shrink-0 place-items-center hover:bg-track">
        <Icon name="close" className="size-4" />
      </button>
    </section>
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
          A small tap when you react, post, send or add someone.
          <span className="web-only"> Works on Android. Newer iPhones don&apos;t let websites vibrate.</span>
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
          await Promise.allSettled([turnOffPush(), dropPhotos(), emptyWidgets()]);
          await action();
          // A full load, so no page of yours is left in memory for whoever signs in next.
          location.replace("/login");
        })
      }
    >
      Sign out
    </button>
  );
}
