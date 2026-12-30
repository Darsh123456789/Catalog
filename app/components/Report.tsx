"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { blockReported, report, type ReportKind } from "@/app/actions/reports";
import { Icon } from "@/app/components/Icon";
import { Sheet } from "@/app/components/Sheet";
import { HELPLINES, REASONS } from "@/lib/reports";

/** Why, and anything else worth knowing. The person reported is never told who. */
export function ReportForm({ kind, id, onDone }: { kind: ReportKind; id: string; onDone?: () => void }) {
  const [reason, setReason] = useState<string>();
  const [details, setDetails] = useState("");
  const [error, setError] = useState<string>();
  const [sent, setSent] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [pending, start] = useTransition();
  const router = useRouter();
  // Read only as the sheet closes. A refresh any sooner would take the sheet away too.
  const nothingLeft = useRef(false);
  // Once the sheet closes, the card they reported leaves the page. After blocking someone,
  // their profile and cards aren't there to go back to.
  useEffect(() => {
    if (!sent) return;
    return () => {
      if (nothingLeft.current && /^\/(u|post)\//.test(location.pathname)) router.push("/");
      else router.refresh();
    };
  }, [sent, router]);
  if (sent) {
    return (
      <div role="status" className="overflow-y-auto px-3 py-5">
        <p className="font-medium">Reported. Thank you.</p>
        <p className="mt-1">
          They won&apos;t know it was you.
          {reason === "unsafe" || reason === "minor"
            ? " If someone is in danger right now, call your local emergency number."
            : ""}
        </p>
        {reason === "unsafe" ? <SomeoneToTalkTo /> : null}
        {blocked ? <p className="mt-3">Blocked. You won&apos;t see each other any more.</p> : null}
        {error ? (
          <p role="alert" className="mt-3 text-alert">
            {error}
          </p>
        ) : null}
        <div className="mt-4 flex flex-wrap gap-2">
          {blocked ? null : (
            <button
              type="button"
              disabled={pending}
              className="btn btn-quiet"
              onClick={() =>
                start(async () => {
                  const result = await blockReported(kind, id);
                  setError(result.error);
                  if (result.error) return;
                  nothingLeft.current = true;
                  setBlocked(true);
                })
              }
            >
              Block them too
            </button>
          )}
          {onDone ? (
            <button type="button" className="btn btn-quiet" onClick={onDone}>
              Done
            </button>
          ) : null}
        </div>
      </div>
    );
  }
  return (
    <form
      className="overflow-y-auto px-3 pb-4 pt-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (!reason) return setError("Pick a reason first.");
        start(async () => {
          const result = await report(kind, id, reason, details);
          setError(result.error);
          if (!result.error) setSent(true);
        });
      }}
    >
      <fieldset>
        <legend className="mb-1 font-medium">What&apos;s wrong?</legend>
        {Object.entries(REASONS).map(([value, label]) => (
          <label key={value} className="flex min-h-11 cursor-pointer items-center gap-3 hover:bg-wash">
            <input
              type="radio"
              name="reason"
              checked={reason === value}
              onChange={() => setReason(value)}
              className="size-5 shrink-0 accent-ink"
            />
            {label}
          </label>
        ))}
      </fieldset>
      <textarea
        value={details}
        onChange={(event) => setDetails(event.target.value)}
        rows={2}
        maxLength={500}
        aria-label="Anything else?"
        placeholder="Anything else? (optional)"
        className="field mt-2"
      />
      {error ? (
        <p role="alert" className="mt-2 text-alert">
          {error}
        </p>
      ) : null}
      <button type="submit" disabled={pending} className="btn btn-main mt-3">
        Send report
      </button>
    </form>
  );
}

/** For when someone could get hurt. Buttons, because that's no time to copy out a number. */
function SomeoneToTalkTo() {
  return (
    <div className="mt-4 border-l-2 border-tab pl-3">
      <p>
        If you or someone you know needs to talk, 988 is free in the US, day or night. Anywhere else, Find a
        Helpline lists people near you.
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <a href="tel:988" className="btn btn-main">
          Call 988
        </a>
        <a href="sms:988" className="btn btn-quiet">
          Text 988
        </a>
        <a href={HELPLINES} target="_blank" rel="noreferrer" className="btn btn-quiet">
          Find a Helpline
        </a>
      </div>
    </div>
  );
}

/** `small` is a flag among a row of small icons. */
export function ReportButton({ kind, id, small = false }: { kind: ReportKind; id: string; small?: boolean }) {
  const sheet = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-label={small ? "Report" : undefined}
        title={small ? "Report" : undefined}
        className={small ? "grid size-8 pointer-coarse:size-11 place-items-center hover:text-alert" : "-my-1 min-h-11 min-w-11 hover:underline"}
        onClick={() => {
          setOpen(true);
          sheet.current?.showModal();
        }}
      >
        {small ? <Icon name="flag" className="size-[15px]" /> : "Report"}
      </button>
      <Sheet label="Report" sheet={sheet} onClose={() => setOpen(false)}>
        {open ? <ReportForm kind={kind} id={id} onDone={() => sheet.current?.close()} /> : null}
      </Sheet>
    </>
  );
}
