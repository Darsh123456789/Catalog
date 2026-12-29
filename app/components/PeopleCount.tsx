"use client";

import Link from "next/link";
import { useLayoutEffect, useRef, useState } from "react";
import { Avatar } from "@/app/components/Avatar";
import { FriendButton } from "@/app/components/FriendButton";
import { Icon } from "@/app/components/Icon";
import { Tab } from "@/app/components/Tab";
import { displayName, standing, type Connection } from "@/lib/people";
import type { Friendship, Profile } from "@/types/database";
import { createClient } from "@/utils/supabase/client";

type Person = Pick<Profile, "id" | "username" | "full_name" | "avatar_url">;
type Found = { people: Person[]; with: Map<string, Friendship> };

const about = {
  regulars: { mine: "You've added each other.", theirs: "They've added each other." },
  followers: { mine: "Everyone who has added you, whether or not you've added them back.", theirs: "Everyone who has added them." },
};

/** A number on a profile that opens the people behind it. */
export function PeopleCount({ person, me, name, kind, count, label }: { person: string; me: string; name: string; kind: "regulars" | "followers"; count: number; label: string }) {
  const popup = useRef<HTMLDialogElement>(null);
  const [found, setFound] = useState<Found | null>(null);
  const [failed, setFailed] = useState(false);
  const [typed, setTyped] = useState("");
  // Next.js keeps a page alive after you leave it, so close this on the way out.
  useLayoutEffect(() => {
    const dialog = popup.current;
    return () => dialog?.close();
  }, []);

  async function load() {
    setFailed(false);
    const supabase = createClient();
    const [people, connections] = await Promise.all([
      supabase.rpc("people_of", { p_person: person, p_kind: kind }),
      supabase.from("connections").select("requester_id, addressee_id, status, agreed"),
    ]);
    if (people.error || connections.error) return setFailed(true);
    setFound({
      people: people.data as Person[],
      with: new Map(
        (connections.data as Connection[]).map((row) => [row.requester_id === me ? row.addressee_id : row.requester_id, standing(row, me)]),
      ),
    });
  }

  const title = kind === "regulars" ? "Regulars" : "Followers";
  const mine = person === me;
  const term = typed.trim().toLowerCase();
  const shown = found?.people.filter(({ username, full_name }) => `${username} ${full_name ?? ""}`.toLowerCase().includes(term));
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => {
          popup.current?.showModal();
          void load();
        }}
        className="group -mx-1.5 -my-1 flex flex-col px-1.5 py-1 text-left hover:bg-wash"
      >
        <span className="text-[22px] font-light leading-tight tabular-nums">{count}</span>
        <span className="text-[12.5px] text-muted group-hover:text-ink group-hover:underline">{label}</span>
      </button>
      <dialog
        ref={popup}
        aria-label={mine ? `Your ${kind}` : `${name}'s ${kind}`}
        className="popup"
        onClose={() => setTyped("")}
        onClick={(event) => {
          const target = event.target as Element;
          if (target === event.currentTarget || target.closest("a")) event.currentTarget.close();
        }}
      >
        <div className="flex items-end justify-between pl-2.5">
          <Tab size="md" tone="paper">
            {title}
          </Tab>
          <button type="button" aria-label="Close" onClick={() => popup.current?.close()} className="grid size-9 place-items-center bg-paper hover:bg-wash">
            <Icon name="close" className="size-4" />
          </button>
        </div>
        <div className="bg-paper px-3 pt-2.5">
          <label className="flex items-center gap-2 border border-line pl-2.5 focus-within:border-ink">
            <Icon name="search" className="size-[18px] text-muted" />
            <input type="search" value={typed} onChange={(event) => setTyped(event.target.value)} aria-label={`Search ${kind}`} placeholder="Search by name or username" autoComplete="off" className="bare h-10 min-w-0" />
          </label>
          {/* Room for ten, on any screen that has it. */}
          <ul className="people-ten mt-1.5" aria-busy={!found && !failed}>
            {shown?.map((one) => {
              const how = howWith(found!, one.id, me);
              return (
                <li key={one.id} className="flex items-center gap-2.5">
                  <Link href={one.id === me ? "/me" : `/u/${one.username}`} className="flex min-w-0 flex-1 items-center gap-2.5 self-stretch hover:underline">
                    <Avatar person={one} />
                    <span className="min-w-0 truncate">
                      <span className="font-medium">{displayName(one)}</span>
                      {one.full_name ? <span className="ml-1.5 text-[13px] text-muted">@{one.username}</span> : null}
                    </span>
                  </Link>
                  {how && how !== "friends" ? (
                    <span className="small-buttons shrink-0">
                      <FriendButton key={how} personId={one.id} name={displayName(one)} friendship={how} />
                    </span>
                  ) : null}
                </li>
              );
            })}
            {failed ? (
              <li className="flex-col !items-start justify-center gap-2 !h-auto py-4" role="alert">
                This list didn&apos;t open.
                <button type="button" onClick={() => void load()} className="btn btn-quiet">
                  Try again
                </button>
              </li>
            ) : shown && !shown.length ? (
              <li className="text-muted">{term ? `Nobody here called "${typed.trim()}".` : "Nobody yet."}</li>
            ) : !found ? (
              <li role="status" className="text-muted">Opening…</li>
            ) : null}
          </ul>
          <p className="border-t border-line py-2 text-[13px] text-muted">{about[kind][mine ? "mine" : "theirs"]}</p>
        </div>
      </dialog>
    </>
  );
}

const howWith = (found: Found, id: string, me: string): Friendship | null => (id === me ? null : (found.with.get(id) ?? "none"));
