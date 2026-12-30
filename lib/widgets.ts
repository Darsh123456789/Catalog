import { ask, shell } from "@/lib/app";
import { COLORS, isColor, readLook } from "@/lib/look";
import { createClient } from "@/utils/supabase/client";

type Row = { id: string; name: string; words: string | null; path: string | null; at: string; color: string | null };

const SIDE = 400;
const OFTEN = 20_000;
/** Photos already made small, by path, so opening the Drawer again doesn't fetch them twice. */
const done = new Map<string, string>();
let turn = 0;
let last = 0;

/** A photo small enough for a widget, as text, which is all the phone's side can take. */
async function small(url: string) {
  const response = await fetch(url);
  if (!response.ok) return null;
  const picture = await createImageBitmap(await response.blob());
  const scale = Math.min(1, SIDE / Math.max(picture.width, picture.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(picture.width * scale);
  canvas.height = Math.round(picture.height * scale);
  canvas.getContext("2d")!.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  return canvas.toDataURL("image/jpeg", 0.8).split(",")[1];
}

/**
 * Hands the newest cards and the streak to the Home Screen widgets. The database picks the
 * cards, because it knows which are private. `now` skips the wait between two goes.
 */
export async function fillWidgets(now = false) {
  if (!shell() || (!now && Date.now() - last < OFTEN)) return;
  last = Date.now();
  const mine = ++turn;
  try {
    const supabase = createClient();
    const { data: session } = await supabase.auth.getSession();
    const me = session.session?.user.id;
    if (!me) return await emptyWidgets();
    const [cards, streak] = await Promise.all([
      supabase.rpc("widget_cards"),
      supabase.rpc("get_streak", { person: me }).maybeSingle<{ days: number; today: number; target: number }>(),
    ]);
    if (cards.error) return;
    const rows = cards.data as Row[];
    const paths = rows.flatMap(({ path }) => path ?? []);
    for (const path of done.keys()) if (!paths.includes(path)) done.delete(path);
    const missing = paths.filter((path) => !done.has(path));
    const { data: signed } = missing.length ? await supabase.storage.from("post-media").createSignedUrls(missing, 120) : { data: [] };
    const latest = await Promise.all(
      rows.map(async ({ id, name, words, path, at, color }) => {
        const url = path && signed?.find((one) => one.path === path)?.signedUrl;
        const fresh = url ? await small(url).catch(() => null) : null;
        if (path && fresh) done.set(path, fresh);
        return {
          id,
          name,
          words: words ?? "",
          photo: (path && done.get(path)) || null,
          at,
          url: `/post/${id}`,
          color: isColor(color) ? COLORS[color][1] : null,
        };
      }),
    );
    // Someone signed out, or a newer go started, while the photos were on their way.
    if (mine !== turn) return;
    const { theme, accent } = readLook();
    await ask("CatalogsWidgets", "save", { streak: streak.data, latest, accent: COLORS[accent][1], theme });
  } catch {}
}

/** Before signing out: nothing of yours, or your friends', stays on the Home Screen. */
export async function emptyWidgets() {
  turn++;
  last = 0;
  done.clear();
  await ask("CatalogsWidgets", "clear");
}
