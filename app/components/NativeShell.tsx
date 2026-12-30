"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { paths, type IconName } from "@/app/components/Icon";
import { ask, hear, shell } from "@/lib/app";
import { emptyWidgets, fillWidgets } from "@/lib/widgets";

const tabs: { id: string; title: string; icon: IconName; fills: boolean }[] = [
  { id: "/", title: "Drawer", icon: "drawer", fills: true },
  { id: "/booth", title: "Booth", icon: "booth", fills: false },
  { id: "/create", title: "Post", icon: "add", fills: false },
  { id: "/friends", title: "Regulars", icon: "regulars", fills: true },
  { id: "/me", title: "You", icon: "you", fills: true },
];
/** Anything that covers the whole page, or has its own row of buttons at the bottom. */
const COVERS = "dialog[open], .stage, .booth-frame";
const SIZE = 25;

/** Any color as #rrggbb, the one way of writing it that both phones read. */
function hex(color: string) {
  const pen = document.createElement("canvas").getContext("2d")!;
  pen.fillStyle = color;
  return pen.fillStyle;
}

/** One of the site's own icons as a small picture, which is what the phone's bar takes. */
function draw(name: IconName, ink: string, fill: string | null, scale: number) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = Math.round(SIZE * scale);
  const pen = canvas.getContext("2d")!;
  pen.scale(canvas.width / 24, canvas.width / 24);
  pen.lineWidth = 1.4;
  pen.lineCap = pen.lineJoin = "round";
  pen.strokeStyle = ink;
  const shape = new Path2D(paths[name]);
  if (fill) {
    pen.fillStyle = fill;
    pen.fill(shape);
  }
  pen.stroke(shape);
  return canvas.toDataURL("image/png").split(",")[1];
}

/**
 * Runs the phone's own bar in the apps. The site's bar is still on the page, unseen: this
 * reads what it says and presses its links, so both kinds of bar always agree.
 */
export function NativeShell() {
  const router = useRouter();
  useEffect(() => {
    if (!shell()) return;
    const root = document.documentElement;
    const wide = matchMedia("(min-width: 48rem)");
    const link = (id: string) => document.querySelector<HTMLAnchorElement>(`.site-nav a[href="${id}"]`);
    let typing = false;
    let dressed = "";
    let at = "";
    let drawn = "";
    let said = "";
    let queued = 0;

    const look = () => {
      queued = 0;
      const css = getComputedStyle(root);
      const [ink, paper, tab] = ["--ink", "--paper", "--tab"].map((name) => hex(css.getPropertyValue(name).trim()));
      const dark = root.dataset.theme === "dark";
      if (drawn !== ink + tab) {
        drawn = ink + tab;
        const scale = Math.max(2, Math.ceil(devicePixelRatio));
        void ask("CatalogsBar", "icons", {
          scale,
          tabs: tabs.map(({ id, title, icon, fills }) => ({
            id,
            title,
            icon: draw(icon, ink, null, scale),
            selectedIcon: draw(icon, ink, fills ? tab : null, scale),
          })),
        });
        void ask("SystemBars", "setStyle", { style: dark ? "DARK" : "LIGHT" });
      }
      // The widgets wear your colors too.
      const { theme, accent } = root.dataset;
      if (dressed && dressed !== `${theme} ${accent}` && link("/")) void fillWidgets(true);
      dressed = `${theme} ${accent}`;
      const covered = [...document.querySelectorAll(COVERS)].some((el) => el.checkVisibility());
      const now = {
        hidden: typing || wide.matches || covered || !link("/"),
        selected: tabs.find(({ id }) => link(id)?.ariaCurrent === "page")?.id ?? "",
        badges: Object.fromEntries(
          tabs.map(({ id }) => [id, Number(link(id)?.querySelector<HTMLElement>("[data-count]")?.dataset.count ?? 0)]),
        ),
        ink,
        paper,
        dark,
      };
      const text = JSON.stringify(now);
      if (text === said) return;
      // Coming to the Drawer is when what's newest, and who you've blocked, is freshest.
      if (now.selected === "/" && at !== "/") void fillWidgets();
      at = now.selected;
      said = text;
      void ask("CatalogsBar", "update", now);
    };
    const soon = () => {
      queued ||= requestAnimationFrame(look);
    };

    const watcher = new MutationObserver(soon);
    watcher.observe(root, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["open", "aria-current", "data-count", "data-theme", "data-accent", "style", "hidden"],
    });
    wide.addEventListener("change", soon);
    const keys = (up: boolean) => () => {
      typing = up;
      soon();
    };
    const [up, down] = [keys(true), keys(false)];
    addEventListener("keyboardWillShow", up);
    addEventListener("keyboardWillHide", down);

    const heard = [
      hear("CatalogsBar", "tab", ({ id }: { id: string }) => {
        const to = link(id);
        if (to?.ariaCurrent === "page") scrollTo({ top: 0, behavior: "smooth" });
        to?.click();
      }),
      hear("CatalogsBar", "pull", () => {
        router.refresh();
        void fillWidgets(true);
        setTimeout(() => void ask("CatalogsBar", "refreshed"), 900);
      }),
      // A tap on a Home Screen widget. Through the router, so it can't cut off a call.
      hear("CatalogsWidgets", "open", ({ path }: { path: string }) => {
        if (/^\/(?!\/)/.test(path)) router.push(path);
      }),
      // Android's back button and back swipe.
      hear("App", "backButton", ({ canGoBack }: { canGoBack: boolean }) => {
        const open = [...document.querySelectorAll<HTMLDialogElement>("dialog[open]")].at(-1);
        if (open) {
          if (open.dispatchEvent(new Event("cancel", { cancelable: true }))) open.close();
        } else if (canGoBack && location.pathname !== "/") history.back();
        else void ask("App", "minimizeApp");
      }),
    ];
    const awake = () => {
      if (document.visibilityState === "visible" && link("/")) void fillWidgets();
    };
    document.addEventListener("visibilitychange", awake);
    look();
    // The log in page is the one place that's certain nobody is signed in.
    if (location.pathname === "/login") void emptyWidgets();
    // Two frames on, the page is really there, and the opening screen can go.
    requestAnimationFrame(() => requestAnimationFrame(() => void ask("SplashScreen", "hide", { fadeOutDuration: 220 })));
    return () => {
      watcher.disconnect();
      document.removeEventListener("visibilitychange", awake);
      cancelAnimationFrame(queued);
      wide.removeEventListener("change", soon);
      removeEventListener("keyboardWillShow", up);
      removeEventListener("keyboardWillHide", down);
      for (const stop of heard) stop();
    };
  }, [router]);
  return null;
}
