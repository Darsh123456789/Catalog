"use client";

import { useRef, useState, useTransition } from "react";
import { answerBooth } from "@/app/components/young/actions";
import { askLine, type BoothAsk } from "@/app/components/young/asks";
import { PersonLink } from "@/app/components/PersonRow";
import { ReportForm } from "@/app/components/Report";
import { Sheet } from "@/app/components/Sheet";
import { buzz } from "@/lib/haptics";
import { displayName } from "@/lib/people";

/** Who asked, who's there, and nothing else. They can't see that you've looked. */
export function AskCard({ ask }: { ask: BoothAsk }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  const [reporting, setReporting] = useState(false);
  const sheet = useRef<HTMLDialogElement>(null);
  const answer = (yes: boolean) => () => {
    buzz(yes ? "sent" : undefined);
    start(async () => setError((await answerBooth(ask.booth_id, yes))?.error));
  };
  const who = displayName(ask.asked_by);
  return (
    <article className="bg-wash px-3 py-3">
      <h2 className="font-medium">{askLine(ask)}</h2>
      <p className="mt-0.5 text-muted">
        You&apos;ll see what&apos;s said once you sit down. If you say no, nobody is told.
      </p>
      <ul className="my-1.5 max-h-72 overflow-y-auto">
        {ask.people.map((person) => (
          <li key={person.id}>
            <PersonLink
              person={person}
              href={`/u/${person.username}`}
              note={[person.regular ? "Your regular" : "You don't know them", person.here ? null : "asked too"].filter(Boolean).join(", ")}
            />
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={pending} onClick={answer(true)} className="btn btn-main">
          Sit down
        </button>
        <button type="button" disabled={pending} onClick={answer(false)} className="btn btn-quiet bg-paper">
          No thanks
        </button>
        <button
          type="button"
          onClick={() => {
            setReporting(true);
            sheet.current?.showModal();
          }}
          className="btn text-muted hover:text-ink hover:underline"
        >
          Report {who.split(" ")[0]}
        </button>
      </div>
      {error ? (
        <p role="alert" className="mt-2 text-alert">
          {error}
        </p>
      ) : null}
      <Sheet label="Report" sheet={sheet} onClose={() => setReporting(false)}>
        {reporting ? <ReportForm kind="person" id={ask.asked_by.id} onDone={() => sheet.current?.close()} /> : null}
      </Sheet>
    </article>
  );
}
