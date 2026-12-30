import { appScript } from "@/lib/app";
import { ARRIVAL_KEY } from "@/lib/arrival";

/** The accent colors. Each is a tab and its darker shade, in globals.css under `data-accent`. */
export const COLORS = {
  pistachio: ["Pistachio", "#cfdd8b"],
  yellow: ["Yellow", "#ffcf24"],
  sky: ["Sky", "#a9d3ee"],
  rose: ["Rose", "#f3b8c4"],
  lilac: ["Lilac", "#cdbdf0"],
  apricot: ["Apricot", "#f8bd8f"],
  mint: ["Mint", "#a3dcc5"],
} as const;
export type Color = keyof typeof COLORS;
export const isColor = (value: unknown): value is Color => typeof value === "string" && value in COLORS;

export type Look = { theme: "light" | "dark" | "auto"; accent: Color; size: "regular" | "large" | "largest" };

export const LOOK_KEY = "catalog-look";
/** Read on the server, which lays the Drawer out. */
export const DRAWER_COOKIE = "catalog-drawer";
const PAPER = { light: "#ffffff", dark: "#121816" };

/**
 * Runs before the first paint, so the page never flashes the wrong colors, or skips the
 * welcome. Also follows the phone when it goes dark, for people who chose that.
 */
export const lookScript = `try{var d=document.documentElement,q=matchMedia("(prefers-color-scheme: dark)"),r=function(){try{return JSON.parse(localStorage.getItem("${LOOK_KEY}")||"{}")}catch(e){return{}}},t=function(){var l=r(),k=l.theme==="dark"||(l.theme==="auto"&&q.matches)?"dark":"light",m=document.querySelector('meta[name="theme-color"]');d.dataset.theme=k;if(m)m.content=k==="dark"?"${PAPER.dark}":"${PAPER.light}"},l=r();t();document.addEventListener("DOMContentLoaded",t);${appScript}q.addEventListener("change",t);if(/^[a-z]+$/.test(l.accent||""))d.dataset.accent=l.accent;if(/^[a-z]+$/.test(l.size||""))d.dataset.size=l.size;var w=Number(localStorage.getItem("catalog-notes"));if(w>=240&&w<=900)d.style.setProperty("--notes",w+"px");if(sessionStorage.getItem("${ARRIVAL_KEY}")){sessionStorage.removeItem("${ARRIVAL_KEY}");d.dataset.arriving=""}}catch(e){}`;

export function readLook(): Look {
  let saved: Partial<Look> = {};
  try {
    saved = JSON.parse(localStorage.getItem(LOOK_KEY) || "{}");
  } catch {}
  const { theme, accent, size } = { ...document.documentElement.dataset, ...saved };
  return {
    theme: theme === "dark" || theme === "auto" ? theme : "light",
    accent: isColor(accent) ? accent : "pistachio",
    size: size === "large" || size === "largest" ? size : "regular",
  };
}

export function applyLook(look: Look) {
  const root = document.documentElement;
  const theme = look.theme === "auto" ? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") : look.theme;
  root.dataset.theme = theme;
  root.dataset.accent = look.accent;
  root.dataset.size = look.size;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", PAPER[theme]);
  try {
    localStorage.setItem(LOOK_KEY, JSON.stringify(look));
  } catch {
    // Private browsing can refuse storage. The choice still lasts for this visit.
  }
}
