"use client";

import { useEffect, useRef } from "react";
import { Sheet } from "@/app/components/Sheet";

/** One question for someone under 18, before they add a person nobody they know has added. */
export function KnowThem({ name, onYes, onNo }: { name: string; onYes: () => void; onNo: () => void }) {
  const sheet = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    sheet.current?.showModal();
  }, []);
  return (
    <Sheet label="Before you add them" sheet={sheet} onClose={onNo}>
      <div className="px-3 py-5 text-left">
        <h2 className="subtitle break-words">Do you know this person?</h2>
        <p className="mb-4 mt-1 break-words">
          You and {name} have no friends in common. Only add people you know outside the app.
        </p>
        <div className="flex flex-wrap gap-2">
          {/* The safe answer comes first, so it's where a keyboard or a screen reader starts. */}
          <button type="button" autoFocus onClick={() => sheet.current?.close()} className="btn btn-quiet">
            No, go back
          </button>
          <button type="button" onClick={onYes} className="btn btn-main">
            Yes, I know them
          </button>
        </div>
      </div>
    </Sheet>
  );
}
