import { createECDH } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { connection } from "next/server";
import { type PushSubscription, sendNotification, WebPushError } from "web-push";
import { type PhoneDevice, type PhoneNews, sendToPhone } from "@/lib/phones";
import { GROUPS, newsHref, newsLine, newsLook } from "@/lib/news";
import type { NotificationKind } from "@/types/database";

/** One secret: VAPID_PRIVATE_KEY in Vercel. The public half is worked out from it. */
function keys() {
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  if (!privateKey) return null;
  try {
    const curve = createECDH("prime256v1");
    curve.setPrivateKey(Buffer.from(privateKey, "base64url"));
    return { privateKey, publicKey: curve.getPublicKey().toString("base64url") };
  } catch {
    console.error("VAPID_PRIVATE_KEY isn't a valid key.");
    return null;
  }
}

/** The public key a browser needs before it can subscribe. */
export async function GET() {
  await connection();
  return Response.json({ key: keys()?.publicKey ?? null });
}

type Job = { devices: PushSubscription[]; phones?: PhoneDevice[]; badge?: number; who: string | null } & (
  | { kind: "call"; id?: string; pass?: string; booth_id: string; video?: boolean; photo?: string | null }
  | { kind: "slip"; booth_id: string; booth: string | null; is_group: boolean; text: string | null; photo: boolean; video?: boolean; voice: boolean; card: boolean }
  | {
      kind: NotificationKind;
      detail: string | null;
      at: string;
      post_id: string | null;
      catalog_id: string | null;
      catalog: string | null;
      username: string | null;
      time_zone: string;
    }
);

type Hangup = { kind: "hangup"; id: string; phones?: PhoneDevice[] };

function forPhone(job: Job): PhoneNews | null {
  if (job.kind !== "call") {
    const { title, body, url, tag } = compose(job);
    return { kind: "news", title, body: body.slice(0, 500), url, tag, badge: String(job.badge ?? 0) };
  }
  if (!job.id) return null;
  return {
    kind: "call",
    id: job.id,
    booth: job.booth_id,
    name: job.who ?? "Someone",
    photo: job.photo ?? "",
    pass: job.pass ?? "",
    video: job.video ? "1" : "0",
    sent: String(Date.now()),
  };
}

function compose(job: Job) {
  const who = job.who ?? "Someone";
  if (job.kind === "call") {
    return { title: `${who} is ${job.video ? "video calling" : "calling"}`, body: "Open Catalogs to answer.", url: `/booth/${job.booth_id}`, tag: `call-${job.booth_id}`, call: true };
  }
  if (job.kind === "slip") {
    const said = job.text || (job.video ? "Sent a video" : job.photo ? "Sent a photo" : job.voice ? "Sent a voice note" : "Shared a card");
    return {
      title: job.is_group ? (job.booth ?? "The Booth") : who,
      body: job.is_group ? `${who}: ${said}` : said,
      url: `/booth/${job.booth_id}`,
      tag: `booth-${job.booth_id}`,
    };
  }
  const { kind, detail, post_id, catalog_id, username, at, time_zone } = job;
  return {
    title: kind === "report" ? (detail === "urgent" ? "Urgent report" : "Reports") : GROUPS[newsLook(kind).group],
    body: newsLine(kind, { who, catalog: job.catalog ?? "a catalog", detail }),
    url: newsHref({ kind, postId: post_id, catalogId: catalog_id, username, at, timeZone: time_zone }),
    tag: `${kind}-${kind === "comment" || kind === "reply" || kind === "report" || kind === "taken_down" ? at : ""}${post_id ?? catalog_id ?? username ?? ""}`,
  };
}

/** The database calls this with a single-use token. See 006_reactions_booth_push.sql. */
export async function POST(request: Request) {
  const { id, token } = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  if (typeof id !== "string" || typeof token !== "string") return new Response(null, { status: 400 });
  const vapid = keys();
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { auth: { persistSession: false } },
  );
  const { data, error } = await supabase.rpc("take_push", { p_id: id, p_token: token });
  if (error || !data) return new Response(null, { status: 404 });

  const job = data as Job | Hangup;
  const news = job.kind === "hangup" ? { kind: job.kind, id: job.id } : forPhone(job);
  const phones = (news && job.phones ? job.phones : []).map(async (phone) => {
    try {
      if (await sendToPhone(phone, news!)) await supabase.rpc("drop_phone", { p_id: id, p_token: token, p_phone: phone.token });
    } catch (caught) {
      console.error("Phone push failed:", (caught as Error).message);
    }
  });
  if (job.kind === "hangup" || !vapid) {
    await Promise.all(phones);
    return new Response(null, { status: 204 });
  }
  const message = compose(job);
  const urgent = job.kind === "call" || job.kind === "slip" || (job.kind === "report" && job.detail === "urgent");
  await Promise.all([
    ...phones,
    ...job.devices.map(async (device) => {
      try {
        await sendNotification(device, JSON.stringify(message), {
          vapidDetails: { subject: "https://catabooklog.vercel.app", ...vapid },
          TTL: job.kind === "call" ? 40 : 24 * 60 * 60,
          urgency: urgent ? "high" : "normal",
          timeout: 6000,
        });
      } catch (caught) {
        const status = caught instanceof WebPushError ? caught.statusCode : 0;
        if (status === 404 || status === 410) {
          await supabase.rpc("drop_push", { p_id: id, p_token: token, p_endpoint: device.endpoint });
        } else {
          console.error("Push failed:", status || caught);
        }
      }
    }),
  ]);
  return new Response(null, { status: 204 });
}
