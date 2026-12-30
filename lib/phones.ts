import { createPrivateKey, createSign, sign } from "node:crypto";
import { connect } from "node:http2";

/**
 * Reaches the iPhone and Android apps. Apple and Google each want a signed note saying who's
 * asking. The keys live only in Vercel:
 *   FIREBASE_SERVICE_ACCOUNT          the whole JSON file from Firebase
 *   APNS_KEY, APNS_KEY_ID, APNS_TEAM  from the Apple developer account
 * Without them that kind of phone is simply skipped.
 */
export type PhoneDevice = { token: string; platform: "ios" | "android"; call_token: string | null };
export type PhoneNews =
  | { kind: "call"; id: string; booth: string; name: string; photo: string; video: "1" | "0"; sent: string; pass: string }
  | { kind: "hangup"; id: string }
  | { kind: "news"; title: string; body: string; url: string; tag: string; badge: string };

const APP = "com.catabooklog.catalogs";
const LATER = { call: 40, hangup: 40, news: 24 * 60 * 60 };
const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
const seconds = () => Math.floor(Date.now() / 1000);

let google: { pass: string; project: string; until: number } | undefined;

async function googlePass() {
  if (google && google.until > Date.now()) return google;
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) return null;
  const { client_email, private_key, project_id } = JSON.parse(raw) as Record<string, string>;
  const claims = {
    iss: client_email,
    scope: "https://www.googleapis.com/auth/firebase.messaging",
    aud: "https://oauth2.googleapis.com/token",
    iat: seconds(),
    exp: seconds() + 3600,
  };
  const text = `${part({ alg: "RS256", typ: "JWT" })}.${part(claims)}`;
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${text}.${createSign("RSA-SHA256").update(text).sign(private_key, "base64url")}`,
    }),
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error(`Google sign-in ${response.status}`);
  const { access_token } = (await response.json()) as { access_token: string };
  google = { pass: access_token, project: project_id, until: Date.now() + 50 * 60_000 };
  return google;
}

/** True when the phone no longer has the app. */
async function toAndroid(token: string, news: PhoneNews) {
  const pass = await googlePass();
  if (!pass) return false;
  const response = await fetch(`https://fcm.googleapis.com/v1/projects/${pass.project}/messages:send`, {
    method: "POST",
    headers: { Authorization: `Bearer ${pass.pass}`, "Content-Type": "application/json" },
    // Data only, so the app decides what to show. What the app sends as its token is a Firebase
    // installation ID, which Google wants under this name.
    body: JSON.stringify({ message: { fid: token, data: news, android: { priority: "HIGH", ttl: `${LATER[news.kind]}s` } } }),
    signal: AbortSignal.timeout(6000),
  });
  if (response.ok) return false;
  const text = await response.text();
  if (response.status === 404 && text.includes("UNREGISTERED")) return true;
  throw new Error(`Google ${response.status}`);
}

let apple: { pass: string; until: number } | undefined;

function applePass() {
  if (apple && apple.until > Date.now()) return apple.pass;
  const { APNS_KEY: key, APNS_KEY_ID: kid, APNS_TEAM: iss } = process.env;
  if (!key || !kid || !iss) return null;
  const text = `${part({ alg: "ES256", kid })}.${part({ iss, iat: seconds() })}`;
  const signed = sign("sha256", Buffer.from(text), {
    // Pasted into a one-line box, the line breaks can arrive as \n.
    key: createPrivateKey(key.replace(/\\n/g, "\n")),
    dsaEncoding: "ieee-p1363",
  });
  // Apple wants the same one for at least 20 minutes and no more than an hour.
  apple = { pass: `${text}.${signed.toString("base64url")}`, until: Date.now() + 45 * 60_000 };
  return apple.pass;
}

function ask(host: string, token: string, headers: Record<string, string>, body: string) {
  return new Promise<{ status: number; reason: string }>((resolve, reject) => {
    const line = connect(host);
    const fail = (error: Error) => {
      line.destroy();
      reject(error);
    };
    line.on("error", fail);
    const stream = line.request({ ":method": "POST", ":path": `/3/device/${token}`, ...headers });
    let status = 0;
    let text = "";
    stream.setTimeout(6000, () => fail(new Error("Apple took too long")));
    stream.on("response", (answer) => (status = Number(answer[":status"])));
    stream.on("data", (chunk) => (text += chunk));
    stream.on("error", fail);
    stream.on("end", () => {
      line.close();
      resolve({ status, reason: /"reason"\s*:\s*"(\w+)"/.exec(text)?.[1] ?? "" });
    });
    stream.end(body);
  });
}

async function toApple(phone: PhoneDevice, news: PhoneNews) {
  const pass = applePass();
  if (!pass) return false;
  const ringing = news.kind !== "news";
  const token = ringing ? phone.call_token : phone.token;
  if (!token) return false;
  const headers = {
    authorization: `bearer ${pass}`,
    "apns-topic": ringing ? `${APP}.voip` : APP,
    "apns-push-type": ringing ? "voip" : "alert",
    "apns-priority": "10",
    // A ringing call is worth nothing late, so Apple shouldn't hold on to it.
    "apns-expiration": ringing ? "0" : String(seconds() + LATER.news),
    // The same tag replaces the earlier one. Apple allows 64 letters.
    ...(ringing ? {} : { "apns-collapse-id": news.tag.slice(0, 64) }),
  };
  const body = JSON.stringify({
    ...news,
    ...(ringing
      ? { aps: {} }
      : { aps: { alert: { title: news.title, body: news.body }, sound: "default", badge: Number(news.badge) || 0, "thread-id": news.tag } }),
  });
  let answer = await ask("https://api.push.apple.com", token, headers, body);
  // Builds put on a phone straight from a Mac use Apple's other address.
  if (answer.reason === "BadDeviceToken") answer = await ask("https://api.sandbox.push.apple.com", token, headers, body);
  if (answer.status === 200) return false;
  if (answer.status === 410 || answer.reason === "Unregistered") return true;
  throw new Error(`Apple ${answer.status} ${answer.reason}`);
}

/** Sends one thing to one phone. Says whether that phone should be forgotten. */
export const sendToPhone = (phone: PhoneDevice, news: PhoneNews) =>
  phone.platform === "ios" ? toApple(phone, news) : toAndroid(phone.token, news);
