import type { useRouter } from "next/navigation";

type Router = ReturnType<typeof useRouter>;
type Prepared = ReturnType<NonNullable<Router["experimental_prepare"]>>;

const TABS = ["/", "/booth", "/friends", "/me"];
const LONGEST = 5 * 60 * 1000;

// The tabs that are already loaded, and when that was.
const ready = new Map<string, { page: Prepared; at: number }>();
let shown: string | null = null;

/** Loads the tabs you aren't on, one after the other. Returns a way to stop. */
export function loadAhead(router: Router, current: string) {
  const saving = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
  // Not in every version of Next.js. Without it, tabs load when you tap them, as before.
  const prepare = router.experimental_prepare;
  if (saving || !prepare) return () => {};
  const timers = TABS.filter((tab) => tab !== current).map((tab, i) =>
    setTimeout(() => {
      const there = ready.get(tab);
      if (there && Date.now() - there.at < LONGEST) return;
      ready.set(tab, { page: prepare(tab), at: Date.now() });
    }, 700 + i * 250),
  );
  return () => timers.forEach(clearTimeout);
}

/** Opens a tab that was loaded ahead. Says no if it wasn't, and then the link does the work. */
export function openAhead(tab: string, transitionTypes?: string[]) {
  const there = ready.get(tab);
  if (!there) return false;
  // Each one opens once.
  ready.delete(tab);
  if (Date.now() - there.at > LONGEST) return false;
  shown = tab;
  there.page.push({ transitionTypes });
  return true;
}

/** Whether the tab now on screen was loaded ahead, so something may have happened since. */
export function wasAhead(tab: string) {
  const was = shown === tab;
  shown = null;
  return was;
}
