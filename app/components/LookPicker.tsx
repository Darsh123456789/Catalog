"use client";

import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { Choice, Swatches } from "@/app/components/Swatches";
import { applyLook, DRAWER_COOKIE, readLook, type Look } from "@/lib/look";

const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
// A string, so React can tell when the choice has really changed.
const current = () => JSON.stringify(readLook());

export function LookPicker({ drawer }: { drawer: "cards" | "grid" }) {
  const router = useRouter();
  const saved = useSyncExternalStore(subscribe, current, () => "");
  const [laid, setLaid] = useState(drawer);
  const look: Partial<Look> = saved ? JSON.parse(saved) : {};
  const change = (next: Partial<Look>) => {
    applyLook({ ...readLook(), ...next });
    listeners.forEach((listener) => listener());
  };
  return (
    <div className="flex flex-col gap-5">
      <Choice
        legend="Mode"
        name="theme"
        options={[["light", "Light"], ["dark", "Dark"], ["auto", "Match my phone"]] as const}
        value={look.theme}
        onChange={(theme) => change({ theme })}
      />
      <Swatches label="Your color" name="accent" value={look.accent} onChange={(accent) => accent && change({ accent })} />
      <Choice
        legend="Size of the words on cards, notes and slips"
        name="size"
        options={[["auto", "Same as my phone"], ["regular", "Regular"], ["large", "Large"], ["largest", "Largest"]] as const}
        value={look.size}
        onChange={(size) => change({ size })}
      />
      <Choice
        legend="Your Drawer"
        name="drawer"
        options={[["cards", "One card at a time"], ["grid", "Grid"]] as const}
        value={laid}
        onChange={(next) => {
          setLaid(next);
          document.cookie = `${DRAWER_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
          router.refresh();
        }}
      />
      <p className="text-muted">Saved on this device.</p>
    </div>
  );
}
