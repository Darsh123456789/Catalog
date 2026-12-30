import { isUuid } from "@/lib/ids";
import { runErrands } from "@/lib/kept";

/** The database calls this with a single-use pass. See part 3 of 013_reports.sql. */
export async function POST(request: Request) {
  const { pass } = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  if (typeof pass !== "string" || !isUuid(pass)) return new Response(null, { status: 400 });
  return new Response(null, { status: (await runErrands(pass)) ? 204 : 404 });
}
