"use client";

import { useEffect, useState } from "react";
import { listen } from "@/lib/live";
import { createClient } from "@/utils/supabase/client";

/** How many booths have something new. Keeps itself up to date. */
export function BoothDot({ start, me }: { start: number; me: string }) {
  const [count, setCount] = useState(start);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const look = () => {
      clearTimeout(timer);
      // A moment's pause lets an open conversation mark itself read first.
      timer = setTimeout(async () => {
        const { data, error } = await createClient().rpc("booths_waiting");
        if (error) return;
        setCount(data as number);
        if ("setAppBadge" in navigator) void navigator.setAppBadge(data as number).catch(() => {});
      }, 500);
    };
    const stops = [
      listen("slip", (slip) => slip.fresh && slip.user_id !== me && look()),
      listen("read", (read) => read.user_id === me && look()),
      listen("sync", look),
    ];
    return () => {
      clearTimeout(timer);
      stops.forEach((stop) => stop());
    };
  }, [me]);
  if (!count) return null;
  return (
    <span data-count={count} className="absolute -right-2 -top-1.5 grid h-[17px] min-w-[17px] place-items-center rounded-full bg-ink px-1 text-[11px] font-medium leading-none tabular-nums text-paper">
      {count}
      <span className="sr-only"> with something new</span>
    </span>
  );
}
