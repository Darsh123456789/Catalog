"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { loadAhead, wasAhead } from "@/lib/ahead";
import { keepPhotos, tidyMyPhotos } from "@/lib/keep";

/**
 * Keeps the main tabs loaded so they open at once. One that was loaded ahead
 * shows as it was, then brings itself up to date.
 */
export function Fresh() {
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => {
    // After the page has slid in, so nothing gets in the way of that. Going to where you
    // already are updates this page alone. `refresh` would forget the other tabs too.
    const update = wasAhead(pathname)
      ? setTimeout(() => {
          if (location.pathname === pathname) router.replace(pathname + location.search, { scroll: false });
        }, 320)
      : undefined;
    const stop = loadAhead(router, pathname);
    return () => {
      clearTimeout(update);
      stop();
    };
  }, [pathname, router]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void keepPhotos();
      void tidyMyPhotos();
    }, 2500);
    return () => clearTimeout(timer);
  }, []);
  return null;
}
