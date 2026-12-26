import { connection } from "next/server";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";

/** The signed-in member, or a redirect to whatever step they still need. */
export async function requireMember({ allowNew = false } = {}) {
  await connection();
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) redirect("/login");

  const { data: settings, error } = await supabase
    .from("account_settings")
    .select("birth_date, discoverable")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!settings && !allowNew) redirect("/welcome");

  return {
    supabase,
    userId,
    settings: settings as { birth_date: string; discoverable: boolean } | null,
  };
}

export type Supabase = Awaited<ReturnType<typeof createClient>>;

export function isAdult(birthDate: string) {
  const cutoff = new Date();
  cutoff.setUTCFullYear(cutoff.getUTCFullYear() - 18);
  return new Date(birthDate) <= cutoff;
}
