"use client";

import { useEffect, useState, useTransition } from "react";
import { setCard, setLimits } from "@/app/actions/posts";
import { FriendChecks } from "@/app/components/FriendChecks";
import { getFriendships } from "@/lib/people";
import { PROFILE_COLUMNS } from "@/lib/posts";
import { useKept } from "@/lib/useKept";
import type { FeedPost, FormState, Profile } from "@/types/database";
import { createClient } from "@/utils/supabase/client";

function Toggle({ label, on, save }: { label: string; on: boolean; save: (on: boolean) => Promise<FormState> }) {
  const [checked, setChecked] = useKept(on);
  const [, start] = useTransition();
  return (
    <label className="flex min-h-12 cursor-pointer items-center justify-between gap-4 border-b border-line px-3">
      {label}
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        className="switch mt-0"
        onChange={(event) => {
          const next = event.target.checked;
          setChecked(next);
          start(async () => {
            if ((await save(next)).error) setChecked(!next);
          });
        }}
      />
    </label>
  );
}

/** What people can do under one of your cards, and who can't. */
export function NoteSettings({ post, onDone }: { post: FeedPost; onDone: () => void }) {
  const [people, setPeople] = useState<Profile[]>();
  const [limited, setLimited] = useState<string[]>([]);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();

  useEffect(() => {
    let gone = false;
    async function load() {
      const supabase = createClient();
      const [friendships, { data: limits }] = await Promise.all([
        getFriendships(supabase, post.viewer),
        supabase.from("post_limits").select("user_id").eq("post_id", post.id),
      ]);
      const already = (limits ?? []).map((row) => row.user_id as string);
      const ids = new Set([
        ...[...friendships].filter(([, kind]) => kind === "friends" || kind === "added").map(([id]) => id),
        ...post.notes.flatMap((note) => (note.isMine ? [] : (note.author?.id ?? []))),
        ...already,
      ]);
      const { data } = await supabase.from("profiles").select(PROFILE_COLUMNS).in("id", [...ids]).order("full_name");
      if (gone) return;
      setPeople((data ?? []) as Profile[]);
      setLimited(already);
    }
    load().catch(() => !gone && setPeople([]));
    return () => {
      gone = true;
    };
  }, [post]);

  return (
    <div className="overflow-y-auto pb-4">
      <Toggle label="Let people write notes" on={!post.notesOff} save={(on) => setCard(post.id, { notes_off: !on })} />
      <Toggle label="Let people reply to notes" on={!post.repliesOff} save={(on) => setCard(post.id, { replies_off: !on })} />
      <Toggle label="Let people like notes" on={!post.noteLikesOff} save={(on) => setCard(post.id, { note_likes_off: !on })} />
      <div className="px-3 pt-4">
        <h3 className="font-medium">Not these people</h3>
        <p className="mb-1 text-muted">They still see the card, but can&apos;t write, reply or like notes. They aren&apos;t told.</p>
        {people === undefined ? (
          <p className="py-3 text-muted">Loading…</p>
        ) : people.length ? (
          <>
            <FriendChecks friends={people} picked={limited} onChange={setLimited} />
            {error ? (
              <p role="alert" className="mt-2 text-alert">
                {error}
              </p>
            ) : null}
            <button
              type="button"
              disabled={pending}
              className="btn btn-main mt-3"
              onClick={() =>
                start(async () => {
                  const result = await setLimits(post.id, limited);
                  setError(result.error);
                  if (!result.error) onDone();
                })
              }
            >
              Save
            </button>
          </>
        ) : (
          <p className="py-2">Nobody else can see your cards yet.</p>
        )}
      </div>
    </div>
  );
}
