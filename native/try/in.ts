// Copied into the site only for a test build. Signs in as a made-up person.
import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";

export async function GET(request: Request) {
  const supabase = await createClient();
  await supabase.auth.signInWithPassword({ email: "a@x.x", password: "correct horse" });
  const to = new URL(request.url).searchParams.get("to") ?? "/";
  return NextResponse.redirect(new URL(to, "http://localhost:3120"));
}
