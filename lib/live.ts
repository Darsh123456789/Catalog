import { createClient } from "@/utils/supabase/client";

/** What the database tells a signed-in browser. Ids only: rules decide the rest. */
type Events = {
  slip: { id: string; booth_id: string; user_id: string; fresh: boolean };
  read: { booth_id: string; user_id: string; at: string };
  ring: { id: string; booth_id: string };
  picked_up: { id: string };
  hangup: { id: string };
  /** The connection dropped or the app was in the background: look again. */
  sync: null;
  /** Someone tapped Call. Stays inside this browser. */
  dial: { booth_id: string; who: Caller; video: boolean };
};
export type Caller = { username: string; full_name: string | null; avatar_url: string | null };

const bus = new EventTarget();

export function announce<K extends keyof Events>(name: K, detail: Events[K]) {
  bus.dispatchEvent(new CustomEvent(name, { detail }));
}

export function listen<K extends keyof Events>(name: K, run: (detail: Events[K]) => void) {
  const handler = (event: Event) => run((event as CustomEvent<Events[K]>).detail);
  bus.addEventListener(name, handler);
  return () => bus.removeEventListener(name, handler);
}

/** Opens this person's private channel. Returns a function that closes it. */
export function goLive(userId: string) {
  const supabase = createClient();
  let live = false;
  let closed = false;
  const channel = supabase.channel(`me:${userId}`, { config: { private: true } });
  for (const name of ["slip", "read", "ring", "picked_up", "hangup"] as const) {
    channel.on("broadcast", { event: name }, ({ payload }) => announce(name, payload));
  }
  void supabase.realtime.setAuth().then(() => {
    if (closed) return;
    channel.subscribe((status) => {
      live = status === "SUBSCRIBED";
      if (live) announce("sync", null);
    });
  });
  const wake = () => {
    if (document.visibilityState === "visible") announce("sync", null);
  };
  document.addEventListener("visibilitychange", wake);
  // While the live connection is down, look every few seconds instead.
  const poll = setInterval(() => {
    if (!live && document.visibilityState === "visible") announce("sync", null);
  }, 8000);
  return () => {
    closed = true;
    clearInterval(poll);
    document.removeEventListener("visibilitychange", wake);
    void supabase.removeChannel(channel);
  };
}
