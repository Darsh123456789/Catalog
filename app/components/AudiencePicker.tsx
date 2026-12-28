"use client";

import { useState } from "react";
import { Avatar } from "@/app/components/Avatar";
import { displayName } from "@/lib/people";
import type { Audience, Profile } from "@/types/database";

const choices: { value: Audience; label: string }[] = [
  { value: "everyone", label: "All regulars" },
  { value: "only", label: "Only some" },
  { value: "except", label: "All but some" },
  { value: "me", label: "Only me" },
];

/** Reads into the form around it as `audience` and any number of `person`. */
export function AudiencePicker({
  friends,
  audience = "everyone",
  people = [],
  onChange,
}: {
  friends: Profile[];
  audience?: Audience;
  people?: string[];
  onChange?: (audience: Audience) => void;
}) {
  const [chosen, setChosen] = useState(audience);
  return (
    <fieldset>
      <legend className="mb-2 text-muted">Who can see it</legend>
      <div className="grid grid-cols-4 gap-0.5">
        {choices.map(({ value, label }) => (
          <label
            key={value}
            className="grid min-h-11 cursor-pointer place-items-center bg-track px-1 text-center leading-tight has-checked:bg-tab has-checked:font-medium has-checked:text-on-tab has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink"
          >
            <input
              type="radio"
              name="audience"
              value={value}
              checked={chosen === value}
              onChange={() => {
                setChosen(value);
                onChange?.(value);
              }}
              className="sr-only"
            />
            {label}
          </label>
        ))}
      </div>
      {chosen === "me" ? (
        <p className="mt-3 text-muted">Nobody else sees it, not even in a shared catalog.</p>
      ) : chosen === "everyone" ? null : friends.length ? (
        <>
          <p className="mb-1 mt-3">
            {chosen === "only" ? "Pick who sees it." : "Pick who doesn't see it."}{" "}
            <span className="text-muted">Nobody else can tell.</span>
          </p>
          <ul className="max-h-64 overflow-y-auto">
            {friends.map((friend) => (
              <li key={friend.id}>
                <label className="flex min-h-12 cursor-pointer items-center gap-3 hover:bg-wash">
                  <input
                    type="checkbox"
                    name="person"
                    value={friend.id}
                    defaultChecked={people.includes(friend.id)}
                    className="size-5 shrink-0 accent-ink"
                  />
                  <Avatar person={friend} />
                  <span className="truncate">{displayName(friend)}</span>
                </label>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="mt-3 text-muted">You don&apos;t have any regulars to pick from yet.</p>
      )}
    </fieldset>
  );
}
