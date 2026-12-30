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

export type Look = { theme: "light" | "dark" | "auto"; accent: Color; size: "auto" | "regular" | "large" | "largest" };

export const LOOK_KEY = "catalog-look";
/** Read on the server, which lays the Drawer out. */
export const DRAWER_COOKIE = "catalog-drawer";
const PAPER = { light: "#ffffff", dark: "#121816" };

/** The pages you've been through in this tab, and which one you're on. For the way back. */
export type Trail = { at: number; paths: string[] };

/**
 * A browser won't say whether the page before this one was ours, so each one gets a number.
 * A page opened from outside starts again at 0.
 */
const trailScript = `(function(){var K="catalog-trail",h=history,p=function(u){return new URL(u||location.href,location.href).pathname},s=h.state,w=window.catalogsTrail={at:0,paths:[p()]};if(s&&s.catalogsAt>0){w.at=s.catalogsAt;try{w.paths=JSON.parse(sessionStorage.getItem(K))||[]}catch(e){w.paths=[]}}["push","replace"].forEach(function(k){var f=h[k+"State"].bind(h);h[k+"State"]=function(s,t,u){var n=k==="push"?w.at+1:w.at;f(Object.assign({},s,{catalogsAt:n}),t,u);w.at=n;if(k==="push")w.paths.length=n;w.paths[n]=p();try{sessionStorage.setItem(K,JSON.stringify(w.paths))}catch(e){}}});addEventListener("popstate",function(e){if(e.state&&e.state.catalogsAt>=0)w.at=e.state.catalogsAt},true)})();`;

/**
 * How much bigger the phone's own text size is than usual, as a number to multiply by.
 * iPhones say it through their system font. Android says it by name in newer browsers, and
 * the Android app already grows every word by itself. Anywhere else, it's the browser's
 * own font size.
 */
const phoneSizeScript = `function(){if(d.dataset.app==="android")return 1;var e=document.createElement("i"),g=function(c){e.style.cssText="position:absolute;visibility:hidden;"+c;return getComputedStyle(e)},n;d.appendChild(e);if(CSS.supports("-webkit-touch-callout","none")&&CSS.supports("font","-apple-system-body"))n=parseFloat(g("font:-apple-system-body").fontSize)/17;else{n=parseFloat(g("width:calc(100px * env(preferred-text-scale, 1))").width)/100;if(!n||n===1)n=parseFloat(g("font-size:medium").fontSize)/16}e.remove();return n>0?Math.min(2,Math.max(.85,n)):1}`;

/**
 * Runs before the first paint, so the page never flashes the wrong colors, or skips the
 * welcome. Also follows the phone when it goes dark, for people who chose that.
 */
export const lookScript = `try{var d=document.documentElement,q=matchMedia("(prefers-color-scheme: dark)"),r=function(){try{return JSON.parse(localStorage.getItem("${LOOK_KEY}")||"{}")}catch(e){return{}}},t=function(){var l=r(),k=l.theme==="dark"||(l.theme==="auto"&&q.matches)?"dark":"light",m=document.querySelector('meta[name="theme-color"]');d.dataset.theme=k;if(m)m.content=k==="dark"?"${PAPER.dark}":"${PAPER.light}"},l=r();t();document.addEventListener("DOMContentLoaded",t);${appScript}q.addEventListener("change",t);if(/^[a-z]+$/.test(l.accent||""))d.dataset.accent=l.accent;var z=${phoneSizeScript},y=function(){var s=r().size||"auto";d.dataset.size=/^[a-z]+$/.test(s)?s:"auto";if(d.dataset.size==="auto")d.style.setProperty("--read",z());else d.style.removeProperty("--read")};y();window.catalogsSize=y;document.addEventListener("visibilitychange",y);var w=Number(localStorage.getItem("catalog-notes"));if(w>=240&&w<=900)d.style.setProperty("--notes",w+"px");if(sessionStorage.getItem("${ARRIVAL_KEY}")){sessionStorage.removeItem("${ARRIVAL_KEY}");d.dataset.arriving=""}}catch(e){}try{${trailScript}}catch(e){}`;

export function readLook(): Look {
  let saved: Partial<Look> = {};
  try {
    saved = JSON.parse(localStorage.getItem(LOOK_KEY) || "{}");
  } catch {}
  const { theme, accent, size } = { ...document.documentElement.dataset, ...saved };
  return {
    theme: theme === "dark" || theme === "auto" ? theme : "light",
    accent: isColor(accent) ? accent : "pistachio",
    size: size === "regular" || size === "large" || size === "largest" ? size : "auto",
  };
}

export function applyLook(look: Look) {
  const root = document.documentElement;
  const theme = look.theme === "auto" ? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") : look.theme;
  root.dataset.theme = theme;
  root.dataset.accent = look.accent;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", PAPER[theme]);
  try {
    localStorage.setItem(LOOK_KEY, JSON.stringify(look));
  } catch {
    // Private browsing can refuse storage. The choice still lasts for this visit.
    root.dataset.size = look.size;
    if (look.size !== "auto") root.style.removeProperty("--read");
    return;
  }
  (window as { catalogsSize?: () => void }).catalogsSize?.();
}
