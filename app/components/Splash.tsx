"use client";

import { useLayoutEffect, useRef } from "react";
import { Logo } from "@/app/components/Logo";
import { Wordmark } from "@/app/components/Wordmark";
import { takeArrival } from "@/lib/arrival";

const LENGTH = 1900;

/**
 * Plays once after logging in. How "Catalog" arrives depends on the look chosen
 * in Settings: the accent decides how the letters move, the mode how the tab does.
 * The logo's C is drawn first, in every look.
 * It never blocks the page underneath, and reduced motion skips it.
 */
export function Splash() {
  const splash = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = splash.current;
    if (!el || !takeArrival()) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    el.dataset.play = "";
    setTimeout(() => delete el.dataset.play, LENGTH);
  }, []);
  return (
    <div ref={splash} aria-hidden="true" className="splash">
      <Logo className="splash-logo size-16" />
      <div className="splash-tab">
        <Wordmark size="hero" letters />
      </div>
      <div className="splash-line" />
    </div>
  );
}
