"use client";

import { useState, useTransition } from "react";
import { acceptRequest, endConnection, sendRequest, setBlocked } from "@/app/actions/people";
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

  const button = (label: string, action: () => void, main = false) => (
    <button
      type="button"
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
        {friendship === "none" ? button("Add friend", run(() => sendRequest(personId), "sent"), true) : null}
        {friendship === "sent" ? button("Cancel request", run(() => endConnection(personId))) : null}
        {friendship === "received" ? (
          <>
            {button("Accept", run(() => acceptRequest(personId), "sent"), true)}
            {button("Decline", run(() => endConnection(personId)))}
          </>
        ) : null}
        {friendship === "friends" && !confirming ? button("Regular", () => setConfirming(true)) : null}
        {friendship === "friends" && confirming ? (
          <>
            {button("Remove friend", run(() => endConnection(personId)))}
            {button("Keep", () => setConfirming(false))}
          </>
        ) : null}
        {friendship === "blocked" ? button("Unblock", run(() => setBlocked(personId, false))) : null}
      </div>
      {error ? <p className="mt-1 text-alert">{error}</p> : null}
    </div>
  );
}
