"use client";

import { usePathname } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { closeYoungCard, type YoungCardName } from "@/app/components/young/actions";
import { Tab } from "@/app/components/Tab";

// Pages with room for a card. Never on top of a conversation, a photo being made or a call.
const PAGES = ["/", "/friends", "/me", "/booth", "/notifications", "/import", "/settings"];

/** The card itself: a tab, a few words and one button that puts it away. */
export function Shell({ card, title, done, children }: { card: YoungCardName; title: string; done: string; children: ReactNode }) {
  const pathname = usePathname();
  const [closed, setClosed] = useState(false);
  const [, start] = useTransition();
  if (closed || !PAGES.includes(pathname)) return null;
  return (
    <section aria-label={title} className="mx-auto mb-4 max-w-2xl pt-3 md:px-6 lg:pt-5">
      <div className="flex pl-2.5">
        <Tab size="md">{title}</Tab>
      </div>
      <div className="border-t-2 border-tab bg-wash px-3 pb-4 pt-3.5">
        {children}
        <button
          type="button"
          className="btn btn-ink mt-4"
          onClick={() => {
            // Gone at once. If saving fails, it's simply there again next time.
            setClosed(true);
            start(async () => void (await closeYoungCard(card)));
          }}
        >
          {done}
        </button>
      </div>
    </section>
  );
}
