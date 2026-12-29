import { ask, shell } from "@/lib/app";
import { createClient } from "@/utils/supabase/client";

export type PushState = "loading" | "unsupported" | "install" | "blocked" | "off" | "on" | "not ready";

const isApple = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isInstalled = () => matchMedia("(display-mode: standalone)").matches;

type Registered = { allowed: "yes" | "no" | "ask"; platform: "ios" | "android"; token?: string; voipToken?: string };
const PHONE_KEY = "catalog-phone";
const saved = () => {
  try {
    return localStorage.getItem(PHONE_KEY);
  } catch {
    return null;
  }
};

/** Tells the database how to reach this phone. Apple and Google replace the token at times. */
export async function savePhone({ platform, token, voipToken }: Registered) {
  if (!token) throw new Error("no token");
  const { error } = await createClient().rpc("save_phone", {
    p_token: token,
    p_platform: platform,
    p_call_token: voipToken ?? null,
  });
  if (error) throw new Error(error.message);
  const old = saved();
  if (old && old !== token) await createClient().rpc("forget_phone", { p_token: old });
  try {
    localStorage.setItem(PHONE_KEY, token);
  } catch {}
}

/** Whether the phone itself rings for calls, so the page doesn't have to. */
export const phoneRings = () => Boolean(shell() && saved());

async function getPhoneState(): Promise<PushState> {
  const now = (await ask("CatalogsPhone", "state")) as Registered | undefined;
  // This version of the app doesn't have notifications yet.
  if (!now) return "not ready";
  if (now.allowed === "no") return "blocked";
  return now.allowed === "yes" && saved() ? "on" : "off";
}

async function subscription() {
  const worker = await navigator.serviceWorker.getRegistration("/");
  return (await worker?.pushManager.getSubscription()) ?? null;
}

export async function getPushState(): Promise<PushState> {
  if (shell()) return getPhoneState();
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
  if (shell()) {
    const phone = (await ask("CatalogsPhone", "register")) as Registered | undefined;
    if (!phone?.token) return getPhoneState();
    await savePhone(phone);
    return "on";
  }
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
  const phone = shell() && saved();
  if (phone) {
    await createClient().rpc("forget_phone", { p_token: phone });
    await ask("CatalogsPhone", "unregister");
    localStorage.removeItem(PHONE_KEY);
    return;
  }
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
    if (shell()) await turnOnPush();
    else await save((await subscription())!);
  } catch {
    // Settings shows the real state, and offers to turn it on again.
  }
}
