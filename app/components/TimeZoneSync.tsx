"use client";

import { useEffect } from "react";
import { setTimeZone } from "@/app/actions/account";

export function TimeZoneSync({ stored }: { stored: string }) {
  useEffect(() => {
    const here = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (here && here !== stored) void setTimeZone(here);
  }, [stored]);
  return null;
}
