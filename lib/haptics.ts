import { ask, shell } from "@/lib/app";

const KEY = "catalog-still";
const patterns = { tap: 12, open: 22, sent: [14, 50, 22] };

/** Vibration is on unless someone turned it off on this device. */
export function hapticsOn() {
  try {
    return localStorage.getItem(KEY) !== "1";
  } catch {
    return true;
  }
}

export function setHaptics(on: boolean) {
  try {
    if (on) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, "1");
  } catch {}
}

/**
 * A small tap you can feel. Call it straight from a tap, because phones ignore it
 * otherwise. Android has a vibration API. iPhones don't, but flipping a native
 * switch ticks on some iOS versions, so one is flipped off screen.
 */
export function buzz(kind: keyof typeof patterns = "tap") {
  if (!hapticsOn() || !matchMedia("(pointer: coarse)").matches) return;
  if (shell()) {
    if (kind === "sent") void ask("Haptics", "notification", { type: "SUCCESS" });
    else void ask("Haptics", "impact", { style: kind === "open" ? "MEDIUM" : "LIGHT" });
    return;
  }
  if ("vibrate" in navigator) {
    navigator.vibrate(patterns[kind]);
    return;
  }
  const label = document.createElement("label");
  label.ariaHidden = "true";
  label.style.display = "none";
  const input = document.createElement("input");
  input.type = "checkbox";
  input.setAttribute("switch", "");
  label.append(input);
  document.head.append(label);
  label.click();
  label.remove();
}
