"use client";

import { useEffect, useState } from "react";
import { listen } from "@/lib/live";
import { createClient } from "@/utils/supabase/client";

/** Who was asked and isn't here. It never says who said no, because nobody can tell. */
export function AskedToBooth({ boothId }: { boothId: string }) {
  const [names, setNames] = useState<string[]>([]);
  useEffect(() => {
    let gone = false;
    const look = async () => {
      const { data, error } = await createClient().rpc("asked_to_booth", { p_booth: boothId });
      if (!gone && !error) setNames((data as { id: string; name: string }[]).map((person) => person.name));
    };
    void look();
    const stop = listen("slip", (slip) => slip.booth_id === boothId && slip.fresh && void look());
    return () => {
      gone = true;
      stop();
    };
  }, [boothId]);
  if (!names.length) return null;
  return (
    <p className="shrink-0 border-b border-line px-3 py-2 text-[13px] text-muted">
      Asked to sit down: {names.join(", ")}. They join if they say yes.
    </p>
  );
}
