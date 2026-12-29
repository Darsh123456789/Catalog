"use client";

import { useState } from "react";
import { Chips, clock, Inks, Slide } from "@/app/components/studio/Parts";
import { ReactionIcon } from "@/app/components/ReactionIcon";
import { REACTIONS, type ReactionKind } from "@/lib/reactions";
import {
  BACKINGS,
  FONTS,
  FRAMES,
  MOVES,
  spread,
  type Backing,
  type Edit,
  type Font,
  type Frame,
  type Item,
  type Move,
} from "@/lib/studio/edit";
import { MAX_VIDEO_SECONDS } from "@/lib/video";

type Change = (next: Partial<Edit>) => void;
const pairs = <T extends string>(from: Record<T, string>) => Object.entries(from) as [T, string][];
const fonts = (Object.keys(FONTS) as Font[]).map((id) => [id, FONTS[id][0]] as const);

/** When something is on screen, and how it arrives. Only videos have this. */
function Timing({ item, update, now, length }: { item: Item; update: (next: Partial<Item>) => void; now: () => number; length: number }) {
  return (
    <>
      <Chips label="How it arrives" options={pairs(MOVES).filter(([id]) => id !== "type" || item.kind === "words")} value={item.move} onPick={(move: Move) => update({ move })} />
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn btn-quiet" onClick={() => update({ from: now(), to: item.to !== null && item.to <= now() ? null : item.to })}>
          Show from here
        </button>
        <button type="button" className="btn btn-quiet" onClick={() => update({ to: now() > item.from + 0.2 ? now() : null })}>
          Hide from here
        </button>
        <span className="tabular-nums text-muted">
          {clock(item.from)} to {item.to === null ? "the end" : clock(Math.min(item.to, length))}
        </span>
      </div>
    </>
  );
}

function Placing({ item, update, onDelete }: { item: Item; update: (next: Partial<Item>) => void; onDelete: () => void }) {
  return (
    <>
      <Slide label="Size" min={0.03} max={0.32} step={0.005} value={item.size} show={(n) => String(Math.round(n * 300))} onChange={(size) => update({ size })} />
      <Slide label="Turn" min={-180} max={180} step={1} value={item.angle} show={(n) => `${Math.round(n)}°`} onChange={(angle) => update({ angle: Math.abs(angle) < 3 ? 0 : angle })} />
      <button type="button" className="btn btn-quiet self-start text-alert" onClick={onDelete}>
        Remove it
      </button>
    </>
  );
}

type ItemProps = {
  item: Item | undefined;
  update: (next: Partial<Item>) => void;
  add: (item: Partial<Item> & Pick<Item, "kind">) => void;
  onDelete: () => void;
  /** Set for videos. */
  time?: { now: () => number; length: number };
};

export function WordsTool({ item, update, add, onDelete, time }: ItemProps) {
  if (item?.kind !== "words") {
    return (
      <button type="button" className="btn btn-main self-start" onClick={() => add({ kind: "words" })}>
        Add words
      </button>
    );
  }
  return (
    <>
      <div className="flex items-start gap-2">
        <textarea
          key={item.id}
          value={item.text}
          autoFocus={!item.text}
          rows={1}
          maxLength={200}
          aria-label="Your words"
          placeholder="Your words"
          onChange={(event) => update({ text: event.target.value } as Partial<Item>)}
          className="field field-sizing-content max-h-24 resize-none"
        />
        <button type="button" className="btn btn-quiet shrink-0" onClick={() => add({ kind: "words" })}>
          Another
        </button>
      </div>
      <Chips label="Lettering" options={fonts} value={item.font} onPick={(font) => update({ font } as Partial<Item>)} />
      <Inks label="Color" value={item.color} onPick={(color) => update({ color })} />
      <Chips label="Behind the words" options={pairs(BACKINGS)} value={item.backing} onPick={(backing: Backing) => update({ backing } as Partial<Item>)} />
      {time ? <Timing item={item} update={update} {...time} /> : null}
      <Placing item={item} update={update} onDelete={onDelete} />
    </>
  );
}

const stamps = () => {
  const now = new Date();
  return [
    now.toLocaleDateString(undefined, { month: "long", day: "numeric" }),
    now.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }),
    now.toLocaleDateString(undefined, { weekday: "long" }),
  ];
};

export function StickersTool({ item, update, add, onDelete, time }: ItemProps) {
  const [dates] = useState(stamps);
  return (
    <>
      <div role="group" aria-label="Stickers" className="-mx-3 flex shrink-0 gap-1 overflow-x-auto px-3 [scrollbar-width:none]">
        {(Object.keys(REACTIONS) as ReactionKind[]).map((kind) => (
          <button key={kind} type="button" aria-label={REACTIONS[kind]} onClick={() => add({ kind: "sticker", sticker: kind } as Partial<Item> & { kind: "sticker" })} className="grid size-12 shrink-0 place-items-center bg-track hover:bg-line">
            <ReactionIcon kind={kind} className="size-8" />
          </button>
        ))}
      </div>
      <div role="group" aria-label="Date and time" className="-mx-3 flex shrink-0 gap-1.5 overflow-x-auto px-3 [scrollbar-width:none]">
        {dates.map((text) => (
          <button key={text} type="button" onClick={() => add({ kind: "words", text, backing: "tab", size: 0.065 } as Partial<Item> & { kind: "words" })} className="h-10 shrink-0 bg-track px-3 hover:bg-line">
            {text}
          </button>
        ))}
      </div>
      {item?.kind === "sticker" ? (
        <>
          <Inks label="Color" value={item.color} onPick={(color) => update({ color })} />
          {time ? <Timing item={item} update={update} {...time} /> : null}
          <Placing item={item} update={update} onDelete={onDelete} />
        </>
      ) : null}
    </>
  );
}

export function DrawTool({ pen, setPen, edit, change }: { pen: { color: string; size: number }; setPen: (pen: { color: string; size: number }) => void; edit: Edit; change: Change }) {
  return (
    <>
      <Inks label="Pen color" value={pen.color} onPick={(color) => setPen({ ...pen, color })} />
      <Slide label="Thickness" min={0.004} max={0.08} step={0.002} value={pen.size} show={(n) => String(Math.round(n * 500))} onChange={(size) => setPen({ ...pen, size })} />
      <div className="flex gap-2">
        <button type="button" className="btn btn-quiet" disabled={!edit.strokes.length} onClick={() => change({ strokes: edit.strokes.slice(0, -1) })}>
          Undo
        </button>
        <button type="button" className="btn btn-quiet" disabled={!edit.strokes.length} onClick={() => change({ strokes: [] })}>
          Erase it all
        </button>
      </div>
    </>
  );
}

export function FrameTool({ edit, change }: { edit: Edit; change: Change }) {
  return (
    <>
      <Chips label="Frame" options={pairs(FRAMES)} value={edit.frame} onPick={(frame: Frame) => change({ frame })} />
      {edit.frame === "card" || edit.frame === "print" ? (
        <input
          value={edit.frameText}
          maxLength={edit.frame === "card" ? 28 : 40}
          onChange={(event) => change({ frameText: event.target.value })}
          aria-label={edit.frame === "card" ? "What the tab says" : "What's written under it"}
          placeholder={edit.frame === "card" ? "What the tab says" : "Write under it"}
          className="field"
        />
      ) : null}
    </>
  );
}

export function CaptionsTool({ edit, change, now, seek }: { edit: Edit; change: Change; now: () => number; seek: (time: number) => void }) {
  const [text, setText] = useState("");
  const { captions } = edit;
  const update = (id: string, next: { text?: string; at?: number }) =>
    change({ captions: captions.map((item) => (item.id === id ? { ...item, ...next } : item)).sort((a, b) => a.at - b.at) });
  if (!captions.length) {
    const lines = text.split("\n").map((line) => line.trim()).filter(Boolean);
    return (
      <>
        <textarea
          value={text}
          onChange={(event) => setText(event.target.value)}
          rows={3}
          maxLength={2000}
          aria-label="Captions, one per line"
          placeholder="What's being said. Start a new line for each caption."
          className="field"
        />
        <button type="button" className="btn btn-main self-start" disabled={!lines.length} onClick={() => change({ captions: spread(lines, edit.from, edit.to) })}>
          Add captions
        </button>
      </>
    );
  }
  return (
    <>
      <Chips label="Look" options={pairs(BACKINGS)} value={edit.captionStyle} onPick={(captionStyle: Backing) => change({ captionStyle })} />
      <Chips
        label="Place"
        options={[["bottom", "Bottom"], ["middle", "Middle"], ["top", "Top"]] as const}
        value={edit.captionPlace}
        onPick={(captionPlace) => change({ captionPlace })}
      />
      <p className="text-muted">Play the video and press Now when a caption should start.</p>
      <ul className="flex flex-col gap-1.5">
        {captions.map((item) => (
          <li key={item.id} className="flex items-center gap-1.5">
            <button type="button" aria-label={`Go to ${clock(item.at)}`} onClick={() => seek(item.at)} className="h-11 w-11 shrink-0 bg-track text-[12.5px] tabular-nums hover:bg-line">
              {clock(item.at)}
            </button>
            <input value={item.text} maxLength={160} aria-label="Caption" onChange={(event) => update(item.id, { text: event.target.value })} className="field min-w-0" />
            <button type="button" className="btn btn-quiet shrink-0 px-2.5" onClick={() => update(item.id, { at: now() })}>
              Now
            </button>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-quiet" onClick={() => change({ captions: [...captions, { id: crypto.randomUUID(), text: "", at: now() }].sort((a, b) => a.at - b.at) })}>
          Add one here
        </button>
        <button type="button" className="btn btn-quiet" onClick={() => change({ captions: spread(captions.map((item) => item.text).filter((line) => line.trim()), edit.from, edit.to) })}>
          Space them evenly
        </button>
        <button
          type="button"
          className="btn btn-quiet text-alert"
          onClick={() => {
            setText(captions.map((item) => item.text).join("\n"));
            change({ captions: [] });
          }}
        >
          Take them off
        </button>
      </div>
    </>
  );
}

const SPEEDS = [["0.5", "Half"], ["1", "Normal"], ["1.5", "1.5x"], ["2", "Double"], ["3", "Triple"]] as const;
export function TrimTool({ edit, change, length, seek }: { edit: Edit; change: Change; length: number; seek: (time: number) => void }) {
  return (
    <>
      <Slide
        label="Starts at"
        max={length}
        step={0.1}
        value={edit.from}
        show={(n) => `${n.toFixed(1)}s`}
        onChange={(value) => {
          const from = Math.min(value, edit.to - 0.5);
          change({ from });
          seek(from);
        }}
      />
      <Slide
        label="Ends at"
        max={length}
        step={0.1}
        value={edit.to}
        show={(n) => `${n.toFixed(1)}s`}
        onChange={(value) => {
          const to = Math.max(value, edit.from + 0.5);
          change({ to });
          seek(Math.max(edit.from, to - 1));
        }}
      />
    </>
  );
}
export function SpeedTool({ edit, change }: { edit: Edit; change: Change }) {
  return (
    <>
      <Chips label="Speed" options={SPEEDS} value={String(edit.speed) as (typeof SPEEDS)[number][0]} onPick={(speed) => change({ speed: Number(speed) })} />
      {(edit.to - edit.from) / edit.speed > MAX_VIDEO_SECONDS + 0.5 ? (
        <p>Videos stop at one minute, so this keeps the first {Math.round(MAX_VIDEO_SECONDS * edit.speed)} seconds of it.</p>
      ) : null}
      {edit.speed === 1 ? null : <p className="text-muted">Voices sound {edit.speed > 1 ? "higher" : "lower"} at this speed.</p>}
    </>
  );
}
