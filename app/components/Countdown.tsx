"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

function left(ms: number) {
  const minutes = Math.max(0, Math.ceil(ms / 60_000));
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const unit = (n: number, word: string) => (n ? `${n} ${word}${n === 1 ? "" : "s"}` : "");
  return (
    (days
      ? [unit(days, "day"), unit(hours, "hour")]
      : [unit(hours, "hour"), unit(minutes % 60, "minute")]
    )
      .filter(Boolean)
      .join(" ") || "a moment"
  );
}

/** Counts down to the opening, then reloads the page's data so it opens by itself. */
export function Countdown({ opensAt }: { opensAt: string }) {
  const router = useRouter();
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    const target = Date.parse(opensAt);
    let refreshes = 0;
    const tick = () => {
      const remaining = target - Date.now();
      setText(left(remaining));
      // Phone clocks can run ahead of the server's, so try a few times.
      if (remaining <= 0 && refreshes < 5) {
        refreshes++;
        router.refresh();
      }
    };
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 5_000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [opensAt, router]);
  return <>{text ? `Opens in ${text}` : "Sealed"}</>;
}
