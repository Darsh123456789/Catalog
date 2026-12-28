"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { markNotificationsRead } from "@/app/actions/catalogs";

/** Marks everything as read. New ones stay together until you leave, so nothing jumps while you read. */
export function MarkRead() {
  const router = useRouter();
  useEffect(() => {
    let marked = false;
    const timer = setTimeout(() => {
      marked = true;
      void markNotificationsRead();
    }, 1200);
    return () => {
      clearTimeout(timer);
      if (marked) router.refresh();
    };
  }, [router]);
  return null;
}
