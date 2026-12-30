"use client";

import { useId, useState, useTransition, type ReactNode } from "react";
import {
  closeAccount,
  closeReport,
  keepAYear,
  reopenAccount,
  saveReportNote,
  settleTakedown,
  slipsAround,
  type NearSlip,
} from "@/app/actions/reports";
import { PostTimestamp } from "@/app/components/PostTimestamp";
import { REASONS, type Reason } from "@/lib/reports";
import type { FormState } from "@/types/database";

/** Runs something and says so if it didn't work. */
function useAsk() {
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const ask = (action: () => Promise<FormState>, then?: () => void) => () =>
    start(async () => {
      const result = await action();
      setError(result.error);
      if (!result.error) then?.();
    });
  const said = error ? (
    <p role="alert" className="mt-2 w-full text-alert">
      {error}
    </p>
  ) : null;
  return { ask, pending, said };
}

/** A button that asks once more before it does anything. */
function Twice({ label, question, yes, alert = false, pending, onYes, children }: {
  label: string;
  question: string;
  yes: string;
  alert?: boolean;
  pending: boolean;
  onYes: () => void;
  children?: ReactNode;
}) {
  const [sure, setSure] = useState(false);
  if (!sure) {
    return (
      <button type="button" disabled={pending} className={`btn btn-quiet ${alert ? "text-alert" : ""}`} onClick={() => setSure(true)}>
        {label}
      </button>
    );
  }
  return (
    <div role="group" aria-label={label} className="w-full border-t border-line pt-3">
      <p className="mb-3">{question}</p>
      {children}
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={pending} className={`btn ${alert ? "bg-alert text-paper" : "btn-main"}`} onClick={onYes}>
          {yes}
        </button>
        {/* The button that was pressed is gone, so a screen reader starts at the safe answer. */}
        <button type="button" autoFocus className="btn btn-quiet" onClick={() => setSure(false)}>
          Cancel
        </button>
      </div>
    </div>
  );
}

export function Answer({ id, canTakeDown, reason }: { id: string; canTakeDown: boolean; reason: Reason | null }) {
  const { ask, pending, said } = useAsk();
  const [rule, setRule] = useState<Reason>(reason ?? "other");
  const field = useId();
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {canTakeDown ? (
        <Twice
          label="Take it down"
          question="It disappears for everyone now, and is erased in 30 days. You can put it back until then."
          yes="Take it down"
          alert
          pending={pending}
          onYes={ask(() => closeReport(id, true, rule))}
        >
          <label htmlFor={field} className="mb-1.5 block font-medium">
            The rule it broke
          </label>
          <select id={field} value={rule} onChange={(event) => setRule(event.target.value as Reason)} className="field mb-2">
            {Object.entries(REASONS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <p className="mb-3 text-muted">
            {rule === "minor" || reason === "minor"
              ? "They won't be told anything."
              : "They'll hear which rule, and can write back once. They won't hear who reported it."}
          </p>
        </Twice>
      ) : null}
      <button type="button" disabled={pending} className="btn btn-quiet" onClick={ask(() => closeReport(id, false))}>
        {canTakeDown ? "Leave it up" : "Mark as handled"}
      </button>
      {said}
    </div>
  );
}

export function PutBack({ id, waiting, at, held, told }: { id: string; waiting: boolean; at: string; held: boolean; told: boolean }) {
  const { ask, pending, said } = useAsk();
  return (
    <div className="mt-3">
      <p className="mb-2 text-muted">
        {held ? "It's hidden, and won't be erased while it's being kept." : (
          <>
            It&apos;s hidden, and will be erased on{" "}
            <PostTimestamp iso={new Date(Date.parse(at) + 30 * 86_400_000).toISOString()} style="day" />.
          </>
        )}
      </p>
      <div className="flex flex-wrap gap-2">
        <Twice
          label="Put it back"
          question={told ? "It shows up again where it was, and they'll hear that it's back." : "It shows up again where it was. They won't be told anything."}
          yes="Put it back"
          pending={pending}
          onYes={ask(() => settleTakedown(id, true))}
        />
        {waiting ? (
          <button type="button" disabled={pending} className="btn btn-quiet" onClick={ask(() => settleTakedown(id, false))}>
            Leave it down
          </button>
        ) : null}
      </div>
      {said}
    </div>
  );
}

export function AccountTool({ id, name }: { id: string; name: string }) {
  const { ask, pending, said } = useAsk();
  return (
    <>
      <Twice
        label="Close their account"
        question={`This ends ${name}'s visit everywhere right now. They can't log in, and everything they made is hidden. You can open it again later.`}
        yes="Close the account"
        alert
        pending={pending}
        onYes={ask(() => closeAccount(id))}
      />
      {said}
    </>
  );
}

export function Reopen({ id, name }: { id: string; name: string }) {
  const { ask, pending, said } = useAsk();
  return (
    <>
      <Twice
        label="Open it again"
        question={`${name} can log in again, and what they made shows up again.`}
        yes="Open it again"
        pending={pending}
        onYes={ask(() => reopenAccount(id))}
      />
      {said}
    </>
  );
}

export function KeepYear({ id, until }: { id: string; until: string | null }) {
  const { ask, pending, said } = useAsk();
  if (until) {
    return (
      <p className="flex min-h-11 items-center text-muted">
        <span>
          Kept until <PostTimestamp iso={until} style="day" />
        </span>
      </p>
    );
  }
  return (
    <>
      <Twice
        label="Keep for a year"
        question="Press this when you've sent it to report.cybertip.org. The law asks you to keep the copy for a year, so this can't be undone."
        yes="Keep for a year"
        pending={pending}
        onYes={ask(() => keepAYear(id))}
      />
      {said}
    </>
  );
}

export function NoteBox({ id, note }: { id: string; note: string | null }) {
  const { ask, pending, said } = useAsk();
  const [words, setWords] = useState(note ?? "");
  const [saved, setSaved] = useState(note ?? "");
  const field = useId();
  return (
    <div className="mt-4">
      <label htmlFor={field} className="mb-1.5 block font-medium">
        Your note
      </label>
      <textarea
        id={field}
        rows={2}
        maxLength={2000}
        value={words}
        placeholder="Only you see this"
        onChange={(event) => setWords(event.target.value)}
        className="field"
      />
      {words.trim() !== saved ? (
        <button
          type="button"
          disabled={pending}
          className="btn btn-quiet mt-2"
          onClick={ask(() => saveReportNote(id, words), () => setSaved(words.trim()))}
        >
          Save note
        </button>
      ) : null}
      {said}
    </div>
  );
}

export type Shown = { kind: "photo" | "video" | "voice" | "still"; url: string; poster?: string };

/** What was reported. Some of it stays covered until you ask, so nobody sees it by accident. */
export function Files({ files, covered }: { files: Shown[]; covered: boolean }) {
  const [open, setOpen] = useState(!covered);
  if (!files.length) return null;
  if (!open) {
    return (
      <button type="button" className="btn btn-quiet mt-3" onClick={() => setOpen(true)}>
        {files.length === 1 ? "Show what was reported" : `Show what was reported (${files.length})`}
      </button>
    );
  }
  return (
    <div className="mt-3">
      <div className="flex flex-wrap gap-1.5">
        {files.map(({ kind, url, poster }) =>
          kind === "voice" ? (
            <audio key={url} controls preload="none" src={url} aria-label="Reported voice note" className="w-full max-w-sm" />
          ) : kind === "video" ? (
            <video key={url} controls playsInline preload="none" poster={poster} src={url} aria-label="Reported video" className="max-h-80 max-w-full bg-wash" />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={url} src={url} alt="Reported photo" className="max-h-80 max-w-full bg-wash object-contain" />
          ),
        )}
      </div>
      {covered ? (
        <button type="button" className="btn btn-quiet mt-2" onClick={() => setOpen(false)}>
          Cover it again
        </button>
      ) : null}
    </div>
  );
}

const has = { photo: "Photo", video: "Video", voice: "Voice note", card: "A card", "taken back": "Took back a slip" };

export function Around({ id, lookedAt }: { id: string; lookedAt: string | null }) {
  const [slips, setSlips] = useState<NearSlip[]>();
  const { ask, pending, said } = useAsk();
  if (slips) {
    return (
      <div className="mt-3">
        <h4 className="mb-1.5 font-medium">Around it</h4>
        <ul className="border-t border-line">
          {slips.map((slip) => (
            <li key={slip.id} className={`border-b border-line px-3 py-2 ${slip.reported ? "bg-tab text-on-tab" : ""}`}>
              <span className="font-medium">{slip.who}</span>
              {slip.reported ? " (reported)" : ""}
              <span className={slip.reported ? "" : "text-muted"}>
                , <PostTimestamp iso={slip.created_at} style="full" />
              </span>
              <span className="block whitespace-pre-line break-words">
                {[slip.body, slip.has ? has[slip.has] : null].filter(Boolean).join(" ") || "No words"}
              </span>
            </li>
          ))}
        </ul>
        {slips.length === 1 ? <p className="mt-1.5 text-muted">Nothing else is left around it.</p> : null}
      </div>
    );
  }
  return (
    <div className="mt-3">
      <button
        type="button"
        disabled={pending}
        className="btn btn-quiet"
        onClick={ask(async () => {
          const result = await slipsAround(id);
          setSlips(result.slips);
          return { error: result.error };
        })}
      >
        Show three slips before and after
      </button>
      <p className="mt-1.5 text-muted">
        Opening them is written down.
        {lookedAt ? (
          <>
            {" "}
            Last opened <PostTimestamp iso={lookedAt} style="full" />.
          </>
        ) : null}
      </p>
      {said}
    </div>
  );
}
