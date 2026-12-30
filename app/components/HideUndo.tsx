"use client";

import { useEffect, useState, useTransition } from "react";
import { unhideCard } from "@/app/actions/account";

const HIDDEN = "catalog-hidden";
const SECONDS = 12;

/** Call it once a card is hidden. The card takes its own menu away with it, so the offer sits with the frame. */
export const offerUndo = (id: string) => dispatchEvent(new CustomEvent(HIDDEN, { detail: id }));

export function HideUndo() {
  const [card, setCard] = useState<string | null>(null);
  const [said, setSaid] = useState<string>();
  const [resting, setResting] = useState(false);
  const [pending, start] = useTransition();
  useEffect(() => {
    const hidden = (event: Event) => {
      setCard((event as CustomEvent<string>).detail);
      setSaid(undefined);
    };
    addEventListener(HIDDEN, hidden);
    return () => removeEventListener(HIDDEN, hidden);
  }, []);
  // It waits for as long as a mouse or the keyboard is on it. After that, Settings can still undo it.
  useEffect(() => {
    if (!card || resting || pending) return;
    const timer = setTimeout(() => setCard(null), SECONDS * 1000);
    return () => clearTimeout(timer);
  }, [card, said, resting, pending]);

  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-[calc(61px+env(safe-area-inset-bottom))] z-30 px-2 pb-2 md:bottom-0 md:pb-4 md:pl-[88px] lg:pl-[200px]">
      {card ? (
        <div
          className="slip-in pointer-events-auto mx-auto flex max-w-md items-center justify-between gap-3 bg-ink pl-3.5 text-paper"
          onPointerEnter={() => setResting(true)}
          onPointerLeave={() => setResting(false)}
          onFocus={() => setResting(true)}
          onBlur={() => setResting(false)}
        >
          <span className="py-3">{said ?? "Hidden. They won't know."}</span>
          <button
            type="button"
            disabled={pending}
            className="min-h-11 px-3.5 font-medium underline decoration-2 underline-offset-4 focus-visible:-outline-offset-2 focus-visible:outline-paper"
            onClick={() =>
              start(async () => {
                const { error } = await unhideCard(card);
                if (error) setSaid(error);
                else setCard(null);
              })
            }
          >
            Undo
          </button>
        </div>
      ) : null}
    </div>
  );
}
