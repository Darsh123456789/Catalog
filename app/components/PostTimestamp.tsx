"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

function formatWhen(iso: string, timeZone?: string) {
  return new Intl.DateTimeFormat(timeZone ? "en-US" : undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  }).format(new Date(iso));
}

/**
 * Shows a post's time in the viewer's locale and time zone.
 *
 * The server can't know the viewer's time zone, so the server render and
 * hydration use a fixed UTC string (no mismatch), kept invisible so it only
 * reserves space. React then re-renders with the local time.
 */
export function PostTimestamp({ iso }: { iso: string }) {
  const isClient = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );

  return (
    <time dateTime={iso} className={isClient ? undefined : "invisible"}>
      {isClient ? formatWhen(iso) : formatWhen(iso, "UTC")}
    </time>
  );
}
