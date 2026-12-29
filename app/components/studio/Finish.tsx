"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/app/components/Icon";
import { CaptionsTool, DrawTool, FrameTool, SpeedTool, StickersTool, TrimTool, WordsTool } from "@/app/components/studio/ItemTools";
import { AdjustTool, CropTool, FilterTool } from "@/app/components/studio/LookTools";
import { clock, Slide, Strip, Tools, type Tool } from "@/app/components/studio/Parts";
import { buzz } from "@/lib/haptics";
import { lengthOf, type Edit, type Item, type Source, type Stroke } from "@/lib/studio/edit";
import { boxOf, finishedSize, loadFonts, Painter, sizeOf, type Picture } from "@/lib/studio/paint";
import { MAX_VIDEO_SECONDS } from "@/lib/video";
import { Reel } from "@/lib/studio/reel";

const names = {
  filter: "Filters",
  adjust: "Adjust",
  words: "Words",
  captions: "Captions",
  stickers: "Stickers",
  draw: "Draw",
  frame: "Frame",
  crop: "Crop",
  trim: "Trim",
  speed: "Speed",
  sound: "Sound",
  cover: "Cover",
};
type Name = keyof typeof names;
const icons = {
  filter: "effects", adjust: "settings", words: "words", captions: "captions", stickers: "sticker", draw: "draw",
  frame: "frame", crop: "crop", trim: "cut", speed: "speed", sound: "sound", cover: "photo",
} as const;
const VIDEO_ONLY: Name[] = ["captions", "trim", "speed", "sound", "cover"];

/** A photo or video that's been taken or picked, and everything that can be done to it. */
export function Finish({
  source,
  edit,
  change,
  making,
  problem,
  back,
  onBack,
  onUse,
  onStop,
}: {
  source: Source;
  edit: Edit;
  change: (next: Partial<Edit> | ((now: Edit) => Partial<Edit>)) => void;
  /** How far along a finished video is, from 0 to 1. */
  making: number | null;
  problem?: string;
  back: string;
  onBack: () => void;
  onUse: () => void;
  onStop: () => void;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  const frameBox = useRef<HTMLDivElement>(null);
  const reel = useRef<Reel>(null);
  const picture = useRef<Picture>(null);
  const [tool, setTool] = useState<Name | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [pen, setPen] = useState({ color: "#ffffff", size: 0.016 });
  const [playing, setPlaying] = useState(true);
  const [time, setTime] = useState(edit.from);
  const [failed, setFailed] = useState(false);
  const isVideo = source.kind === "video";
  const length = isVideo ? lengthOf(source.clips) : 0;
  const selected = edit.items.find((item) => item.id === chosen);
  const live = useRef(edit);
  const busy = making !== null;
  const paused = useRef(false);
  useEffect(() => {
    live.current = edit;
    paused.current = busy;
  });

  useEffect(() => {
    const painter = new Painter();
    let frame = 0;
    let gone = false;
    let drawn: Edit | null = null;
    let ready = 0;
    let shownAt = -1;
    if (source.kind === "photo") {
      createImageBitmap(source.blob, { imageOrientation: "from-image" }).then(
        (bitmap) => {
          if (gone) return bitmap.close();
          picture.current = bitmap;
          ready++;
        },
        () => !gone && setFailed(true),
      );
    } else {
      reel.current = new Reel(source.clips, holder.current!);
      reel.current.seek(live.current.from);
      void reel.current.play();
    }
    // Lettering that arrives late has to be drawn again.
    void loadFonts().then(() => ready++);
    let drawnFor = -1;
    let drawnAt = "";
    const draw = () => {
      frame = requestAnimationFrame(draw);
      const to = canvas.current;
      const room = stage.current;
      const now = live.current;
      if (!to || !room) return;
      const reeling = reel.current;
      if (reeling) {
        if (paused.current) return;
        reeling.tick(now);
        picture.current = reeling.picture;
        const at = Math.round(reeling.time * 10) / 10;
        if (at !== shownAt) {
          shownAt = at;
          setTime(at);
        }
      }
      if (!picture.current) return;
      const size = finishedSize(sizeOf(picture.current), now, { short: 720 });
      const where = `${size.width}x${size.height}in${room.clientWidth}x${room.clientHeight}`;
      // A photo only needs drawing when something about it changed.
      if (!reeling && drawn === now && drawnFor === ready && drawnAt === where) return;
      drawn = now;
      drawnFor = ready;
      drawnAt = where;
      if (to.width !== size.width || to.height !== size.height) Object.assign(to, size);
      const scale = Math.min(room.clientWidth / size.width, room.clientHeight / size.height);
      const box = frameBox.current!.style;
      box.width = `${size.width * scale}px`;
      box.height = `${size.height * scale}px`;
      if (reeling) painter.paint(to, picture.current, now, reeling.time, reeling.clip);
      else painter.paint(to, picture.current, now);
    };
    draw();
    return () => {
      gone = true;
      cancelAnimationFrame(frame);
      painter.close();
      reel.current?.close();
      reel.current = null;
      if (picture.current instanceof ImageBitmap) picture.current.close();
      picture.current = null;
    };
  }, [source]);

  function play(on: boolean) {
    setPlaying(on);
    if (on) {
      reel.current?.unmute();
      void reel.current?.play();
    } else reel.current?.pause();
  }
  const seek = (to: number) => {
    play(false);
    reel.current?.seek(to);
  };
  const now = () => Math.round((reel.current?.time ?? 0) * 10) / 10;

  const update = (next: Partial<Item>) =>
    change((now) => ({ items: now.items.map((item) => (item.id === chosen ? ({ ...item, ...next } as Item) : item)) }));
  function add(item: Partial<Item> & Pick<Item, "kind">) {
    const id = crypto.randomUUID();
    const some = edit.items.length;
    const fresh = {
      id,
      x: 0.5,
      // Each new one lands a little lower, so they don't hide each other.
      y: 0.4 + (some % 4) * 0.1,
      size: 0.09,
      angle: 0,
      move: "still",
      from: 0,
      to: null,
      ...(item.kind === "words" ? { color: "#ffffff", text: "", font: "plain", backing: "none" } : { color: edit.accent }),
      ...item,
    } as Item;
    change({ items: [...edit.items, fresh].slice(-30) });
    setChosen(id);
  }
  function remove() {
    change({ items: edit.items.filter((item) => item.id !== chosen) });
    setChosen(null);
  }

  // Dragging, drawing, and pinching, all measured as shares of the picture.
  const fingers = useRef(new Map<number, [number, number]>());
  const grip = useRef<
    | { kind: "item"; id: string; at: [number, number]; item: Item; pair?: { apart: number; angle: number } }
    | { kind: "picture"; at: [number, number]; x: number; y: number; zoom: number; pair?: { apart: number; angle: number } }
    | { kind: "pen"; stroke: Stroke }
    | null
  >(null);
  const moved = useRef(false);
  const spot = (event: React.PointerEvent): [number, number] => {
    const box = frameBox.current!.getBoundingClientRect();
    return [(event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height];
  };
  const pair = () => {
    const [a, b] = [...fingers.current.values()];
    if (!a || !b) return undefined;
    return { apart: Math.hypot(a[0] - b[0], a[1] - b[1]), angle: (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI };
  };
  function under([x, y]: [number, number]) {
    const to = canvas.current!;
    return edit.items.findLast((item) => {
      const box = boxOf(item, edit, to.width, to.height);
      // Turned with the item, and never smaller than a fingertip.
      const turn = (-item.angle * Math.PI) / 180;
      const dx = (x - item.x) * to.width;
      const dy = (y - item.y) * to.height;
      const across = Math.abs(dx * Math.cos(turn) - dy * Math.sin(turn));
      const down = Math.abs(dx * Math.sin(turn) + dy * Math.cos(turn));
      return across < Math.max(box.width * to.width, 70) / 2 && down < Math.max(box.height * to.height, 70) / 2;
    });
  }
  function press(event: React.PointerEvent) {
    if (busy || !canvas.current) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    fingers.current.set(event.pointerId, [event.clientX, event.clientY]);
    if (fingers.current.size === 2 && grip.current && grip.current.kind !== "pen") {
      grip.current.pair = pair();
      if (grip.current.kind === "item") grip.current.item = edit.items.find((item) => item.id === chosen) ?? grip.current.item;
      return;
    }
    const at = spot(event);
    moved.current = false;
    if (tool === "draw") {
      const stroke = { ...pen, points: [at] };
      grip.current = { kind: "pen", stroke };
      change((now) => ({ strokes: [...now.strokes, stroke] }));
      return;
    }
    const item = tool === "crop" ? undefined : under(at);
    if (item) {
      grip.current = { kind: "item", id: item.id, at, item };
      setChosen(item.id);
    } else grip.current = { kind: "picture", at, x: edit.x, y: edit.y, zoom: edit.zoom };
  }
  function drag(event: React.PointerEvent) {
    const held = grip.current;
    if (!held || !fingers.current.has(event.pointerId)) return;
    fingers.current.set(event.pointerId, [event.clientX, event.clientY]);
    const [x, y] = spot(event);
    if (held.kind === "pen") {
      const stroke = { ...held.stroke, points: [...held.stroke.points, [x, y] as [number, number]] };
      held.stroke = stroke;
      change((now) => ({ strokes: [...now.strokes.slice(0, -1), stroke] }));
      return;
    }
    if (Math.hypot(x - held.at[0], y - held.at[1]) > 0.012) moved.current = true;
    if (!moved.current) return;
    const two = fingers.current.size === 2 ? pair() : undefined;
    if (held.kind === "item") {
      const next: Partial<Item> =
        two && held.pair
          ? {
              size: Math.min(0.5, Math.max(0.03, (held.item.size * two.apart) / held.pair.apart)),
              angle: ((held.item.angle + two.angle - held.pair.angle + 540) % 360) - 180,
            }
          : {
              x: Math.min(1, Math.max(0, held.item.x + x - held.at[0])),
              y: Math.min(1, Math.max(0, held.item.y + y - held.at[1])),
            };
      change((now) => ({ items: now.items.map((item) => (item.id === held.id ? ({ ...item, ...next } as Item) : item)) }));
    } else if (tool === "crop") {
      if (two && held.pair) change({ zoom: Math.min(4, Math.max(1, (held.zoom * two.apart) / held.pair.apart)) });
      else {
        const clamp = (n: number) => Math.min(1, Math.max(-1, n));
        change({ x: clamp(held.x + (x - held.at[0]) * 2), y: clamp(held.y + (y - held.at[1]) * 2) });
      }
    }
  }
  function release(event: React.PointerEvent) {
    fingers.current.delete(event.pointerId);
    const held = grip.current;
    if (fingers.current.size) return;
    grip.current = null;
    if (moved.current || !held || held.kind === "pen" || event.type === "pointercancel") return;
    if (held.kind === "item") {
      // A tap opens what it's made of.
      buzz();
      setTool(held.item.kind === "words" ? "words" : "stickers");
    } else if (tool === null || !isVideo) setChosen(null);
    if (held.kind === "picture" && isVideo && tool !== "crop") play(!playing);
  }

  const order = (Object.keys(names) as Name[]).filter((id) => isVideo || !VIDEO_ONLY.includes(id));
  const tools: Tool[] = order.map((id) => ({ id, label: names[id], icon: icons[id] }));
  const pickTool = (id: Name | null) => {
    setTool(id);
    if (id === "words" && selected?.kind !== "words") {
      const words = edit.items.findLast((item) => item.kind === "words");
      if (words) setChosen(words.id);
      else add({ kind: "words" });
    }
    if (id === "stickers" && selected?.kind !== "sticker") setChosen(null);
    if (id === "cover") seek(edit.cover);
  };
  const timing = isVideo ? { now, length } : undefined;
  return (
    <div className="flex h-full flex-col">
      <div className="relative min-h-0 flex-1 pt-[env(safe-area-inset-top)]">
        <div
          ref={stage}
          className="grid size-full touch-none place-items-center overflow-hidden"
          onPointerDown={press}
          onPointerMove={drag}
          onPointerUp={release}
          onPointerCancel={release}
        >
          <div ref={frameBox} className="relative">
            <canvas ref={canvas} width={2} height={2} role="img" aria-label={isVideo ? "Your video" : "Your photo"} className="size-full" />
            {selected && tool && !busy ? <Outline item={selected} edit={edit} canvas={canvas} /> : null}
          </div>
        </div>
        <div ref={holder} aria-hidden="true" className="pointer-events-none absolute bottom-0 left-0 size-px overflow-hidden opacity-0" />
        {failed ? <p className="absolute inset-0 grid place-items-center px-8 text-center">This browser can&apos;t open that one. Try another.</p> : null}
        <button type="button" onClick={onBack} disabled={busy} className="absolute left-0 top-0 z-20 mt-[env(safe-area-inset-top)] flex h-12 items-center gap-1.5 bg-black/40 pl-2.5 pr-3.5 hover:bg-black/60 disabled:opacity-40">
          <Icon name="left" className="size-5" />
          {back}
        </button>
        {busy ? null : <Tools tools={tools} chosen={tool} onPick={(id) => pickTool(id as Name)} />}
      </div>

      {tool && !busy ? (
        <Strip
          label={names[tool]}
          onDone={() => {
            // Words left empty would be nothing at all.
            change({ items: edit.items.filter((item) => item.kind !== "words" || item.text.trim()) });
            setTool(null);
            setChosen(null);
          }}
        >
          {tool === "filter" ? (
            <FilterTool edit={edit} change={change} picture={() => picture.current} />
          ) : tool === "adjust" ? (
            <AdjustTool edit={edit} change={change} />
          ) : tool === "words" ? (
            <WordsTool item={selected} update={update} add={add} onDelete={remove} time={timing} />
          ) : tool === "stickers" ? (
            <StickersTool item={selected} update={update} add={add} onDelete={remove} time={timing} />
          ) : tool === "captions" ? (
            <CaptionsTool edit={edit} change={change} now={now} seek={seek} />
          ) : tool === "draw" ? (
            <DrawTool pen={pen} setPen={setPen} edit={edit} change={change} />
          ) : tool === "frame" ? (
            <FrameTool edit={edit} change={change} />
          ) : tool === "crop" ? (
            <CropTool edit={edit} change={change} />
          ) : tool === "trim" ? (
            <TrimTool edit={edit} change={change} length={length} seek={seek} />
          ) : tool === "speed" ? (
            <SpeedTool edit={edit} change={change} />
          ) : tool === "sound" ? (
            <Slide
              label="Volume"
              value={edit.volume}
              onChange={(volume) => {
                change({ volume });
                if (volume) reel.current?.unmute();
              }}
            />
          ) : (
            <>
              <Slide
                label="Moment"
                min={edit.from}
                max={edit.to}
                step={0.1}
                value={Math.min(edit.to, Math.max(edit.from, edit.cover))}
                show={(n) => `${n.toFixed(1)}s`}
                onChange={(cover) => {
                  change({ cover });
                  seek(cover);
                }}
              />
              <p className="text-muted">This is the picture people see before they press play.</p>
            </>
          )}
        </Strip>
      ) : null}

      {problem ? (
        <p role="alert" className="bg-paper px-3 py-3 text-alert">
          {problem}
        </p>
      ) : null}
      <div className="flex items-center gap-3 px-3 pb-[calc(0.6rem+env(safe-area-inset-bottom))] pt-2.5">
        {busy ? (
          <>
            <span role="status" className="flex-1 tabular-nums">
              {isVideo ? `Getting your video ready, ${Math.round(making * 100)}%` : "Getting your photo ready"}
            </span>
            {isVideo ? (
              <button type="button" onClick={onStop} className="btn bg-white/15 hover:bg-white/25">
                Stop
              </button>
            ) : null}
          </>
        ) : (
          <>
            {isVideo ? (
              <>
                <button type="button" aria-label={playing ? "Pause" : "Play"} onClick={() => play(!playing)} className="grid size-11 shrink-0 place-items-center hover:bg-white/15">
                  <Icon name={playing ? "pause" : "play"} />
                </button>
                <input
                  type="range"
                  aria-label="Where you are in the video"
                  min={edit.from}
                  max={edit.to}
                  step={0.1}
                  value={Math.min(edit.to, Math.max(edit.from, time))}
                  onChange={(event) => seek(Number(event.target.value))}
                  className="h-11 min-w-0 flex-1 accent-tab"
                />
                <span className="shrink-0 text-[12.5px] tabular-nums">{clock(Math.min(MAX_VIDEO_SECONDS, (edit.to - edit.from) / edit.speed))}</span>
              </>
            ) : (
              <span className="flex-1" />
            )}
            <button type="button" onClick={onUse} disabled={failed} className="btn btn-main shrink-0">
              Use it
            </button>
          </>
        )}
      </div>
    </div>
  );
}

/** A dashed line around what's being changed. It isn't part of the picture. */
function Outline({ item, edit, canvas }: { item: Item; edit: Edit; canvas: React.RefObject<HTMLCanvasElement | null> }) {
  const line = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const to = canvas.current;
    const style = line.current?.style;
    if (!to || !style) return;
    const box = boxOf(item, edit, to.width, to.height);
    style.width = `${(box.width + 0.03) * 100}%`;
    style.height = `${box.height * 100 + 2}%`;
    style.left = `${item.x * 100}%`;
    style.top = `${item.y * 100}%`;
    style.transform = `translate(-50%, -50%) rotate(${item.angle}deg)`;
  });
  return <span ref={line} aria-hidden="true" className="pointer-events-none absolute border border-dashed border-white outline-1 outline-dashed outline-black/50" />;
}
