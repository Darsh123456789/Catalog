"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { paths, type IconName } from "@/app/components/Icon";
import { ask, shell } from "@/lib/app";
import { savePhone } from "@/lib/push";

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
    const app = shell();
    if (!app) return;
    const root = document.documentElement;
    const wide = matchMedia("(min-width: 48rem)");
    const link = (id: string) => document.querySelector<HTMLAnchorElement>(`.site-nav a[href="${id}"]`);
    let typing = false;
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
      app.addListener("CatalogsBar", "tab", ({ id }: { id: string }) => {
        const to = link(id);
        if (to?.ariaCurrent === "page") scrollTo({ top: 0, behavior: "smooth" });
        to?.click();
      }),
      app.addListener("CatalogsBar", "pull", () => {
        router.refresh();
        setTimeout(() => void ask("CatalogsBar", "refreshed"), 900);
      }),
      // A tapped notification, or a shortcut on the app's icon.
      app.addListener("CatalogsPhone", "open", ({ url }: { url: string }) => {
        if (/^\/(?!\/)/.test(url)) router.push(url);
      }),
      app.addListener("CatalogsPhone", "token", (phone: Parameters<typeof savePhone>[0]) => {
        void savePhone(phone).catch(() => {});
      }),
      // Android's back button and back swipe.
      app.addListener("App", "backButton", ({ canGoBack }: { canGoBack: boolean }) => {
        const open = [...document.querySelectorAll<HTMLDialogElement>("dialog[open]")].at(-1);
        if (open) {
          if (open.dispatchEvent(new Event("cancel", { cancelable: true }))) open.close();
        } else if (canGoBack && location.pathname !== "/") history.back();
        else void ask("App", "minimizeApp");
      }),
    ];
    look();
    // Two frames on, the page is really there, and the opening screen can go.
    requestAnimationFrame(() => requestAnimationFrame(() => void ask("SplashScreen", "hide", { fadeOutDuration: 220 })));
    return () => {
      watcher.disconnect();
      cancelAnimationFrame(queued);
      wide.removeEventListener("change", soon);
      removeEventListener("keyboardWillShow", up);
      removeEventListener("keyboardWillHide", down);
      for (const one of heard) void one.remove();
    };
  }, [router]);
  return null;
}
