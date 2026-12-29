"use client";

import { LETTERINGS } from "@/lib/paper";
import { PAPERS } from "@/lib/stickies";
import type { Paper, Words } from "@/types/database";

/** What a words card is written on, in what hand, how big and on which side. */
export function PaperPicker({ words, change }: { words: Words; change: (words: Words) => void }) {
  const papers = [null, ...(Object.keys(PAPERS) as Paper[])];
  const set = (next: Partial<Words>) => change({ ...words, ...next });
  const chip = (on: boolean) => `h-10 shrink-0 px-3 text-[15px] ${on ? "bg-tab text-on-tab" : "bg-track hover:bg-line"}`;
  const align = words.align ?? (words.paper ? "center" : "left");
  return (
    <div className="flex flex-col gap-1.5 border-b border-line py-2">
      <div role="group" aria-label="Paper" className="flex overflow-x-auto px-1.5 [scrollbar-width:none]">
        {papers.map((id) => (
          <button key={id ?? "plain"} type="button" aria-label={id ? PAPERS[id].name : "No paper"} aria-pressed={words.paper === id} onClick={() => set({ paper: id })} className="grid size-11 shrink-0 place-items-center">
            <span className={`size-7 rounded-full ${id ? PAPERS[id].style : "bg-paper"} ${words.paper === id ? "outline-2 outline-offset-2 outline-ink" : "border border-muted"}`} />
          </button>
        ))}
      </div>
      <div role="group" aria-label="Lettering" className="flex gap-1.5 overflow-x-auto px-3 [scrollbar-width:none]">
        {(Object.keys(LETTERINGS) as (keyof typeof LETTERINGS)[]).map((id) => {
          const on = (words.lettering ?? "plain") === id;
          return (
            <button key={id} type="button" aria-pressed={on} onClick={() => set({ lettering: id === "plain" ? null : id })} className={`${chip(on)} ${id}`}>
              {LETTERINGS[id]}
            </button>
          );
        })}
      </div>
      <div className="flex gap-4 overflow-x-auto px-3 [scrollbar-width:none]">
        <div role="group" aria-label="Text size" className="flex gap-1.5">
          {([["small", "Small", "text-[13px]"], [null, "Regular", "text-[17px]"], ["big", "Big", "text-[22px]"]] as const).map(([id, name, look]) => (
            <button key={name} type="button" aria-label={name} title={name} aria-pressed={words.size === id} onClick={() => set({ size: id })} className={`${chip(words.size === id)} w-11 !px-0 leading-none ${look}`}>
              A
            </button>
          ))}
        </div>
        <div role="group" aria-label="Side" className="flex gap-1.5">
          {(["left", "center"] as const).map((id) => (
            <button key={id} type="button" aria-label={id === "left" ? "To the left" : "In the middle"} title={id === "left" ? "To the left" : "In the middle"} aria-pressed={align === id} onClick={() => set({ align: id })} className={`${chip(align === id)} grid w-11 place-items-center !px-0`}>
              <span aria-hidden="true" className={`flex w-[18px] flex-col gap-[3px] ${id === "center" ? "items-center" : ""}`}>
                {["w-full", "w-2/3", "w-full", "w-1/2"].map((width, i) => (
                  <span key={i} className={`h-[1.5px] bg-current ${width}`} />
                ))}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
