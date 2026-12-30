"use client";

import { useState, useTransition } from "react";
import { addBack, addPerson, endConnection, letIn, setBlocked } from "@/app/actions/people";
import { buzz } from "@/lib/haptics";
import type { Friendship, FormState } from "@/types/database";

export function FriendButton({
  personId,
  name,
  friendship,
}: {
  personId: string;
  name: string;
  friendship: Friendship;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  const [confirming, setConfirming] = useState(false);
  const run = (action: () => Promise<FormState>, feel?: "sent") => () => {
    buzz(feel);
    start(async () => {
      setError((await action()).error);
      setConfirming(false);
    });
  };

  const button = (label: string, action: () => void, main = false, first = false) => (
    <button
      type="button"
      // The button that was pressed is gone, so a screen reader starts at the safe answer.
      autoFocus={first}
      disabled={pending}
      onClick={action}
      aria-label={`${label}: ${name}`}
      className={`btn ${main ? "btn-main" : "btn-quiet"}`}
    >
      {label}
    </button>
  );

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {friendship === "none" ? button("Add", run(() => addPerson(personId), "sent"), true) : null}
        {friendship === "asked" ? button("Take back request", run(() => endConnection(personId))) : null}
        {friendship === "received" ? button("Add back", run(() => addBack(personId), "sent"), true) : null}
        {friendship === "requested" ? (
          <>
            {button("Add back", run(() => addBack(personId), "sent"), true)}
            {button("Just let them see", run(() => letIn(personId)))}
            {button("No", run(() => endConnection(personId)))}
          </>
        ) : null}
        {friendship === "added" && !confirming ? button("Added", () => setConfirming(true)) : null}
        {friendship === "friends" && !confirming ? button("Regular", () => setConfirming(true)) : null}
        {confirming && (friendship === "friends" || friendship === "added") ? (
          <>
            {button("Remove", run(() => endConnection(personId)))}
            {button("Keep", () => setConfirming(false), false, true)}
          </>
        ) : null}
        {friendship === "blocked" ? button("Unblock", run(() => setBlocked(personId, false))) : null}
      </div>
      {error ? <p className="mt-1 text-alert">{error}</p> : null}
    </div>
  );
}
