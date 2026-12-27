import { ARRIVAL_KEY } from "@/lib/arrival";

export type Look = { theme: "light" | "dark"; accent: "pistachio" | "yellow" };

export const LOOK_KEY = "catalog-look";
const PAPER = { light: "#ffffff", dark: "#121816" };

/** Runs before the first paint, so the page never flashes the wrong colors, or skips the welcome. */
export const lookScript = `try{var l=JSON.parse(localStorage.getItem("${LOOK_KEY}")||"{}"),d=document.documentElement;if(l.theme==="dark"){d.dataset.theme="dark"}if(l.accent==="yellow"){d.dataset.accent="yellow"}if(sessionStorage.getItem("${ARRIVAL_KEY}")){sessionStorage.removeItem("${ARRIVAL_KEY}");d.dataset.arriving=""}}catch(e){}`;

export function readLook(): Look {
  const { theme, accent } = document.documentElement.dataset;
  return {
    theme: theme === "dark" ? "dark" : "light",
    accent: accent === "yellow" ? "yellow" : "pistachio",
  };
}

export function applyLook(look: Look) {
  const root = document.documentElement;
  root.dataset.theme = look.theme;
  root.dataset.accent = look.accent;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", PAPER[look.theme]);
  try {
    localStorage.setItem(LOOK_KEY, JSON.stringify(look));
  } catch {
    // Private browsing can refuse storage. The choice still lasts for this visit.
  }
}
