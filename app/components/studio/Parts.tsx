"use client";

import { useRef, useState, type ReactNode } from "react";
import { Icon, type IconName } from "@/app/components/Icon";
import { Tab } from "@/app/components/Tab";
import { buzz } from "@/lib/haptics";
import { INKS } from "@/lib/studio/edit";

export type Tool = { id: string; label: string; icon: IconName; on?: boolean; run?: () => void };

const BUBBLE = 58;
const APART = 64;

/**
 * Where each bubble goes, measured from the button at the right edge: in a half circle to its
 * left. When they don't all fit, or the screen is short, a second arc opens outside the first.
 */
function arc(count: number, height: number) {
  const reach = Math.max(0, height / 2 - BUBBLE / 2);
  const spots: { x: number; y: number }[] = [];
  for (let radius = Math.min(152, Math.max(76, reach)); spots.length < count && radius < 700; radius += APART) {
    const half = Math.asin(Math.min(1, reach / radius));
    const room = Math.floor((2 * half * radius) / APART) + 1;
    const here = Math.min(room, count - spots.length);
    for (let i = 0; i < here; i++) {
      const spread = here === 1 ? 0 : Math.min(half, ((here - 1) * (APART + 6)) / radius / 2);
      const angle = here === 1 ? 0 : -spread + (2 * spread * i) / (here - 1);
      spots.push({ x: -Math.cos(angle) * radius, y: Math.sin(angle) * radius });
    }
  }
  return spots;
}

/** A round button that floats at the side. Every tool fans out from it, so the rest is picture. */
export function Tools({ tools, chosen, onPick, below = 0 }: { tools: Tool[]; chosen: string | null; onPick: (id: string | null) => void; below?: number }) {
  // How tall the space is while open, which decides the shape of the arc.
  const [height, setHeight] = useState<number | null>(null);
  const area = useRef<HTMLDivElement>(null);
  const open = height !== null;
  const spots = arc(tools.length, height ?? 600);
  return (
    <div
      ref={area}
      className="pointer-events-none absolute inset-x-0 top-[calc(env(safe-area-inset-top)+3.25rem)] z-20"
      style={{ bottom: below }}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        event.preventDefault();
        event.stopPropagation();
        setHeight(null);
      }}
    >
      {open ? <div aria-hidden="true" className="arc-dim pointer-events-auto fixed inset-0 bg-black/35" onPointerDown={() => setHeight(null)} /> : null}
      <div className="absolute right-3 top-1/2 size-14 -translate-y-1/2">
        {open
          ? tools.map((tool, i) => (
              <button
                key={tool.id}
                type="button"
                aria-pressed={tool.run ? Boolean(tool.on) : undefined}
                onClick={() => {
                  buzz();
                  if (tool.run) return tool.run();
                  setHeight(null);
                  onPick(tool.id);
                }}
                className={`arc-item pointer-events-auto absolute left-1/2 top-1/2 flex size-[58px] flex-col items-center justify-center gap-0.5 rounded-full text-[11px] leading-none shadow-[0_3px_14px_rgb(0_0_0/0.35)] transition-colors ${
                  tool.on || chosen === tool.id ? "bg-tab font-medium text-on-tab" : "bg-white text-[#1b2420] hover:bg-[#eef1ec]"
                }`}
                style={{ "--x": `${spots[i].x}px`, "--y": `${spots[i].y}px`, animationDelay: `${i * 16}ms` } as React.CSSProperties}
              >
                <Icon name={tool.icon} className="size-[21px]" />
                {tool.label}
              </button>
            ))
          : null}
        <button
          type="button"
          aria-label="Tools"
          aria-expanded={open}
          onClick={() => {
            buzz(open ? "tap" : "open");
            setHeight(open ? null : (area.current?.clientHeight ?? 600));
          }}
          className="pointer-events-auto absolute inset-0 grid place-items-center rounded-full bg-tab text-on-tab shadow-[0_3px_14px_rgb(0_0_0/0.35)] transition-transform active:scale-95"
        >
          <Icon name={open ? "close" : "effects"} className="size-6" />
        </button>
      </div>
    </div>
  );
}

/** One tool, in a slim strip under the picture. */
export function Strip({ label, onDone, children }: { label: string; onDone: () => void; children: ReactNode }) {
  return (
    <section aria-label={label} className="strip-in relative z-10 mx-auto w-full max-w-3xl text-ink">
      <div className="flex items-end justify-between pl-2.5">
        <Tab size="md" tone="paper">
          {label}
        </Tab>
        <button type="button" onClick={onDone} className="h-9 bg-paper px-3.5 font-medium hover:bg-wash">
          Done
        </button>
      </div>
      <div className="flex max-h-[38dvh] flex-col gap-2.5 overflow-y-auto bg-paper px-3 py-3">{children}</div>
    </section>
  );
}

export function Slide({
  label,
  value,
  min = 0,
  max = 1,
  step = 0.01,
  show = (n) => String(Math.round(n * 100)),
  onChange,
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  show?: (value: number) => string;
  onChange: (value: number) => void;
}) {
  return (
    <label className="flex min-h-9 items-center gap-3">
      <span className="w-24 shrink-0">{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="h-9 min-w-0 flex-1 accent-ink"
      />
      <span className="w-12 shrink-0 text-right tabular-nums text-muted">{show(value)}</span>
    </label>
  );
}

export function Chips<T extends string>({
  label,
  options,
  value,
  onPick,
}: {
  label: string;
  options: readonly (readonly [T, string])[];
  value: T | null;
  onPick: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="-mx-3 flex shrink-0 gap-1.5 overflow-x-auto px-3 [scrollbar-width:none]">
      {options.map(([id, name]) => (
        <button
          key={id}
          type="button"
          aria-pressed={value === id}
          onClick={() => onPick(id)}
          className={`h-10 shrink-0 px-3 ${value === id ? "bg-tab font-medium text-on-tab" : "bg-track hover:bg-line"}`}
        >
          {name}
        </button>
      ))}
    </div>
  );
}

const names = ["White", "Ink", "Pistachio", "Yellow", "Sky", "Rose", "Lilac", "Orange", "Red", "Green"];
export function Inks({ label, value, onPick }: { label: string; value: string; onPick: (color: string) => void }) {
  return (
    <div role="group" aria-label={label} className="-mx-3 flex shrink-0 gap-0.5 overflow-x-auto px-2 [scrollbar-width:none]">
      {INKS.map((color, i) => (
        <button key={color} type="button" aria-label={names[i]} aria-pressed={value === color} onClick={() => onPick(color)} className="grid size-10 shrink-0 place-items-center">
          <span
            className={`size-7 rounded-full ${value === color ? "outline-2 outline-offset-2 outline-ink" : "border border-muted"}`}
            style={{ backgroundColor: color }}
          />
        </button>
      ))}
    </div>
  );
}

export const clock = (seconds: number) => {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
};
