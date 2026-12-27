import { getMember } from "@/lib/member";

const FREE = [{ urls: "stun:stun.cloudflare.com:3478" }];

/**
 * How two phones find each other for a call. Most connect directly. Strict
 * networks need a relay, which is used when the two Cloudflare settings exist.
 */
export async function GET() {
  if (!(await getMember())) return new Response(null, { status: 401 });
  const { CLOUDFLARE_TURN_KEY_ID: id, CLOUDFLARE_TURN_API_TOKEN: token } = process.env;
  if (!id || !token) return Response.json(FREE);
  try {
    const response = await fetch(
      `https://rtc.live.cloudflare.com/v1/turn/keys/${id}/credentials/generate-ice-servers`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ ttl: 4 * 60 * 60 }),
        signal: AbortSignal.timeout(4000),
      },
    );
    if (!response.ok) throw new Error(String(response.status));
    const { iceServers } = (await response.json()) as { iceServers: unknown };
    return Response.json([iceServers].flat());
  } catch (error) {
    console.error("Call relay unavailable:", error);
    return Response.json(FREE);
  }
}
