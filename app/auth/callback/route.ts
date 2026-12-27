import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/utils/supabase/server";

/** Where links in Supabase's emails land. Trades the one-time code for a session. */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  // A fixed choice of places, so a crafted link can't send people elsewhere.
  const next = searchParams.get("next") === "reset" ? "/reset" : "/";
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(`${origin}${next}`);
  }
  return NextResponse.redirect(`${origin}/login?link=expired`);
}
