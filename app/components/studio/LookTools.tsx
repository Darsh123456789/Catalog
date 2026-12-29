"use client";

import { useEffect, useRef } from "react";
import { Chips, Slide } from "@/app/components/studio/Parts";
import { LENSES, type LensName } from "@/lib/lens";
import { ADJUSTMENTS, newEdit, ONE_WAY, SHAPES, type Adjust, type Edit, type Shape } from "@/lib/studio/edit";
import { Painter, type Picture } from "@/lib/studio/paint";

type Change = (next: Partial<Edit>) => void;
const lenses = Object.keys(LENSES) as LensName[];

/** Every filter, shown on what's in front of you. */
export function FilterTool({ edit, change, picture }: { edit: Edit; change: Change; picture: () => Picture | null }) {
  const row = useRef<HTMLDivElement>(null);
  const look = useRef(picture);
  useEffect(() => {
    look.current = picture;
  });
  useEffect(() => {
    // One picture for all of them, taken when the strip opens. The camera can take a moment.
    let painter: Painter | null = null;
    const timer = setInterval(() => {
      const now = look.current();
      if (!now || !row.current) return;
      clearInterval(timer);
      painter = new Painter();
      for (const canvas of row.current.querySelectorAll("canvas")) {
        painter.paint(canvas, now, { ...newEdit("#cfdd8b"), filter: canvas.dataset.filter as LensName });
      }
      painter.close();
      painter = null;
    }, 60);
    return () => {
      clearInterval(timer);
      painter?.close();
    };
  }, []);
  return (
    <>
      <div ref={row} role="group" aria-label="Filter" className="-mx-3 flex shrink-0 items-start gap-2 overflow-x-auto px-3 [scrollbar-width:none]">
        {lenses.map((id) => (
          <button key={id} type="button" aria-pressed={edit.filter === id} onClick={() => change({ filter: id })} className="w-[62px] shrink-0 text-left">
            <canvas data-filter={id} width={124} height={156} className={`h-[78px] w-[62px] bg-track ${edit.filter === id ? "outline-2 -outline-offset-2 outline-tab ring-2 ring-ink" : ""}`} />
            <span className={`mt-1 block text-[12px] leading-tight ${edit.filter === id ? "font-medium" : "text-muted"}`}>{LENSES[id]}</span>
          </button>
        ))}
      </div>
      {edit.filter === "none" ? null : <Slide label="Strength" value={edit.strength} onChange={(strength) => change({ strength })} />}
    </>
  );
}

export function AdjustTool({ edit, change }: { edit: Edit; change: Change }) {
  return (
    <>
      {(Object.keys(ADJUSTMENTS) as (keyof Adjust)[]).map((id) => (
        <Slide
          key={id}
          label={ADJUSTMENTS[id]}
          min={ONE_WAY.includes(id) ? 0 : -1}
          value={edit.adjust[id]}
          onChange={(value) => change({ adjust: { ...edit.adjust, [id]: Math.abs(value) < 0.03 ? 0 : value } })}
        />
      ))}
      <button type="button" className="btn btn-quiet self-start" onClick={() => change({ adjust: newEdit("").adjust })}>
        Put it all back
      </button>
    </>
  );
}

export const shapes = (Object.keys(SHAPES) as Shape[]).map((id) => [id, SHAPES[id][0]] as const);

export function CropTool({ edit, change }: { edit: Edit; change: Change }) {
  return (
    <>
      <Chips label="Shape" options={shapes} value={edit.shape} onPick={(shape) => change({ shape, x: 0, y: 0 })} />
      <Slide label="Zoom" min={1} max={4} value={edit.zoom} show={(n) => `${n.toFixed(1)}x`} onChange={(zoom) => change({ zoom })} />
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn btn-quiet" onClick={() => change({ turns: (edit.turns + 1) % 4 })}>
          Turn it
        </button>
        <button type="button" className="btn btn-quiet" onClick={() => change({ mirror: !edit.mirror })}>
          Mirror it
        </button>
        <span className="text-muted">Drag the picture to move it.</span>
      </div>
    </>
  );
}
