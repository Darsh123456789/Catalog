"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { addToBooth, leaveBooth, muteBooth, nameBooth } from "@/app/actions/booth";
import { FriendChecks } from "@/app/components/FriendChecks";
import { Confirm, MenuButton, Row } from "@/app/components/MenuParts";
import { PersonLink } from "@/app/components/PersonRow";
import { Sheet } from "@/app/components/Sheet";
import { getSlips, gist, type Booth, type Slip } from "@/lib/booth";
import type { FormState, Profile } from "@/types/database";
import { createClient } from "@/utils/supabase/client";

type View = "menu" | "carved" | "people" | "add" | "name" | "leave";
const labels: Record<View, string> = {
  menu: "This booth",
  carved: "Carved in the table",
  people: "Who's here",
  add: "Add people",
  name: "Name the booth",
  leave: "This booth",
};

export function BoothMenu({
  booth,
  friends,
  nameOf,
}: {
  booth: Booth;
  friends: Profile[];
  nameOf: (id: string) => string;
}) {
  const sheet = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>("menu");
  const [carved, setCarved] = useState<Slip[]>();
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
        }}
      >
        {error ? (
          <p role="alert" className="px-3 pt-3 text-alert">
            {error}
          </p>
        ) : null}
        {!open ? null : view === "carved" ? (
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
                <p className="py-2 text-muted">They&apos;ll see what&apos;s said from now on, not before.</p>
                <button type="button" disabled={pending || !picked.length} className="btn btn-main" onClick={run(() => addToBooth(booth.id, picked))}>
                  Add
                </button>
              </>
            ) : (
              <p className="py-3">All your friends are already here.</p>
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
            <Row
              onClick={() => {
                setView("carved");
                getSlips(createClient(), booth.id, { carved: true }).then(setCarved, () => setCarved([]));
              }}
            >
              What&apos;s carved in the table
            </Row>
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
            ) : booth.people[0] ? (
              <Row href={`/u/${booth.people[0].username}`}>See their profile</Row>
            ) : null}
          </>
        )}
      </Sheet>
    </>
  );
}
