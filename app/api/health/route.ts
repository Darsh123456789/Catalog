import { connection } from "next/server";
import { createClient } from "@/utils/supabase/server";

// One table or column from each file in supabase/migrations.
const CHECKS = [
  { migration: "001", table: "account_settings", column: "birth_date" },
  { migration: "002", table: "notifications", column: "kind" },
  { migration: "003", table: "passes", column: "due_at" },
  { migration: "004", table: "post_rules", column: "mode" },
  { migration: "005", table: "predictions", column: "answer_id" },
  { migration: "006", table: "slips", column: "voice_seconds" },
  { migration: "009", table: "stickies", column: "expires_at" },
];

/** Says which database migrations are in place. Shows no data. */
export async function GET() {
  await connection();
  const supabase = await createClient();
  const results = await Promise.all(
    CHECKS.map(async ({ migration, table, column }) => {
      const { error } = await supabase.from(table).select(column).limit(1);
      // 42501, permission denied, still means that it exists.
      return [migration, !error || error.code === "42501" ? "ok" : (error.code ?? "unreachable")];
    }),
  );
  const { error } = await supabase.rpc("drawer", { p_limit: 1 });
  results.push(["007", !error || error.code === "42501" ? "ok" : (error.code ?? "unreachable")]);
  const { error: faster } = await supabase.rpc("my_frame");
  results.push(["010", !faster || faster.code === "42501" ? "ok" : (faster.code ?? "unreachable")]);
  const { error: yours } = await supabase.from("catalogs").select("color").limit(1);
  results.push(["011", !yours || yours.code === "42501" ? "ok" : (yours.code ?? "unreachable")]);
  const { error: phones } = await supabase.from("phones").select("platform").limit(1);
  results.push(["012", !phones || phones.code === "42501" ? "ok" : (phones.code ?? "unreachable")]);
  const { error: young } = await supabase.rpc("young_card");
  results.push(["014", !young || young.code === "42501" ? "ok" : (young.code ?? "unreachable")]);
  return Response.json(Object.fromEntries(results));
}
