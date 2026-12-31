"use client";

import type { RealtimeChannel } from "@supabase/supabase-js";
import Link from "next/link";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { BackLink } from "@/app/components/BackLink";
import { BoothFace } from "@/app/components/BoothList";
import { BoothMenu } from "@/app/components/BoothMenu";
import { Icon } from "@/app/components/Icon";
import { Row } from "@/app/components/MenuParts";
import { PostTimestamp } from "@/app/components/PostTimestamp";
import { ReactionGrid, ReactionSheet } from "@/app/components/Reactions";
import { ReportForm } from "@/app/components/Report";
import { Sheet } from "@/app/components/Sheet";
import { SlipComposer, type Draft } from "@/app/components/SlipComposer";
import { SlipRow } from "@/app/components/SlipRow";
import { AskedToBooth } from "@/app/components/young/AskedToBooth";
import { boothName, getSlips, SLIP_PAGE, type Booth, type SharedCard, type Slip, type Table } from "@/lib/booth";
import { buzz } from "@/lib/haptics";
import { announce, listen } from "@/lib/live";
import { displayName } from "@/lib/people";
import { removeFiles, uploadPhotos } from "@/lib/photos";
import type { ReactionKind } from "@/lib/reactions";
import type { Profile } from "@/types/database";
import { createClient } from "@/utils/supabase/client";

const GAP = 5 * 60_000;
/** The server doesn't know your time zone. Until the page is yours, days are counted the way it counts them. */
const dayOf = (iso: string, here: boolean) => (here ? new Date(iso).toDateString() : new Date(iso).toISOString().slice(0, 10));
const never = () => () => {};

/** Newer copies replace older ones. Anything still sending stays until the server has it. */
function merge(current: Slip[], next: Slip[]) {
  const all = new Map(current.map((slip) => [slip.id, slip]));
  for (const slip of next) all.set(slip.id, slip);
  return [...all.values()].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
}

/** Keeps the page as tall as what's left above a phone's keyboard. */
function useVisibleHeight() {
  const frame = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    const fit = () => {
      frame.current?.style.setProperty("--visible", `${view.height}px`);
      frame.current?.style.setProperty("--above", `${view.offsetTop}px`);
    };
    fit();
    view.addEventListener("resize", fit);
    view.addEventListener("scroll", fit);
    return () => {
      view.removeEventListener("resize", fit);
      view.removeEventListener("scroll", fit);
    };
  }, []);
  return frame;
}

export function Conversation({
  booth,
  first,
  me,
  friends,
  card,
  table,
}: {
  booth: Booth;
  first: Slip[];
  me: Profile;
  friends: Profile[];
  card: SharedCard | null;
  table: Table;
}) {
  const supabase = useMemo(() => createClient(), []);
  const here = useSyncExternalStore(never, () => true, () => false);
  const frame = useVisibleHeight();
  const [slips, setSlips] = useState(first);
  // Whatever comes after these is new, and rises into place.
  const [opened] = useState(() => Date.parse(first.at(-1)?.createdAt ?? "") || 0);
  const [more, setMore] = useState(first.length === SLIP_PAGE);
  const [seen, setSeen] = useState<Record<string, string>>(() =>
    Object.fromEntries(booth.people.map((person) => [person.id, person.read_at])),
  );
  const [typing, setTyping] = useState<string[]>([]);
  const [replyTo, setReplyTo] = useState<Slip | null>(null);
  const [chosen, setChosen] = useState<Slip | null>(null);
  const [reporting, setReporting] = useState(false);
  const [editing, setEditing] = useState(false);
  const [canEdit, setCanEdit] = useState(false);
  const [notice, setNotice] = useState<string>();
  const drafts = useRef(new Map<string, { draft: Draft; replyTo: string | null }>());
  const slipSheet = useRef<HTMLDialogElement>(null);
  const whoSheet = useRef<HTMLDialogElement>(null);
  const room = useRef<RealtimeChannel>(null);
  const lastTyped = useRef(0);

  const people = useMemo(() => new Map([me, ...booth.people].map((person) => [person.id, person])), [me, booth.people]);
  const nameOf = useCallback(
    (id: string) => {
      const person = people.get(id);
      return id === me.id ? "You" : person ? displayName(person) : "Someone";
    },
    [people, me.id],
  );

  // Live: new slips, changed ones, who has read, and who is writing.
  useEffect(() => {
    let gone = false;
    const look = async (ids?: string[]) => {
      try {
        const next = await getSlips(supabase, booth.id, ids ? { ids } : {});
        if (!gone) setSlips((current) => merge(current, next));
      } catch {
        // Offline for a moment. The next update or sync tries again.
      }
    };
    const markRead = () => {
      if (document.visibilityState === "visible") void supabase.rpc("read_booth", { p_booth: booth.id }).then();
    };
    void look();
    markRead();
    const stops = [
      listen("slip", (slip) => {
        if (slip.booth_id !== booth.id) return;
        void look([slip.id]);
        if (slip.fresh && slip.user_id !== me.id) {
          markRead();
          setTyping((current) => current.filter((id) => id !== slip.user_id));
        }
      }),
      listen("read", (read) => {
        if (read.booth_id === booth.id) setSeen((current) => ({ ...current, [read.user_id]: read.at }));
      }),
      listen("sync", () => {
        void look();
        markRead();
      }),
    ];
    const timers = new Map<string, ReturnType<typeof setTimeout>>();
    const channel = supabase.channel(`booth:${booth.id}`, { config: { private: true } });
    channel.on("broadcast", { event: "typing" }, ({ payload }) => {
      const id = String(payload.id);
      setTyping((current) => (current.includes(id) ? current : [...current, id]));
      clearTimeout(timers.get(id));
      timers.set(id, setTimeout(() => setTyping((current) => current.filter((other) => other !== id)), 4000));
    });
    void supabase.realtime.setAuth().then(() => !gone && channel.subscribe());
    room.current = channel;
    return () => {
      gone = true;
      stops.forEach((stop) => stop());
      timers.forEach((timer) => clearTimeout(timer));
      void supabase.removeChannel(channel);
    };
  }, [supabase, booth.id, me.id]);

  function onTyping() {
    if (Date.now() - lastTyped.current < 2500) return;
    lastTyped.current = Date.now();
    if (room.current?.state !== "joined") return;
    void room.current.send({ type: "broadcast", event: "typing", payload: { id: me.id } });
  }

  const patch = (id: string, change: Partial<Slip>) =>
    setSlips((current) => current.map((slip) => (slip.id === id ? { ...slip, ...change } : slip)));

  async function deliver(id: string) {
    const saved = drafts.current.get(id);
    if (!saved) return;
    const { draft } = saved;
    patch(id, { state: "sending" });
    const row = {
      id,
      booth_id: booth.id,
      user_id: me.id,
      body: draft.text || null,
      post_id: draft.card?.id ?? null,
      reply_to: saved.replyTo,
    };
    const insert = async (extra: object = {}) => {
      const { error } = await supabase.from("slips").insert({ ...row, ...extra });
      // 23505: an earlier try got through after all.
      if (error && error.code !== "23505") throw error;
    };
    try {
      if (draft.photo) {
        await uploadPhotos(supabase, me.id, [draft.photo], ([photo]) =>
          insert({
            photo_path: photo.poster ?? photo.path,
            photo_width: photo.width,
            photo_height: photo.height,
            ...(photo.poster && { video_path: photo.path, video_seconds: photo.seconds }),
          }),
        );
      } else if (draft.voice) {
        const type = draft.voice.blob.type;
        const path = `${me.id}/${crypto.randomUUID()}.${type === "audio/mp4" ? "m4a" : type.split("/")[1]}`;
        const { error } = await supabase.storage.from("voice").upload(path, draft.voice.blob, { contentType: type });
        if (error) throw error;
        await insert({ voice_path: path, voice_seconds: draft.voice.seconds });
      } else {
        await insert();
      }
      drafts.current.delete(id);
      const [done] = await getSlips(supabase, booth.id, { ids: [id] });
      if (done) setSlips((current) => merge(current, [done]));
      else patch(id, { state: undefined });
      announce("slip", { id, booth_id: booth.id, user_id: me.id, fresh: false });
    } catch {
      patch(id, { state: "failed" });
    }
  }

  function send(draft: Draft) {
    const id = crypto.randomUUID();
    drafts.current.set(id, { draft, replyTo: replyTo?.id ?? null });
    const newest = slips.at(-1);
    setSlips((current) =>
      merge(current, [
        {
          id,
          userId: me.id,
          body: draft.text || null,
          photo: draft.photo
            ? {
                url: draft.photo.preview,
                width: draft.photo.width,
                height: draft.photo.height,
                ...(draft.photo.video && {
                  video: { url: URL.createObjectURL(draft.photo.video.blob), seconds: draft.photo.video.seconds },
                }),
              }
            : null,
          voice: draft.voice ? { url: URL.createObjectURL(draft.voice.blob), seconds: draft.voice.seconds } : null,
          card: draft.card ?? null,
          replyTo: replyTo?.id ?? null,
          event: null,
          carved: false,
          takenBack: false,
          edited: false,
          // Never above what's already there, even if this phone's clock runs slow.
          createdAt: new Date(Math.max(Date.now(), newest ? Date.parse(newest.createdAt) + 1 : 0)).toISOString(),
          reactions: [],
          state: "sending",
        },
      ]),
    );
    setReplyTo(null);
    void deliver(id);
  }

  async function reactTo(slip: Slip, kind: ReactionKind) {
    buzz();
    slipSheet.current?.close();
    const mine = slip.reactions.find((reaction) => reaction.userId === me.id);
    const others = slip.reactions.filter((reaction) => reaction !== mine);
    const off = mine?.kind === kind;
    patch(slip.id, { reactions: off ? others : [...others, { userId: me.id, kind }] });
    const key = { slip_id: slip.id, user_id: me.id };
    const { error } = off
      ? await supabase.from("slip_reactions").delete().match(key)
      : mine
        ? await supabase.from("slip_reactions").update({ kind }).match(key)
        : await supabase.from("slip_reactions").insert({ ...key, kind });
    if (error) patch(slip.id, { reactions: slip.reactions });
  }

  async function takeBack(slip: Slip) {
    slipSheet.current?.close();
    const { data, error } = await supabase.rpc("take_back", { p_slip: slip.id });
    if (error) return setNotice("That slip wasn't taken back. Try again.");
    patch(slip.id, { takenBack: true, body: null, photo: null, voice: null, card: null, reactions: [], carved: false });
    const files = data as { photo: string | null; voice: string | null; video: string | null };
    await removeFiles(supabase, [files.photo, files.video]);
    if (files.voice) await supabase.storage.from("voice").remove([files.voice]);
  }

  async function change(slip: Slip, body: string) {
    slipSheet.current?.close();
    if (!body || body === slip.body) return;
    patch(slip.id, { body, edited: true });
    const { error } = await supabase.rpc("edit_slip", { p_slip: slip.id, p_body: body });
    if (!error) return;
    patch(slip.id, { body: slip.body, edited: slip.edited });
    setNotice(error.code === "P0001" ? error.message : "That slip didn't change. Try again.");
  }

  /** Goes back through the booth until it reaches this slip. */
  async function jump(slip: Slip) {
    let oldest = slips[0]?.createdAt;
    for (let page = 0; page < 25 && oldest && Date.parse(oldest) > Date.parse(slip.createdAt); page++) {
      const older = await getSlips(supabase, booth.id, { before: oldest }).catch(() => []);
      if (!older.length) break;
      oldest = older[0].createdAt;
      setMore(older.length === SLIP_PAGE);
      setSlips((current) => merge(older, current));
    }
    setTimeout(() => {
      const row = document.getElementById(`slip-${slip.id}`);
      const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
      row?.scrollIntoView({ block: "center", behavior: still ? "auto" : "smooth" });
      row?.animate([{ background: "var(--track)" }, { background: "transparent" }], { duration: 1600, easing: "ease-out" });
    }, 60);
  }

  async function carve(slip: Slip) {
    slipSheet.current?.close();
    const { error } = await supabase.rpc("carve", { p_slip: slip.id, p_on: !slip.carved });
    if (error) setNotice("That didn't save. Try again.");
    else patch(slip.id, { carved: !slip.carved });
  }

  async function earlier() {
    const older = await getSlips(supabase, booth.id, { before: slips[0]?.createdAt }).catch(() => null);
    if (!older) return setNotice("Earlier slips didn't load. Try again.");
    setMore(older.length === SLIP_PAGE);
    setSlips((current) => merge(older, current));
  }

  const name = boothName(booth);
  const other = booth.is_group ? undefined : booth.people[0];
  const lastMine = slips.findLast((slip) => slip.userId === me.id && !slip.event && !slip.state);
  const readers = lastMine
    ? booth.people.filter((person) => Date.parse(seen[person.id] ?? "") >= Date.parse(lastMine.createdAt))
    : [];
  const writing = typing.filter((id) => people.has(id)).map((id) => nameOf(id).split(" ")[0]);
  const latest = chosen ? (slips.find((slip) => slip.id === chosen.id) ?? chosen) : null;

  return (
    <div
      ref={frame}
      data-accent={table.color ?? undefined}
      className="booth-frame fixed inset-x-0 top-[var(--above,0px)] z-30 flex h-[var(--visible,100dvh)] flex-col bg-paper md:static md:-mb-16 md:h-dvh"
    >
      <header className="flex h-[58px] shrink-0 items-center gap-2 border-b border-line pr-1.5 md:h-[66px] md:pl-3">
        <BackLink home="/booth" className="-mr-2" />
        <BoothFace booth={booth} />
        <div className="min-w-0 flex-1 leading-tight">
          <h1 className="truncate text-[17px] font-medium">
            {other && booth.open ? (
              <Link href={`/u/${other.username}`} className="hover:underline">
                {name}
              </Link>
            ) : (
              name
            )}
          </h1>
          {booth.is_group ? <p className="truncate text-[12.5px] text-muted">{booth.people.length ? `${booth.people.length + 1} people` : "Just you so far"}</p> : null}
        </div>
        {other && booth.open ? (
          <>
            {([false, true] as const).map((video) => (
              <button
                key={String(video)}
                type="button"
                aria-label={video ? `Video call ${name}` : `Call ${name}`}
                onClick={() => {
                  buzz();
                  announce("dial", { booth_id: booth.id, who: other, video });
                }}
                className="grid size-11 shrink-0 place-items-center hover:bg-wash"
              >
                <Icon name={video ? "video" : "phone"} />
              </button>
            ))}
          </>
        ) : null}
        <BoothMenu booth={booth} friends={friends} nameOf={nameOf} onJump={(slip) => void jump(slip)} table={table} />
      </header>
      {booth.is_group ? <AskedToBooth boothId={booth.id} /> : null}

      {/* Reversed, so the newest slip stays in view without any scrolling code. */}
      <div className={`flex min-h-0 flex-1 flex-col-reverse overflow-y-auto overscroll-contain ${table.backdrop ? `table-${table.backdrop}` : ""}`} role="log" aria-label="Slips">
        <div>
          {more ? (
            <button type="button" onClick={() => void earlier()} className="mx-auto my-3 block min-h-11 px-4 text-muted hover:underline">
              Earlier slips
            </button>
          ) : null}
          {slips.length ? null : (
            <p className="px-6 py-10 text-center text-muted">
              {booth.is_group ? "Say something to the table." : `Say something to ${name.split(" ")[0]}.`}
            </p>
          )}
          <ol>
            {slips.map((slip, i) => {
              const before = slips[i - 1];
              const after = slips[i + 1];
              const joined = (a?: Slip, b?: Slip) =>
                Boolean(
                  a && b && a.userId === b.userId && !a.event && !b.event &&
                    Date.parse(b.createdAt) - Date.parse(a.createdAt) < GAP && dayOf(a.createdAt, here) === dayOf(b.createdAt, here),
                );
              const quoted = slip.replyTo ? slips.find((other) => other.id === slip.replyTo) : undefined;
              return (
                <Fragment key={slip.id}>
                  {!before || dayOf(before.createdAt, here) !== dayOf(slip.createdAt, here) ? (
                    <li className="flex items-center gap-3 px-3 py-3 text-[12.5px] text-muted before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line" suppressHydrationWarning>
                      <PostTimestamp iso={slip.createdAt} style="day" />
                    </li>
                  ) : null}
                  <SlipRow
                    slip={slip}
                    mine={slip.userId === me.id}
                    fresh={Date.parse(slip.createdAt) > opened}
                    author={people.get(slip.userId)}
                    named={booth.is_group && slip.userId !== me.id && !joined(before, slip)}
                    last={!joined(slip, after)}
                    quoted={quoted}
                    quotedBy={quoted && nameOf(quoted.userId)}
                    onQuote={() => quoted && void jump(quoted)}
                    onMenu={() => {
                      setChosen(slip);
                      setCanEdit(Date.now() - Date.parse(slip.createdAt) < 3_600_000);
                      slipSheet.current?.showModal();
                    }}
                    onReactions={() => {
                      setChosen(slip);
                      whoSheet.current?.showModal();
                    }}
                    onRetry={() => void deliver(slip.id)}
                  />
                </Fragment>
              );
            })}
          </ol>
          <p role="status" className="min-h-6 px-3 pb-1 text-right text-[12.5px] text-muted">
            {writing.length ? (
              <span className="float-left">
                {writing.join(" and ")} {writing.length === 1 ? "is" : "are"} writing…
              </span>
            ) : null}
            {readers.length && lastMine === slips.findLast((slip) => !slip.event)
              ? booth.is_group
                ? `Seen by ${readers.length === booth.people.length ? "everyone" : readers.map((person) => displayName(person).split(" ")[0]).join(", ")}`
                : "Seen"
              : null}
          </p>
        </div>
      </div>

      {notice ? (
        <p role="alert" className="flex shrink-0 items-center justify-between border-t border-line px-3 text-alert">
          {notice}
          <button type="button" aria-label="Dismiss" onClick={() => setNotice(undefined)} className="grid size-11 place-items-center text-ink">
            <Icon name="close" className="size-4" />
          </button>
        </p>
      ) : null}
      <div className="shrink-0 border-t border-line pb-[env(safe-area-inset-bottom)]">
        {booth.open ? (
          <SlipComposer
            replyTo={replyTo ? { slip: replyTo, name: nameOf(replyTo.userId) } : null}
            onDropReply={() => setReplyTo(null)}
            startCard={card}
            onSend={send}
            onTyping={onTyping}
          />
        ) : (
          <p className="px-3 py-4 text-muted">You two aren&apos;t regulars right now, so this booth is closed.</p>
        )}
      </div>

      <Sheet
        label={reporting ? "Report" : editing ? "Change your slip" : "This slip"}
        sheet={slipSheet}
        onClose={() => {
          setReporting(false);
          setEditing(false);
        }}
      >
        {!latest ? null : reporting ? (
          <ReportForm kind="slip" id={latest.id} onDone={() => slipSheet.current?.close()} />
        ) : editing ? (
          <form
            className="flex flex-col gap-3 px-3 py-4"
            onSubmit={(event) => {
              event.preventDefault();
              void change(latest, String(new FormData(event.currentTarget).get("body")).trim());
            }}
          >
            <textarea name="body" defaultValue={latest.body ?? ""} aria-label="Your slip" maxLength={2000} rows={3} required className="field" />
            <button type="submit" className="btn btn-main self-start">
              Save
            </button>
          </form>
        ) : (
          <>
            <div className="border-b border-line p-1">
              <ReactionGrid
                withNod
                mine={latest.reactions.find((reaction) => reaction.userId === me.id)?.kind ?? null}
                onPick={(kind) => void reactTo(latest, kind)}
              />
            </div>
            {booth.open ? (
              <Row
                onClick={() => {
                  slipSheet.current?.close();
                  setReplyTo(latest);
                }}
              >
                Reply
              </Row>
            ) : null}
            <Row onClick={() => void carve(latest)}>{latest.carved ? "Sand it off the table" : "Carve it into the table"}</Row>
            {latest.body ? (
              <Row
                onClick={() => {
                  void navigator.clipboard?.writeText(latest.body!).catch(() => {});
                  slipSheet.current?.close();
                }}
              >
                Copy
              </Row>
            ) : null}
            {latest.userId === me.id && latest.body && booth.open && canEdit ? (
              <Row onClick={() => setEditing(true)}>Change what it says</Row>
            ) : null}
            {latest.userId === me.id ? (
              <Row alert onClick={() => void takeBack(latest)}>
                Take it back
              </Row>
            ) : (
              <Row alert onClick={() => setReporting(true)}>
                Report
              </Row>
            )}
          </>
        )}
      </Sheet>
      <ReactionSheet
        sheet={whoSheet}
        reactions={(latest?.reactions ?? []).map(({ userId, kind }) => ({ kind, person: (people.get(userId) as Profile) ?? null }))}
      />
    </div>
  );
}
