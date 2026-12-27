"use client";

import { useState, useTransition } from "react";
import { closeReport } from "@/app/actions/reports";

export function ReportAnswer({ id, canTakeDown }: { id: string; canTakeDown: boolean }) {
  const [sure, setSure] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const close = (takeDown: boolean) => () =>
    start(async () => setError((await closeReport(id, takeDown)).error));
  return (
    <div className="mt-3">
      <div className="flex gap-2">
        {sure ? (
          <>
            <button type="button" disabled={pending} className="btn bg-alert text-paper" onClick={close(true)}>
              Yes, delete it for everyone
            </button>
            <button type="button" className="btn btn-quiet" onClick={() => setSure(false)}>
              Cancel
            </button>
          </>
        ) : (
          <>
            {canTakeDown ? (
              <button type="button" className="btn btn-quiet text-alert" onClick={() => setSure(true)}>
                Take it down
              </button>
            ) : null}
            <button type="button" disabled={pending} className="btn btn-quiet" onClick={close(false)}>
              {canTakeDown ? "Leave it up" : "Mark as handled"}
            </button>
          </>
        )}
      </div>
      {error ? <p className="mt-2 text-alert">{error}</p> : null}
    </div>
  );
}
