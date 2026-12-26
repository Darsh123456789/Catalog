"use client";

import { useEffect } from "react";
import { markNotificationsRead } from "@/app/actions/catalogs";

/** Leaves unread items bold for a moment, then marks everything on the page as read. */
export function MarkRead() {
  useEffect(() => {
    const timer = setTimeout(() => void markNotificationsRead(), 1500);
    return () => clearTimeout(timer);
  }, []);
  return null;
}
