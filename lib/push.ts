import { shell } from "@/lib/app";
import { createClient } from "@/utils/supabase/client";

export type PushState = "loading" | "unsupported" | "install" | "blocked" | "off" | "on" | "not ready";

const isApple = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isInstalled = () => matchMedia("(display-mode: standalone)").matches;

async function subscription() {
  const worker = await navigator.serviceWorker.getRegistration("/");
  return (await worker?.pushManager.getSubscription()) ?? null;
}

export async function getPushState(): Promise<PushState> {
  // The apps get theirs from Apple and Google, which comes in a later version.
  if (shell()) return "not ready";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    // iPhones only allow notifications for apps on the Home Screen.
    return isApple() && !isInstalled() ? "install" : "unsupported";
  }
  if (Notification.permission === "denied") return "blocked";
  if (Notification.permission === "granted" && (await subscription())) return "on";
  return "off";
}

async function save(sub: PushSubscription) {
  const { endpoint, keys } = sub.toJSON();
  const { error } = await createClient().rpc("save_push", {
    p_endpoint: endpoint,
    p_p256dh: keys?.p256dh,
    p_auth: keys?.auth,
  });
  if (error) throw new Error(error.message);
}

/** Call straight from a tap: browsers only show the question then. */
export async function turnOnPush(): Promise<PushState> {
  if ((await Notification.requestPermission()) !== "granted") return getPushState();
  const { key } = (await fetch("/api/push").then((response) => response.json())) as { key: string | null };
  if (!key) return "not ready";
  await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
  const worker = await navigator.serviceWorker.ready;
  const sub =
    (await worker.pushManager.getSubscription()) ??
    (await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }));
  try {
    await save(sub);
  } catch (error) {
    await sub.unsubscribe();
    throw error;
  }
  return "on";
}

/** Also runs when signing out, so the next person on this phone gets nothing of yours. */
export async function turnOffPush() {
  if (!("serviceWorker" in navigator)) return;
  const sub = await subscription().catch(() => null);
  if (!sub) return;
  await createClient().from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
  await sub.unsubscribe();
}

/** Browsers now and then replace a subscription. Tells the database once per visit. */
export async function refreshPush() {
  try {
    if (sessionStorage.getItem("catalog-push") || (await getPushState()) !== "on") return;
    sessionStorage.setItem("catalog-push", "1");
    await save((await subscription())!);
  } catch {
    // Settings shows the real state, and offers to turn it on again.
  }
}
