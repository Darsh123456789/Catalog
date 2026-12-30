import { createClient } from "@supabase/supabase-js";

const isId = (value: unknown) => typeof value === "string" && /^[0-9a-f-]{36}$/i.test(value);

/** Turns down one ringing call from a phone whose app is closed. The pass came with the ring. */
export async function POST(request: Request) {
  const { id, pass } = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  if (!isId(id) || !isId(pass)) return new Response(null, { status: 400 });
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false },
  });
  const { error } = await supabase.rpc("decline_call", { p_call: id, p_pass: pass });
  // The same answer whether or not there was such a call.
  return new Response(null, { status: error ? 502 : 204 });
}
