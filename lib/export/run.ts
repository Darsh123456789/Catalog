import type { SupabaseClient } from "@supabase/supabase-js";
import { shell } from "@/lib/app";
import { gather, type Thing } from "@/lib/export/gather";
import { writePages } from "@/lib/export/pages";
import { clearExport, intoSink, pickPlace, useDevice as deviceSink, type Sink } from "@/lib/export/sink";
import { createClient } from "@/utils/supabase/client";

export type Progress =
  | { step: "idle"; stopped?: boolean; error?: string }
  | { step: "looking" }
  | { step: "getting"; done: number; total: number; bytes: number }
  | { step: "ready"; file: File | null; missing: number };

// Lives outside the page, so it carries on while you look at something else in Catalogs.
let now: Progress = { step: "idle" };
let running: AbortController | null = null;
const listeners = new Set<() => void>();
const say = (next: Progress) => {
  now = next;
  listeners.forEach((listener) => listener());
};
export const watchExport = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
export const exportNow = () => now;
export const stopExport = () => running?.abort();
export async function forgetExport() {
  stopExport();
  say({ step: "idle" });
  await clearExport();
}

/** The Android app has no way to save a file yet. Its web view ignores downloads. */
export const canSaveHere = () => shell()?.getPlatform() !== "android";

/** Hands the finished file over: the share sheet in the iPhone app, a download anywhere else. */
export async function saveExport(file: File) {
  if (shell() && navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file] });
    return;
  }
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10 * 60_000);
}

class Offline extends Error {}
const pause = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => (clearTimeout(timer), reject(signal.reason)), { once: true });
  });

/** One file, or null when it isn't there any more. Waits out a connection that comes and goes. */
async function fetchThing(supabase: SupabaseClient, { bucket, path }: Thing, signal: AbortSignal) {
  for (let tries = 0; ; tries++) {
    signal.throwIfAborted();
    const { data, error } = await supabase.storage.from(bucket).download(path, {}, { signal, cache: "no-store" });
    signal.throwIfAborted();
    if (data) return data;
    const status = Number((error as { status?: number } | null)?.status ?? 0);
    if (status >= 400 && status < 500 && status !== 429 && status !== 401) return null;
    if (tries === 5) {
      if (status) return null;
      throw new Offline();
    }
    await pause(1000 * 2 ** tries, signal);
  }
}

/** How many photos to have on the way at once. Videos go one at a time, since each can be 50 MB. */
const AHEAD = 4;
async function* inOrder(supabase: SupabaseClient, things: Thing[], signal: AbortSignal) {
  const coming = new Map<number, Promise<Blob | null>>();
  for (const [i, thing] of things.entries()) {
    for (let next = i; next < Math.min(things.length, i + AHEAD); next++) {
      if (coming.has(next)) continue;
      if (next > i && things[next].bucket === "videos") break;
      const found = fetchThing(supabase, things[next], signal);
      found.catch(() => {}); // Heard below, when its turn comes.
      coming.set(next, found);
    }
    const blob = await coming.get(i)!;
    coming.delete(i);
    yield [thing, blob] as const;
  }
}

export async function startExport(username: string) {
  if (running) return;
  running = new AbortController();
  const { signal } = running;
  const name = `Catalogs-${username.replace(/[^a-z0-9._]/g, "")}-${new Date().toISOString().slice(0, 10)}.zip`;
  let sink: Sink | null = null;
  let awake: { release(): Promise<void> } | undefined;
  const leaving = (event: BeforeUnloadEvent) => event.preventDefault();
  try {
    sink = await pickPlace(name);
    say({ step: "looking" });
    addEventListener("beforeunload", leaving);
    // Keeps the screen on, because a phone stops everything when it goes to sleep.
    awake = await navigator.wakeLock?.request("screen").catch(() => undefined);
    if (!sink) {
      await clearExport();
      sink = await deviceSink(name);
    }
    const supabase = createClient();
    const [{ everything, things }, { BlobReader, TextReader, ZipWriter }] = await Promise.all([gather(supabase, signal), import("@zip.js/zip.js")]);

    let done = 0;
    let bytes = 0;
    const tell = () => say({ step: "getting", done, total: things.length, bytes });
    tell();
    // Photos and videos are already as small as they get, so they go in as they are.
    const zip = new ZipWriter(intoSink(sink, (total) => (bytes = total)), { level: 0, useWebWorkers: false, bufferedWrite: false, signal });
    const missing = new Set<string>();
    for await (const [thing, blob] of inOrder(supabase, things, signal)) {
      if (blob) await zip.add(thing.name, new BlobReader(blob), { lastModDate: new Date(thing.at) });
      else missing.add(thing.name);
      done++;
      tell();
    }
    for (const [page, text] of Object.entries(writePages(everything, missing))) {
      await zip.add(page, new TextReader(text), { level: 6 });
    }
    signal.throwIfAborted();
    await zip.close();
    const file = await sink.finish();
    say({ step: "ready", file, missing: missing.size });
  } catch (caught) {
    const error = caught as Error;
    await sink?.drop();
    // Closing the "where to save it" window is a choice, not a problem.
    if (signal.aborted) say({ step: "idle", stopped: true });
    else if (!sink && error?.name === "AbortError") say({ step: "idle" });
    else
      say({
        step: "idle",
        error:
          error?.name === "QuotaExceededError"
            ? "There isn't enough room on this device. Free some up, or try on a computer."
            : error instanceof Offline
              ? "Your connection dropped, so this stopped. Try again when it's back."
              : "That didn't work. Check your connection and try again.",
      });
  } finally {
    running = null;
    removeEventListener("beforeunload", leaving);
    void awake?.release().catch(() => {});
  }
}
