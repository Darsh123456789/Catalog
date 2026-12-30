import { AskCard } from "@/app/components/young/AskCard";
import { getBoothAsks } from "@/app/components/young/asks";
import { startMember } from "@/lib/member";

/** At the top of the Booth: group booths that are waiting for your yes. */
export async function BoothAsks() {
  const { supabase, ready } = await startMember();
  const [asks] = await Promise.all([getBoothAsks(supabase), ready]);
  if (!asks.length) return null;
  return (
    <section aria-label="Waiting for your yes" className="mb-3 flex flex-col gap-3">
      {asks.map((ask) => (
        <AskCard key={ask.booth_id} ask={ask} />
      ))}
    </section>
  );
}
