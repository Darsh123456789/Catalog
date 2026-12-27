"use client";

import { useSyncExternalStore } from "react";
import { applyLook, readLook, type Look } from "@/lib/look";

const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
// A string, so React can tell when the choice has really changed.
const current = () => Object.values(readLook()).join(" ");

const themes = [
  { value: "light", label: "Light", swatch: "bg-white" },
  { value: "dark", label: "Dark", swatch: "bg-[#121816]" },
] as const;
const accents = [
  { value: "pistachio", label: "Pistachio", swatch: "bg-[#cfdd8b]" },
  { value: "yellow", label: "Yellow", swatch: "bg-[#ffcf24]" },
] as const;

export function LookPicker() {
  const saved = useSyncExternalStore(subscribe, current, () => "");
  const [theme, accent] = saved.split(" ");
  const change = (next: Partial<Look>) => {
    applyLook({ ...readLook(), ...next });
    listeners.forEach((listener) => listener());
  };
  return (
    <div className="flex flex-col gap-4">
      <Choice legend="Mode" name="theme" options={themes} chosen={theme} onChange={(value) => change({ theme: value })} />
      <Choice legend="Color" name="accent" options={accents} chosen={accent} onChange={(value) => change({ accent: value })} />
      <p className="text-muted">Saved on this device.</p>
    </div>
  );
}

function Choice<T extends string>({
  legend,
  name,
  options,
  chosen,
  onChange,
}: {
  legend: string;
  name: string;
  options: readonly { value: T; label: string; swatch: string }[];
  chosen: string | undefined;
  onChange: (value: T) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-2">{legend}</legend>
      <div className="grid grid-cols-2 gap-2">
        {options.map(({ value, label, swatch }) => (
          <label
            key={value}
            className="flex min-h-12 cursor-pointer items-center gap-3 border border-line px-3 hover:border-ink has-checked:border-ink has-checked:font-medium has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink"
          >
            <input
              type="radio"
              name={name}
              checked={chosen === value}
              onChange={() => onChange(value)}
              className="sr-only"
            />
            <span aria-hidden="true" className={`size-6 rounded-full border border-muted ${swatch}`} />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
