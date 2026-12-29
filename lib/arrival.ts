/** Set on <html> before the first paint of the next page. See lib/look.ts. */
export const ARRIVAL_KEY = "catalog-arrived";

const EASE = "cubic-bezier(0.22, 0.8, 0.24, 1)";
export const LOGO_SIZE = 132;
/** How far above the middle of the screen the logo's middle sits. The caption goes below. */
const LIFT = 34;

const middle = (box: DOMRect) => ({ x: box.left + box.width / 2, y: box.top + box.height / 2 });

/**
 * After the right password: everything else fades, "Catalogs" and its caption slide to
 * the middle, and the letters curl round into the logo's seven tabs. The next
 * page opens on that same picture and fades it away.
 *
 * Pistachio: the letters follow each other round the wheel.
 * Yellow:    they're dealt out like cards, spinning as they land.
 * Dark:      the finished logo lights up tab by tab.
 */
export async function arrive() {
  const $ = <T extends Element>(name: string) => document.querySelector<T>(`[data-arrive="${name}"]`);
  const word = $<HTMLElement>("word");
  const caption = $<HTMLElement>("caption");
  const logo = $<SVGElement>("logo");
  if (!word || !caption || !logo || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  try {
    sessionStorage.setItem(ARRIVAL_KEY, "1");
  } catch {}
  (document.activeElement as HTMLElement | null)?.blur();

  const { theme, accent } = document.documentElement.dataset;
  const center = { x: innerWidth / 2, y: innerHeight / 2 };
  const slide = (el: HTMLElement, x: number, y: number) =>
    el.animate({ transform: `translate(${x}px, ${y}px)` }, { duration: 620, easing: EASE, fill: "forwards" });

  for (const el of document.querySelectorAll('[data-arrive="fade"]')) {
    el.animate({ opacity: 0 }, { duration: 280, easing: "ease-out", fill: "forwards" });
  }
  const from = middle(word.getBoundingClientRect());
  const note = caption.getBoundingClientRect();
  slide(caption, center.x - middle(note).x, center.y - LIFT + LOGO_SIZE / 2 + 28 - note.top);
  await slide(word, center.x - from.x, center.y - LIFT - from.y).finished;

  // Each letter lands where its tab belongs, and the tab opens out of it.
  const letters = [...word.querySelectorAll<HTMLElement>("[data-letter]")];
  const spots = letters.map((letter) => middle(letter.getBoundingClientRect()));
  logo.style.visibility = "visible";
  const tabs = [...logo.querySelectorAll("path")];
  const scale = LOGO_SIZE / 62;
  const last = tabs.length - 1;
  const landings = letters.map((letter, i) => {
    // There's one letter more than there are tabs. The s goes in behind the g.
    const tab = tabs[Math.min(i, last)];
    const home = middle(tab.getBoundingClientRect());
    const dx = home.x - spots[i].x;
    const dy = home.y - spots[i].y;
    const deal = accent === "yellow";
    const delay = deal ? (letters.length - 1 - i) * 55 : i * 55;
    const spin = deal ? (i % 2 ? 200 : -200) : 0;
    const timing = { duration: 560, delay, easing: EASE, fill: "both" as const };
    letter.style.display = "inline-block";
    const flight = letter.animate(
      { transform: ["none", `translate(${dx}px, ${dy}px) rotate(${spin}deg) scale(0.35)`], opacity: [1, 1, 0] },
      timing,
    );
    if (i > last) return flight;
    tab.style.transformBox = "fill-box";
    tab.style.transformOrigin = "center";
    // Path transforms count in the drawing's own units, not in pixels.
    return tab.animate(
      {
        transform: [`translate(${-dx / scale}px, ${-dy / scale}px) rotate(${-spin}deg) scale(0.2)`, "none"],
        opacity: [0, 1, 1],
      },
      timing,
    );
  });
  // The green shape behind the word draws in, leaving only its color on the last tab.
  for (const shape of word.querySelectorAll("[data-shape]")) {
    shape.animate({ opacity: 0, transform: "scaleY(0.4)" }, { duration: 320, easing: "ease-in", fill: "forwards" });
  }
  await Promise.all(landings.map((landing) => landing.finished));
  if (theme === "dark") {
    await Promise.all(
      tabs.map(
        (tab, i) =>
          tab.animate({ opacity: [1, 0.25, 1] }, { duration: 260, delay: i * 38, easing: "ease-out" }).finished,
      ),
    );
  }
  await new Promise((resolve) => setTimeout(resolve, 260));
}
