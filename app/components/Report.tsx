"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { report, type ReportKind } from "@/app/actions/reports";
import { Sheet } from "@/app/components/Sheet";
import { REASONS } from "@/lib/reports";

/** Why, and anything else worth knowing. The person reported is never told who. */
export function ReportForm({ kind, id, onDone }: { kind: ReportKind; id: string; onDone?: () => void }) {
  const [reason, setReason] = useState<string>();
  const [details, setDetails] = useState("");
  const [error, setError] = useState<string>();
  const [sent, setSent] = useState(false);
  const [pending, start] = useTransition();
  const router = useRouter();
  // Once the sheet closes, the card they reported leaves the page.
  useEffect(() => {
    if (sent) return () => router.refresh();
  }, [sent, router]);
  if (sent) {
    return (
      <div role="status" className="px-3 py-5">
        <p className="font-medium">Reported. Thank you.</p>
        <p className="mt-1">
          They won&apos;t know it was you.
          {reason === "unsafe" || reason === "minor"
            ? " If someone is in danger right now, call your local emergency number."
            : ""}
        </p>
        {onDone ? (
          <button type="button" className="btn btn-quiet mt-4" onClick={onDone}>
            Done
          </button>
        ) : null}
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

export function ReportButton({ kind, id }: { kind: ReportKind; id: string }) {
  const sheet = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="min-h-7 hover:underline"
        onClick={() => {
          setOpen(true);
          sheet.current?.showModal();
        }}
      >
        Report
      </button>
      <Sheet label="Report" sheet={sheet} onClose={() => setOpen(false)}>
        {open ? <ReportForm kind={kind} id={id} onDone={() => sheet.current?.close()} /> : null}
      </Sheet>
    </>
  );
}
