"use client";

import { LETTERINGS } from "@/lib/paper";
import { PAPERS } from "@/lib/stickies";
import type { Lettering, Paper } from "@/types/database";

/** What a words card is written on, and in what hand. */
export function PaperPicker({
  paper,
  lettering,
  setPaper,
  setLettering,
}: {
  paper: Paper | null;
  lettering: Lettering | null;
  setPaper: (paper: Paper | null) => void;
  setLettering: (lettering: Lettering | null) => void;
}) {
  const papers = [null, ...(Object.keys(PAPERS) as Paper[])];
  return (
    <div className="flex flex-col gap-1.5 border-b border-line py-2">
      <div role="group" aria-label="Paper" className="flex overflow-x-auto px-1.5 [scrollbar-width:none]">
        {papers.map((id) => (
          <button key={id ?? "plain"} type="button" aria-label={id ? PAPERS[id].name : "No paper"} aria-pressed={paper === id} onClick={() => setPaper(id)} className="grid size-11 shrink-0 place-items-center">
            <span className={`size-7 rounded-full ${id ? PAPERS[id].style : "bg-paper"} ${paper === id ? "outline-2 outline-offset-2 outline-ink" : "border border-muted"}`} />
          </button>
        ))}
      </div>
      <div role="group" aria-label="Lettering" className="flex gap-1.5 overflow-x-auto px-3 [scrollbar-width:none]">
        {(Object.keys(LETTERINGS) as (keyof typeof LETTERINGS)[]).map((id) => {
          const on = (lettering ?? "plain") === id;
          return (
            <button key={id} type="button" aria-pressed={on} onClick={() => setLettering(id === "plain" ? null : id)} className={`h-10 shrink-0 px-3 text-[15px] ${id} ${on ? "bg-tab text-on-tab" : "bg-track hover:bg-line"}`}>
              {LETTERINGS[id]}
            </button>
          );
        })}
      </div>
    </div>
  );
}
