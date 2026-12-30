"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { addToBooth, leaveBooth, muteBooth, nameBooth, setTable } from "@/app/actions/booth";
import { Icon } from "@/app/components/Icon";
import { PostTimestamp } from "@/app/components/PostTimestamp";
import { FriendChecks } from "@/app/components/FriendChecks";
import { Confirm, MenuButton, Row } from "@/app/components/MenuParts";
import { PersonLink } from "@/app/components/PersonRow";
import { Choice, Swatches } from "@/app/components/Swatches";
import { Sheet } from "@/app/components/Sheet";
import { BACKDROPS, getSlips, gist, type Booth, type Slip, type Table } from "@/lib/booth";
import type { FormState, Profile } from "@/types/database";
import { createClient } from "@/utils/supabase/client";

type View = "menu" | "search" | "media" | "carved" | "people" | "add" | "name" | "table" | "leave";
const labels: Record<View, string> = {
  menu: "This booth",
  search: "Search",
  media: "Photos and videos",
  carved: "Carved in the table",
  people: "Who's here",
  add: "Add people",
  name: "Name the booth",
  table: "Your table",
  leave: "This booth",
};

export function BoothMenu({
  booth,
  friends,
  nameOf,
  onJump,
  table,
}: {
  booth: Booth;
  friends: Profile[];
  nameOf: (id: string) => string;
  onJump: (slip: Slip) => void;
  table: Table;
}) {
  const sheet = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>("menu");
  const [carved, setCarved] = useState<Slip[]>();
  const [found, setFound] = useState<Slip[]>();
  const [picked, setPicked] = useState<string[]>([]);
  const [title, setTitle] = useState(booth.title ?? "");
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const run = (action: () => Promise<FormState>) => () =>
    start(async () => {
      const result = await action();
      setError(result?.error);
      if (result?.error) return;
      sheet.current?.close();
      router.refresh();
    });
  const others = friends.filter((friend) => !booth.people.some((person) => person.id === friend.id));

  return (
    <>
      <MenuButton
        label="Booth options"
        onClick={() => {
          setOpen(true);
          sheet.current?.showModal();
        }}
      />
      <Sheet
        label={labels[view]}
        sheet={sheet}
        onClose={() => {
          setOpen(false);
          setView("menu");
          setError(undefined);
          setPicked([]);
          setCarved(undefined);
          setFound(undefined);
        }}
      >
        {error ? (
          <p role="alert" className="px-3 pt-3 text-alert">
            {error}
          </p>
        ) : null}
        {!open ? null : view === "search" ? (
          <div className="flex min-h-[50dvh] flex-col px-3 py-3">
            <form
              role="search"
              className="flex gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                const words = String(new FormData(event.currentTarget).get("words")).trim();
                if (words.length < 2) return setError("Type at least two letters.");
                setError(undefined);
                getSlips(createClient(), booth.id, { words }).then(setFound, () => setError("Search didn't work. Try again."));
              }}
            >
              <input type="search" name="words" autoFocus maxLength={80} aria-label="Search this booth" placeholder="Search this booth" className="field" />
              <button type="submit" className="btn btn-main">
                Search
              </button>
            </form>
            <ul className="mt-2 overflow-y-auto">
              {found?.length === 0 ? <li className="py-3 text-muted">Nothing here says that.</li> : null}
              {found?.toReversed().map((slip) => (
                <li key={slip.id}>
                  <button
                    type="button"
                    className="block w-full border-b border-line py-2.5 text-left hover:bg-wash"
                    onClick={() => {
                      sheet.current?.close();
                      onJump(slip);
                    }}
                  >
                    <span className="flex justify-between gap-3 text-[12.5px] text-muted">
                      {nameOf(slip.userId)}
                      <PostTimestamp iso={slip.createdAt} />
                    </span>
                    <span className="line-clamp-2 break-words">{slip.body}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : view === "media" ? (
          <div className="min-h-40 overflow-y-auto">
            {found === undefined ? <p className="px-3 py-4 text-muted">Loading…</p> : null}
            {found?.length === 0 ? <p className="px-3 py-4 text-muted">No photos or videos in here yet.</p> : null}
            <ul className="grid grid-cols-3 gap-0.5">
              {found?.toReversed().map((slip) => (
                <li key={slip.id}>
                  <button
                    type="button"
                    aria-label={`${slip.photo?.video ? "Video" : "Photo"} from ${nameOf(slip.userId)}`}
                    className="relative block aspect-square w-full bg-wash hover:opacity-85"
                    onClick={() => {
                      sheet.current?.close();
                      onJump(slip);
                    }}
                  >
                    {slip.photo ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={slip.photo.url} alt="" loading="lazy" className="size-full object-cover" />
                    ) : null}
                    {slip.photo?.video ? <Icon name="play" className="absolute bottom-0 left-0 size-6 bg-paper p-1.5" /> : null}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : view === "carved" ? (
          <ul className="min-h-40 overflow-y-auto px-3 py-2">
            {carved === undefined ? <li className="py-2 text-muted">Loading…</li> : null}
            {carved?.length === 0 ? (
              <li className="py-2 text-muted">
                Nothing yet. Open the dots next to a slip and carve it in, and it stays easy to find here.
              </li>
            ) : null}
            {carved?.map((slip) => (
              <li key={slip.id} className="border-b border-line py-2.5 last:border-0">
                <span className="text-[12.5px] text-muted">{nameOf(slip.userId)}</span>
                {slip.photo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={slip.photo.url} alt="Photo" className="my-1 max-h-40 w-auto" />
                ) : null}
                {slip.photo && !slip.body ? null : <p className="whitespace-pre-line break-words">{gist(slip)}</p>}
              </li>
            ))}
          </ul>
        ) : view === "people" ? (
          <ul className="overflow-y-auto px-3">
            {booth.people.map((person) => (
              <li key={person.id}>
                <PersonLink person={person} href={`/u/${person.username}`} note={`@${person.username}`} />
              </li>
            ))}
          </ul>
        ) : view === "add" ? (
          <div className="px-3 pb-4 pt-2">
            {others.length ? (
              <>
                <FriendChecks friends={others} picked={picked} onChange={setPicked} />
                <p className="py-2 text-muted">They&apos;ll see what&apos;s said from now on, not before. Anyone who doesn&apos;t know everyone here is asked first.</p>
                <button type="button" disabled={pending || !picked.length} className="btn btn-main" onClick={run(() => addToBooth(booth.id, picked))}>
                  Add
                </button>
              </>
            ) : (
              <p className="py-3">All your regulars are already here.</p>
            )}
          </div>
        ) : view === "name" ? (
          <form
            className="flex gap-2 px-3 py-4"
            onSubmit={(event) => {
              event.preventDefault();
              run(() => nameBooth(booth.id, title))();
            }}
          >
            <input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={60} aria-label="Booth name" placeholder="Sunday table" className="field" />
            <button type="submit" disabled={pending} className="btn btn-main">
              Save
            </button>
          </form>
        ) : view === "table" ? (
          <form
            className="flex flex-col gap-4 overflow-y-auto px-3 py-4"
            onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              run(() => setTable(booth.id, { color: (form.get("color") || null) as Table["color"], backdrop: (form.get("backdrop") || null) as Table["backdrop"] }))();
            }}
          >
            <p className="text-muted">Only you see this.</p>
            <Swatches label="Color" name="color" none="Same as the app" start={table.color ?? ""} />
            <Choice legend="Tablecloth" name="backdrop" options={[["", "Plain"], ...Object.entries(BACKDROPS)] as [string, string][]} start={table.backdrop ?? ""} />
            <button type="submit" disabled={pending} className="btn btn-main self-start">
              Save
            </button>
          </form>
        ) : view === "leave" ? (
          <Confirm
            question="Leave this booth? You won't see it any more unless someone adds you again."
            yes="Leave"
            pending={pending}
            onYes={run(() => leaveBooth(booth.id))}
            onNo={() => setView("menu")}
          />
        ) : (
          <>
            <Row onClick={() => setView("search")}>Search</Row>
            <Row
              onClick={() => {
                setView("media");
                getSlips(createClient(), booth.id, { media: true }).then(setFound, () => setFound([]));
              }}
            >
              Photos and videos
            </Row>
            <Row
              onClick={() => {
                setView("carved");
                getSlips(createClient(), booth.id, { carved: true }).then(setCarved, () => setCarved([]));
              }}
            >
              What&apos;s carved in the table
            </Row>
            <Row onClick={() => setView("table")}>Change your table</Row>
            <Row disabled={pending} onClick={run(() => muteBooth(booth.id, !booth.muted))}>
              {booth.muted ? "Unmute" : "Mute: no notifications from here"}
            </Row>
            {booth.is_group ? (
              <>
                <Row onClick={() => setView("people")}>Who&apos;s here</Row>
                <Row onClick={() => setView("add")}>Add people</Row>
                <Row onClick={() => setView("name")}>{booth.title ? "Change the name" : "Name the booth"}</Row>
                <Row alert onClick={() => setView("leave")}>
                  Leave booth
                </Row>
              </>
            ) : booth.people[0] && booth.open ? (
              <Row href={`/u/${booth.people[0].username}`}>See their profile</Row>
            ) : null}
          </>
        )}
      </Sheet>
    </>
  );
}
