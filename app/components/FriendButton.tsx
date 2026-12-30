"use client";

import { useEffect, useState, useTransition } from "react";
import { addBack, addPerson, endConnection, letIn, setBlocked } from "@/app/actions/people";
import { KnowThem } from "@/app/components/young/KnowThem";
import { buzz } from "@/lib/haptics";
import type { Friendship, FormState } from "@/types/database";
import { createClient } from "@/utils/supabase/client";

/** Letting someone in without adding them back. It can't work when someone under 18 asks an adult. */
function useCanLetIn(personId: string, asked: boolean) {
  const [can, setCan] = useState(false);
  useEffect(() => {
    if (!asked) return;
    let gone = false;
    void createClient()
      .rpc("can_let_in", { p_person: personId })
      .then(({ data, error }) => {
        // PGRST202: a database without 014, where the button was always there.
        if (!gone) setCan(error ? error.code === "PGRST202" : data === true);
      });
    return () => {
      gone = true;
    };
  }, [personId, asked]);
  return asked && can;
}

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
  // What to do once someone under 18 has said they know this person.
  const [adding, setAdding] = useState<(() => Promise<FormState>) | null>(null);
  const canLetIn = useCanLetIn(personId, friendship === "requested");
  const run = (action: () => Promise<FormState>) => () => {
    buzz();
    start(async () => {
      setError((await action()).error);
      setConfirming(false);
    });
  };

  /** Someone under 18 is asked first when they have no friends in common. The database knows. */
  const add = (action: () => Promise<FormState>, sure = false) =>
    start(async () => {
      const { data: ask } = await createClient().rpc("before_adding", { p_person: personId, p_sure: sure });
      if (ask === true && !sure) return setAdding(() => action);
      buzz("sent");
      setError((await action()).error);
    });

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
        {friendship === "none" ? button("Add", () => add(() => addPerson(personId)), true) : null}
        {friendship === "asked" ? button("Take back request", run(() => endConnection(personId))) : null}
        {friendship === "received" ? button("Add back", () => add(() => addBack(personId)), true) : null}
        {friendship === "requested" ? (
          <>
            {button("Add back", () => add(() => addBack(personId)), true)}
            {canLetIn ? button("Just let them see", run(() => letIn(personId))) : null}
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
      {adding ? (
        <KnowThem
          name={name}
          onNo={() => setAdding(null)}
          onYes={() => {
            setAdding(null);
            add(adding, true);
          }}
        />
      ) : null}
    </div>
  );
}
