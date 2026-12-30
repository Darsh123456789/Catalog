import type { SupabaseClient } from "@supabase/supabase-js";

/** One photo, video or voice note of yours, and what it's called in the zip. */
export type Thing = { bucket: string; path: string; name: string; at: string };

type Post = { id: string; caption: string | null; catalog_id: string | null; image_url: string | null; created_at: string; only_me: boolean };
type Media = { post_id: string; position: number; path: string; poster: string | null; seconds: number | null };
type Note = { id: string; post_id: string; body: string; photo_path: string | null; created_at: string };
type Catalog = { id: string; title: string; description: string | null; is_private: boolean; opens_at: string | null; kind: string; created_at: string };
type SlipRow = {
  id: string;
  booth_id: string;
  body: string | null;
  photo_path: string | null;
  video_path: string | null;
  voice_path: string | null;
  shared_card?: boolean;
  created_at: string;
};
type Sticky = { id: string; body: string | null; path: string | null; poster: string | null; seconds: number | null; created_at: string };
type Page = { id: string; month: string; path: string; caption: string | null; created_at: string };

/** A file next to some words. `kind` says how the page in the zip shows it. */
export type Shown = { name: string; kind: "photo" | "video" | "voice"; still?: string };
export type Entry = { at: string; text: string; files: Shown[]; extra?: string[] };
export type Card = Entry & { id: string; catalog: string | null; onlyMe: boolean; choices: string[] };

export type Everything = {
  profile: {
    name: string | null;
    username: string;
    email: string | null;
    phone: string | null;
    bio: string | null;
    rightNow: string | null;
    link: string | null;
    birthday: string | null;
    joined: string | null;
    photo: string | null;
    cover: string | null;
  };
  cards: Card[];
  catalogs: { title: string; description: string | null; kind: string; onlyInvited: boolean; opens: string | null; made: string; cards: number }[];
  notes: Entry[];
  slips: { booth: string; slips: Entry[] }[];
  stickies: Entry[];
  pages: Entry[];
};

const PAGE = 500;
const oldest = <T extends { created_at: string }>(rows: T[]) => rows.sort((a, b) => a.created_at.localeCompare(b.created_at));

/** Reads a long list a page at a time, picking up after the last id each time. */
async function all<T extends { id: string }>(ask: (after: string | null) => PromiseLike<{ data: unknown; error: { message: string } | null }>, signal: AbortSignal) {
  const rows: T[] = [];
  for (;;) {
    signal.throwIfAborted();
    const { data, error } = await ask(rows.at(-1)?.id ?? null);
    if (error) throw new Error(error.message);
    const next = data as T[];
    rows.push(...next);
    if (next.length < PAGE) return rows;
  }
}

/** Everything you made, and nothing anyone else did. Every query asks for your own rows by name. */
export async function gather(supabase: SupabaseClient, signal: AbortSignal): Promise<{ everything: Everything; things: Thing[] }> {
  const { data: session } = await supabase.auth.getUser();
  const user = session.user;
  if (!user) throw new Error("Log in again first.");
  const me = user.id;

  const mine = <T extends { id: string }>(table: string, columns: string) =>
    all<T>((after) => {
      let query = supabase.from(table).select(columns).eq("user_id", me);
      if (after) query = query.gt("id", after);
      return query.order("id").limit(PAGE);
    }, signal);
  /** Lists that came with 015. Until that script has run, `otherwise` stands in. */
  const own = async <T extends { id: string }>(name: string, otherwise: () => Promise<T[]>) => {
    const { error } = await supabase.rpc(name, { p_limit: 1 });
    if (error) return otherwise();
    return all<T>((after) => supabase.rpc(name, { p_limit: PAGE, ...(after && { p_after: after }) }), signal);
  };

  const [{ data: person, error }, { data: settings }, posts, notes, catalogs, stickies, slips, pages, { data: booths }] = await Promise.all([
    supabase.from("profiles").select("username, full_name, bio, avatar_url, cover_url, link, now_line").eq("id", me).single(),
    supabase.from("account_settings").select("birth_date, created_at").eq("user_id", me).maybeSingle(),
    mine<Post>("posts", "id, caption, catalog_id, image_url, created_at, only_me").then(oldest),
    mine<Note>("comments", "id, post_id, body, photo_path, created_at").then(oldest),
    mine<Catalog>("catalogs", "id, title, description, is_private, opens_at, kind, created_at").then(oldest),
    mine<Sticky>("stickies", "id, body, path, poster, seconds, created_at").then(oldest),
    own<SlipRow>("my_slips", async () =>
      (await mine<SlipRow & { event: string | null; taken_back: boolean }>("slips", "id, booth_id, body, photo_path, video_path, voice_path, event, taken_back, created_at")).filter(
        (slip) => !slip.event && !slip.taken_back,
      ),
    ).then(oldest),
    own<Page>("my_filled_pages", async () => []).then(oldest),
    supabase.rpc("my_booths", {}),
  ]);
  if (error || !person) throw new Error(error?.message ?? "Your profile didn't load.");

  const media: Media[] = [];
  const options: { post_id: string; position: number; label: string }[] = [];
  for (let i = 0; i < posts.length; i += 100) {
    signal.throwIfAborted();
    const ids = posts.slice(i, i + 100).map((post) => post.id);
    const [photos, choices] = await Promise.all([
      supabase.from("post_media").select("post_id, position, path, poster, seconds").in("post_id", ids).limit(1000),
      supabase.from("poll_options").select("post_id, position, label").in("post_id", ids).limit(1000),
    ]);
    if (photos.error || choices.error) throw new Error((photos.error ?? choices.error)!.message);
    media.push(...(photos.data as Media[]));
    options.push(...choices.data);
  }
  const byPost = <T extends { post_id: string; position: number }>(rows: T[]) => {
    const found = new Map<string, T[]>();
    for (const row of rows.sort((a, b) => a.position - b.position)) found.set(row.post_id, [...(found.get(row.post_id) ?? []), row]);
    return found;
  };
  const mediaOf = byPost(media);
  const optionsOf = byPost(options);

  // Named by the day they're from, so they sort by themselves.
  const things: Thing[] = [];
  const taken = new Set<string>();
  const put = (folder: string, bucket: string, path: string, at: string, word = "") => {
    const end = path.split(".").pop()!.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5) || "jpg";
    const start = `${folder}/${at.slice(0, 10)}${word && `-${word}`}`;
    let name = `${start}.${end}`;
    for (let n = 2; taken.has(name); n++) name = `${start}-${n}.${end}`;
    taken.add(name);
    things.push({ bucket, path, name, at });
    return name;
  };
  const photo = (folder: string, path: string, at: string): Shown => ({ name: put(folder, "post-media", path, at), kind: "photo" });
  const video = (path: string, still: string | null, at: string): Shown => ({
    name: put("videos", "videos", path, at),
    kind: "video",
    ...(still && { still: put("videos", "post-media", still, at, "cover") }),
  });
  /** What a public address points to, when it's one of our own files. */
  const stored = (url: string | null, bucket: string) => {
    const path = url?.split(`/object/public/${bucket}/`)[1];
    return path ? decodeURIComponent(path.split("?")[0]) : null;
  };

  const today = new Date().toISOString();
  const face = stored(person.avatar_url, "avatars");
  const cover = stored(person.cover_url, "avatars");
  const profile: Everything["profile"] = {
    name: person.full_name,
    username: person.username,
    email: user.email || null,
    phone: user.phone || null,
    bio: person.bio,
    rightNow: person.now_line,
    link: person.link,
    birthday: settings?.birth_date ?? null,
    joined: settings?.created_at ?? null,
    photo: face ? put("profile", "avatars", face, today, "photo") : null,
    cover: cover ? put("profile", "avatars", cover, today, "cover") : null,
  };

  const titles = new Map(catalogs.map((catalog) => [catalog.id, catalog.title]));
  const cards = posts.map((post): Card => {
    const files = (mediaOf.get(post.id) ?? []).map((item) =>
      item.seconds ? video(item.path, item.poster, post.created_at) : photo("photos", item.path, post.created_at),
    );
    // Cards from the very first version keep their photo on the card itself.
    const old = files.length ? null : stored(post.image_url, "post-images");
    if (old) files.push({ name: put("photos", "post-images", old, post.created_at), kind: "photo" });
    return {
      id: post.id,
      at: post.created_at,
      text: post.caption ?? "",
      files,
      // A catalog that someone else keeps is theirs, so its name stays out.
      catalog: post.catalog_id ? (titles.get(post.catalog_id) ?? "A catalog someone else keeps") : null,
      onlyMe: post.only_me,
      choices: (optionsOf.get(post.id) ?? []).map((option) => option.label),
    };
  });

  const inside = new Map<string, number>();
  for (const post of posts) if (post.catalog_id) inside.set(post.catalog_id, (inside.get(post.catalog_id) ?? 0) + 1);
  const ownCards = new Set(posts.map((post) => post.id));

  const names = new Map(
    ((booths ?? []) as { id: string; title: string | null; people: { full_name: string | null; username: string }[] }[]).map((booth) => [
      booth.id,
      booth.title || `With ${booth.people.map((one) => one.full_name || one.username).join(", ") || "nobody"}`,
    ]),
  );
  const talks = new Map<string, Entry[]>();
  for (const slip of slips) {
    const files: Shown[] = [];
    if (slip.video_path) files.push(video(slip.video_path, slip.photo_path, slip.created_at));
    else if (slip.photo_path) files.push(photo("booth", slip.photo_path, slip.created_at));
    if (slip.voice_path) files.push({ name: put("booth", "voice", slip.voice_path, slip.created_at, "voice"), kind: "voice" });
    const entry: Entry = { at: slip.created_at, text: slip.body ?? "", files, ...(slip.shared_card && { extra: ["You sent a card"] }) };
    const talk = talks.get(slip.booth_id);
    if (talk) talk.push(entry);
    else talks.set(slip.booth_id, [entry]);
  }

  return {
    things,
    everything: {
      profile,
      cards,
      catalogs: catalogs.map((catalog) => ({
        title: catalog.title,
        description: catalog.description,
        kind: catalog.kind,
        onlyInvited: catalog.is_private,
        opens: catalog.opens_at,
        made: catalog.created_at,
        cards: inside.get(catalog.id) ?? 0,
      })),
      notes: notes.map((note) => ({
        at: note.created_at,
        text: note.body,
        files: note.photo_path ? [photo("notes", note.photo_path, note.created_at)] : [],
        extra: [ownCards.has(note.post_id) ? "On your own card" : "On someone else's card"],
      })),
      slips: [...talks].map(([id, entries]) => ({ booth: names.get(id) ?? "A booth you've left", slips: entries })),
      stickies: stickies.map((sticky) => ({
        at: sticky.created_at,
        text: sticky.body ?? "",
        files: !sticky.path ? [] : sticky.seconds ? [video(sticky.path, sticky.poster, sticky.created_at)] : [photo("stickies", sticky.path, sticky.created_at)],
      })),
      pages: pages.map((page) => ({ at: page.created_at, text: page.caption ?? "", files: [photo("pages", page.path, page.created_at)] })),
    },
  };
}
