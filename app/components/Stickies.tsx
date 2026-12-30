"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Avatar } from "@/app/components/Avatar";
import { Icon } from "@/app/components/Icon";
import { PostTimestamp } from "@/app/components/PostTimestamp";
import { ReportForm } from "@/app/components/Report";
import { buzz } from "@/lib/haptics";
import { displayName } from "@/lib/people";
import { removeFiles } from "@/lib/photos";
import { PROFILE_COLUMNS } from "@/lib/posts";
import { PAPERS, type StickyPile } from "@/lib/stickies";
import type { Profile, Sticky } from "@/types/database";
import { createClient } from "@/utils/supabase/client";

const first = (person: { full_name: string | null; username: string }) => displayName(person).split(" ")[0];

/** Stickies across the top of the Drawer. They fall off after a day. */
export function StickyRow({ piles, me }: { piles: StickyPile[]; me: Profile }) {
  const [open, setOpen] = useState<number | null>(null);
  const [seen, setSeen] = useState<string[]>([]);
  const [stopped, setStopped] = useState(false);
  const mine = piles.find((pile) => pile.person.user_id === me.id);

  // Yours that fell off over a week ago don't need to take up space.
  useEffect(() => {
    try {
      if (sessionStorage.getItem("catalog-swept")) return;
      sessionStorage.setItem("catalog-swept", "1");
    } catch {
      return;
    }
    async function sweep() {
      const supabase = createClient();
      const before = new Date(Date.now() - 7 * 86_400_000).toISOString();
      const { data } = await supabase.from("stickies").select("id, path, poster").eq("user_id", me.id).lt("expires_at", before);
      if (!data?.length) return;
      const { error } = await supabase.from("stickies").delete().in("id", data.map((row) => row.id));
      if (!error) await removeFiles(supabase, data.flatMap((row) => [row.path, row.poster]));
    }
    void sweep().catch(() => {});
  }, [me.id]);

  const tile = "relative block h-[104px] w-[78px] shrink-0 overflow-hidden text-left transition-transform duration-200 ease-out active:scale-[0.96]";
  return (
    <section aria-label="Stickies" className="mx-auto max-w-2xl">
      <ul className="flex gap-3 overflow-x-auto overscroll-x-contain px-3 pb-3 pt-3 [scrollbar-width:none] md:px-0">
        <li>
          <Link href="/sticky" className={`${tile} border border-dashed border-muted hover:bg-wash`}>
            <span className="absolute inset-x-0 top-5 grid place-items-center">
              <span className="relative">
                <Avatar person={me} size="md" />
                <span className="absolute -bottom-1 -right-1 grid size-5 place-items-center rounded-full bg-tab text-on-tab">
                  <Icon name="add" className="size-3.5" />
                </span>
              </span>
            </span>
            <span className="absolute inset-x-0 bottom-0 px-1.5 pb-1.5 text-center text-[12px] leading-tight">
              {mine ? "Add more" : "Your sticky"}
            </span>
          </Link>
        </li>
        {piles.map((pile, i) => {
          const last = pile.notes[pile.notes.length - 1];
          const own = pile.person.user_id === me.id;
          const fresh = !own && pile.notes.some((note) => !note.seen && !seen.includes(note.id));
          return (
            <li key={pile.person.user_id}>
              <button
                type="button"
                aria-label={`${own ? "Your" : `${displayName(pile.person)}'s`} stickies${fresh ? ", new" : ""}`}
                onClick={() => {
                  buzz("open");
                  setStopped(false);
                  setOpen(i);
                }}
                className={`${tile} ${PAPERS[last.paper].style} ${fresh ? "outline-2 outline-offset-2 outline-ink" : ""}`}
              >
                {last.tile ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={last.tile} alt="" className="size-full object-cover" />
                ) : (
                  <span className="line-clamp-5 break-words p-1.5 text-[11.5px] leading-tight">{last.body}</span>
                )}
                <span className="absolute inset-x-0 bottom-0 truncate bg-paper px-1.5 py-0.5 text-[12px] text-ink">
                  {own ? "You" : first(pile.person)}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {open !== null && piles[open] ? (
        <Viewer
          key={open}
          pile={piles[open]}
          me={me.id}
          seen={seen}
          stopped={stopped}
          onStop={() => setStopped(!stopped)}
          onSeen={(id) => setSeen((current) => [...current, id])}
          onNext={() => setOpen(open + 1 < piles.length ? open + 1 : null)}
          onBack={() => setOpen(Math.max(0, open - 1))}
          onClose={() => setOpen(null)}
        />
      ) : null}
    </section>
  );
}

const SECONDS = 6;
/** Letters a second, for words that take longer than that to read. */
const PACE = 16;

/** One person's pile, full screen. Tap the sides to move. Hold, press Pause or press Space to stay. */
function Viewer({
  pile,
  me,
  seen,
  stopped,
  onStop,
  onSeen,
  onNext,
  onBack,
  onClose,
}: {
  pile: StickyPile;
  me: string;
  /** The ones you've looked at since the page loaded. */
  seen: string[];
  /** Paused by hand. It stays that way from one sticky to the next. */
  stopped: boolean;
  onStop: () => void;
  onSeen: (id: string) => void;
  onNext: () => void;
  onBack: () => void;
  onClose: () => void;
}) {
  const own = pile.person.user_id === me;
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const hold = useRef<HTMLButtonElement>(null);
  const router = useRouter();
  const [at, setAt] = useState(() => Math.max(0, pile.notes.findIndex((note) => !note.seen && !seen.includes(note.id))));
  const [held, setHeld] = useState(false);
  const [panel, setPanel] = useState<"seen" | "report" | null>(null);
  const [writing, setWriting] = useState(false);
  const [notice, setNotice] = useState<string>();
  const note = pile.notes[at] as Sticky | undefined;
  const paused = held || stopped || writing || panel !== null;
  const pressed = useRef(0);

  // Before the page is painted, and undone before it's gone, so closing goes back to the tile you tapped.
  useLayoutEffect(() => {
    const box = dialog.current;
    box?.showModal();
    // Otherwise it starts on Report, and a press of Space would open that.
    hold.current?.focus();
    return () => box?.close();
  }, []);

  const go = useCallback(
    (step: 1 | -1) => {
      const next = at + step;
      if (next < 0) onBack();
      else if (next >= pile.notes.length) onNext();
      else setAt(next);
    },
    [at, pile.notes.length, onBack, onNext],
  );

  const id = note?.id;
  const lasts = Math.max(SECONDS, (note?.body?.length ?? 0) / PACE);
  const known = !id || own || note?.seen || seen.includes(id);
  useEffect(() => {
    if (known) return;
    onSeen(id);
    // Another tab or phone may have got there first, which isn't a mistake.
    void createClient().from("sticky_views").upsert({ sticky_id: id, user_id: me }, { onConflict: "sticky_id,user_id", ignoreDuplicates: true }).then();
    // Only when a new one comes up, not whenever the parent draws again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // The strip on top fills up, then the next one comes. A video goes by its own clock.
  const spent = useRef(0);
  useEffect(() => {
    spent.current = 0;
  }, [id]);
  useEffect(() => {
    if (paused) {
      video.current?.pause();
      return;
    }
    void video.current?.play().catch(() => {});
    let frame = 0;
    let before = performance.now();
    const step = (now: number) => {
      const clip = video.current;
      if (clip) spent.current = clip.duration ? clip.currentTime / clip.duration : 0;
      // Time in another tab doesn't count.
      else spent.current += Math.min(now - before, 250) / 1000 / lasts;
      before = now;
      bar.current?.style.setProperty("transform", `scaleX(${Math.min(1, spent.current)})`);
      if (spent.current >= 0.995) return go(1);
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [paused, id, go, lasts]);

  if (!note) return null;
  const { person } = pile;

  async function takeDown() {
    if (!note) return;
    const supabase = createClient();
    const { error } = await supabase.from("stickies").delete().eq("id", note.id);
    if (error) return setNotice("It's still up. Try again.");
    await removeFiles(supabase, [note.path, note.poster]);
    onClose();
    router.refresh();
  }

  return (
    <dialog
      ref={dialog}
      // So the keys still work after a tap on the picture.
      tabIndex={-1}
      aria-label={own ? "Your stickies" : `${displayName(person)}'s stickies`}
      onClose={onClose}
      onKeyDown={(event) => {
        if ((event.target as Element).closest("input, textarea")) return;
        if (event.key === "ArrowRight") go(1);
        if (event.key === "ArrowLeft") go(-1);
        if (event.key === " " && !(event.target as Element).closest("button, a, label")) {
          event.preventDefault();
          onStop();
        }
      }}
      className="viewer outline-none"
    >
      <div className="mx-auto flex h-full max-w-[520px] flex-col text-white">
        <div className="px-3 pt-[calc(0.75rem+var(--above-page))]">
          <div aria-hidden="true" className="flex gap-1">
            {pile.notes.map((item, i) => (
              <span key={item.id} className="h-[3px] flex-1 overflow-hidden bg-white/30">
                <span
                  ref={i === at ? bar : undefined}
                  key={i === at ? "now" : "still"}
                  className="block h-full origin-left bg-white"
                  style={{ transform: `scaleX(${i < at ? 1 : 0})` }}
                />
              </span>
            ))}
          </div>
          <div className="flex h-14 items-center gap-2.5">
            <Avatar person={person} />
            <span className="min-w-0 flex-1 truncate">
              <span className="font-medium">{own ? "You" : displayName(person)}</span>{" "}
              <span className="text-white/70">
                <PostTimestamp iso={note.created_at} />
              </span>
            </span>
            {own ? null : (
              <button type="button" className="min-h-11 px-2 text-white/80 hover:underline" onClick={() => setPanel("report")}>
                Report
              </button>
            )}
            <button ref={hold} type="button" aria-label={stopped ? "Play" : "Pause"} onClick={onStop} className="grid size-11 shrink-0 place-items-center">
              <Icon name={stopped ? "play" : "pause"} className="size-5" />
            </button>
            <button type="button" aria-label="Close" onClick={onClose} className="grid size-11 shrink-0 place-items-center">
              <Icon name="close" />
            </button>
          </div>
        </div>

        <div
          // A finger that rests here stays ours. Otherwise the phone takes it for a scroll or opens a menu, and time runs on.
          className="relative min-h-0 flex-1 touch-none select-none [-webkit-touch-callout:none]"
          onContextMenu={(event) => event.preventDefault()}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            pressed.current = performance.now();
            setHeld(true);
          }}
          onPointerCancel={() => setHeld(false)}
          onPointerUp={(event) => {
            setHeld(false);
            if (performance.now() - pressed.current > 260) return;
            const box = event.currentTarget.getBoundingClientRect();
            go(event.clientX - box.left < box.width / 3 ? -1 : 1);
          }}
        >
          <div key={note.id} className={`viewer-in size-full ${note.path ? "" : PAPERS[note.paper].style}`}>
            {note.videoUrl ? (
              <video ref={video} src={note.videoUrl} poster={note.url} playsInline className="size-full object-contain" />
            ) : note.url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={note.url} alt={note.body ?? "Sticky"} draggable={false} className="size-full object-contain" />
            ) : note.path ? (
              <p className="grid size-full place-items-center px-8 text-center">This one didn&apos;t load.</p>
            ) : null}
            {note.body ? (
              note.path ? (
                <p className="absolute inset-x-0 bottom-0 whitespace-pre-line break-words bg-black/55 px-4 py-3 text-lg leading-snug">
                  {note.body}
                </p>
              ) : (
                <p className="grid size-full place-items-center overflow-hidden whitespace-pre-line break-words px-8 text-center text-[30px] font-light leading-[1.2] tracking-[-0.02em]">
                  {note.body}
                </p>
              )
            ) : null}
          </div>
        </div>
        {/* Tapping the sides needs eyes. These are for everyone else. */}
        {([["Previous sticky", -1], ["Next sticky", 1]] as const).map(([label, step]) => (
          <button key={label} type="button" onClick={() => go(step)} className="sr-only focus-visible:not-sr-only focus-visible:absolute focus-visible:left-3 focus-visible:top-20 focus-visible:z-10 focus-visible:bg-[#101513] focus-visible:px-3 focus-visible:py-2 focus-visible:outline-white">
            {label}
          </button>
        ))}

        <div className="px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-2.5">
          {notice ? (
            <p role="status" className="pb-2">
              {notice}
            </p>
          ) : null}
          {own ? (
            <div className="flex items-center justify-between">
              <button type="button" className="min-h-11 hover:underline" onClick={() => setPanel("seen")}>
                {note.views ? `Seen by ${note.views}` : "Nobody has seen it yet"}
              </button>
              <button type="button" className="min-h-11 text-[#ffb3a7] hover:underline" onClick={() => void takeDown()}>
                Take it down
              </button>
            </div>
          ) : (
            <Reply note={note} person={person} me={me} onWriting={setWriting} onDone={setNotice} />
          )}
        </div>
        {panel ? (
          <div className="absolute inset-x-0 bottom-0 mx-auto max-h-[70dvh] max-w-[520px] overflow-y-auto bg-paper text-ink">
            <div className="flex items-center justify-between border-b border-line pl-3">
              <h2 className="subtitle">{panel === "seen" ? "Who has seen it" : "Report"}</h2>
              <button type="button" aria-label="Close this" onClick={() => setPanel(null)} className="grid size-11 place-items-center">
                <Icon name="close" className="size-5" />
              </button>
            </div>
            {panel === "seen" ? <SeenBy id={note.id} /> : <ReportForm kind="sticky" id={note.id} onDone={() => setPanel(null)} />}
          </div>
        ) : null}
      </div>
    </dialog>
  );
}

function SeenBy({ id }: { id: string }) {
  const [people, setPeople] = useState<Profile[]>();
  useEffect(() => {
    let gone = false;
    async function load() {
      const supabase = createClient();
      const { data } = await supabase.from("sticky_views").select("user_id").eq("sticky_id", id).order("at", { ascending: false });
      const ids = (data ?? []).map((row) => row.user_id as string);
      const { data: found } = await supabase.from("profiles").select(PROFILE_COLUMNS).in("id", ids);
      if (!gone) setPeople((found ?? []) as Profile[]);
    }
    load().catch(() => !gone && setPeople([]));
    return () => {
      gone = true;
    };
  }, [id]);
  if (!people) return <p className="px-3 py-4 text-muted">Loading…</p>;
  if (!people.length) return <p className="px-3 py-4 text-muted">Nobody yet.</p>;
  return (
    <ul className="px-3 py-1">
      {people.map((person) => (
        <li key={person.id} className="flex min-h-14 items-center gap-3">
          <Avatar person={person} size="md" />
          {displayName(person)}
        </li>
      ))}
    </ul>
  );
}

/** Answers a sticky with a slip in the booth you two share. */
function Reply({
  note,
  person,
  me,
  onWriting,
  onDone,
}: {
  note: Sticky;
  person: StickyPile["person"];
  me: string;
  onWriting: (on: boolean) => void;
  onDone: (notice: string) => void;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  async function send(event: React.FormEvent) {
    event.preventDefault();
    const words = text.trim();
    if (!words) return;
    setBusy(true);
    buzz("sent");
    const supabase = createClient();
    const { data: booth, error } = await supabase.rpc("open_booth", { p_person: person.user_id });
    const about = note.body ? `About your sticky "${note.body.slice(0, 60)}"` : "About your sticky";
    const failed =
      error ??
      (await supabase.from("slips").insert({ booth_id: booth, user_id: me, body: `${about}\n${words}`.slice(0, 2000) })).error;
    setBusy(false);
    if (failed) return onDone("That didn't send. Try again.");
    setText("");
    onWriting(false);
    onDone(`Sent to ${first(person)} in the Booth.`);
  }
  return (
    <form onSubmit={send} className="flex gap-2">
      <input
        value={text}
        onChange={(event) => setText(event.target.value)}
        onFocus={() => onWriting(true)}
        onBlur={() => onWriting(false)}
        maxLength={1000}
        aria-label={`Reply to ${displayName(person)}`}
        placeholder={`Reply to ${first(person)}`}
        autoComplete="off"
        enterKeyHint="send"
        className="h-11 min-w-0 flex-1 border border-white/40 bg-transparent px-3 text-white placeholder:text-white/70 focus:border-white focus:outline-none"
      />
      <button type="submit" disabled={busy || !text.trim()} className="btn btn-main">
        Send
      </button>
    </form>
  );
}
