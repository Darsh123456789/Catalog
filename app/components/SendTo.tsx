"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BoothFace } from "@/app/components/BoothList";
import { boothName, getBooths, type Booth } from "@/lib/booth";
import { buzz } from "@/lib/haptics";
import { createClient } from "@/utils/supabase/client";

/** Passes a card into a booth. People there only see it if it's shared with them too. */
export function SendTo({ postId }: { postId: string }) {
  const [booths, setBooths] = useState<Booth[]>();
  const [sent, setSent] = useState<Record<string, "sending" | "sent" | "failed">>({});
  useEffect(() => {
    getBooths(createClient()).then(
      (all) => setBooths(all.filter((booth) => booth.open)),
      () => setBooths([]),
    );
  }, []);

  async function send(id: string) {
    buzz("sent");
    setSent((current) => ({ ...current, [id]: "sending" }));
    const supabase = createClient();
    const { data } = await supabase.auth.getSession();
    const { error } = await supabase
      .from("slips")
      .insert({ booth_id: id, user_id: data.session?.user.id, post_id: postId });
    setSent((current) => ({ ...current, [id]: error ? "failed" : "sent" }));
  }

  return (
    <div className="min-h-52 overflow-y-auto pb-2">
      <p className="px-3 pb-1 pt-3 text-muted">Only people who can already see this card will see it there.</p>
      {booths === undefined ? <p className="px-3 py-3 text-muted">Loading…</p> : null}
      <ul>
        {booths?.map((booth) => (
          <li key={booth.id} className="flex min-h-14 items-center gap-3 px-3">
            <BoothFace booth={booth} />
            <span className="min-w-0 flex-1 truncate">{boothName(booth)}</span>
            <button
              type="button"
              disabled={sent[booth.id] === "sending" || sent[booth.id] === "sent"}
              onClick={() => void send(booth.id)}
              className="btn btn-main"
            >
              {{ sending: "Sending…", sent: "Sent", failed: "Try again" }[sent[booth.id]] ?? "Send"}
            </button>
          </li>
        ))}
      </ul>
      <Link href={`/booth/new?card=${postId}`} className="flex min-h-12 items-center px-3 font-medium hover:bg-wash">
        Someone else
      </Link>
    </div>
  );
}
