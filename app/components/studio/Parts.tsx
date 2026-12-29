"use client";

import { useState, type ReactNode } from "react";
import { Icon, type IconName } from "@/app/components/Icon";
import { Tab } from "@/app/components/Tab";
import { buzz } from "@/lib/haptics";
import { INKS } from "@/lib/studio/edit";

export type Tool = { id: string; label: string; icon: IconName; on?: boolean; run?: () => void };

/** The arrow in the corner. Every tool is behind it, so the rest of the screen is the picture. */
export function Tools({ tools, chosen, onPick }: { tools: Tool[]; chosen: string | null; onPick: (id: string | null) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div
      className="absolute right-0 top-0 z-20 pt-[env(safe-area-inset-top)] text-ink"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
      }}
    >
      <button
        type="button"
        aria-label="Tools"
        aria-expanded={open}
        onClick={() => {
          buzz();
          setOpen(!open);
        }}
        className="ml-auto grid size-12 place-items-center bg-tab text-on-tab hover:bg-tab-deep"
      >
        <Icon name="down" className={`size-6 transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
      </button>
      {open ? (
        <ul className="tools max-h-[calc(100dvh-9rem)] w-48 overflow-y-auto bg-paper">
          {tools.map((tool) => (
            <li key={tool.id} className="border-b border-line last:border-0">
              <button
                type="button"
                aria-pressed={tool.run ? Boolean(tool.on) : undefined}
                onClick={() => {
                  buzz();
                  if (tool.run) return tool.run();
                  setOpen(false);
                  onPick(tool.id);
                }}
                className={`flex min-h-11 w-full items-center gap-3 px-3 text-left hover:bg-wash ${chosen === tool.id ? "font-medium" : ""}`}
              >
                <Icon name={tool.icon} filled={Boolean(tool.on)} className="size-[21px]" />
                <span className="flex-1">{tool.label}</span>
                {tool.run ? <span className="text-[12.5px] text-muted">{tool.on ? "On" : "Off"}</span> : null}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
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
