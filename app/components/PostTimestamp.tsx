"use client";

import { useSyncExternalStore } from "react";

// Re-reads the clock every minute, so "2 min" doesn't go stale on an open page.
function subscribe(update: () => void) {
  const timer = setInterval(update, 60_000);
  return () => clearInterval(timer);
}
const minuteNow = () => Math.floor(Date.now() / 60_000);

type Style = "ago" | "full" | "day" | "clock";

function format(iso: string, style: Style, minute?: number) {
  const date = new Date(iso);
  if (style === "ago" && minute) {
    const minutes = minute - Math.floor(date.getTime() / 60_000);
    if (minutes < 1) return "now";
    if (minutes < 60) return `${minutes} min`;
    if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} hr`;
  }
  if (style === "clock") {
    return new Intl.DateTimeFormat(minute === undefined ? "en-US" : undefined, {
      hour: "numeric",
      minute: "2-digit",
      timeZone: minute === undefined ? "UTC" : undefined,
    }).format(date);
  }
  const sameYear = minute !== undefined && date.getFullYear() === new Date(minute * 60_000).getFullYear();
  return new Intl.DateTimeFormat(minute === undefined ? "en-US" : undefined, {
    year: sameYear ? undefined : "numeric",
    month: style === "day" ? "long" : "short",
    day: "numeric",
    ...(style === "full" ? { hour: "numeric", minute: "2-digit" } : null),
    timeZone: minute === undefined ? "UTC" : undefined,
  }).format(date);
}

/**
 * Shows a time in the viewer's own locale and time zone.
 *
 * The server can't know either, so it renders a fixed UTC string (no hydration
 * mismatch), kept invisible so it only reserves space until React takes over.
 */
export function PostTimestamp({ iso, style = "ago" }: { iso: string; style?: Style }) {
  const minute = useSyncExternalStore(subscribe, minuteNow, () => undefined);
  return (
    <time dateTime={iso} className={minute === undefined ? "invisible" : undefined}>
      {format(iso, style, minute)}
    </time>
  );
}
