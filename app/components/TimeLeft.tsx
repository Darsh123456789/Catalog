"use client";

import { useEffect, useState } from "react";

export function TimeLeft({ until }: { until: string }) {
  const [text, setText] = useState("");
  useEffect(() => {
    const tick = () => {
      const minutes = Math.ceil((Date.parse(until) - Date.now()) / 60_000);
      setText(
        minutes <= 0
          ? "Time's up."
          : minutes < 60
            ? `${minutes} ${minutes === 1 ? "minute" : "minutes"} left.`
            : `${Math.round(minutes / 60)} ${Math.round(minutes / 60) === 1 ? "hour" : "hours"} left.`,
      );
    };
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 30_000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [until]);
  return <span className="tabular-nums">{text}</span>;
}
