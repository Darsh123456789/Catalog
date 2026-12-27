"use client";

import { useActionState } from "react";
import { startFriendship } from "@/app/actions/pages";
import { Avatar } from "@/app/components/Avatar";
import { keepValues } from "@/lib/forms";
import { displayName } from "@/lib/people";
import type { Profile } from "@/types/database";

export function FriendshipForm({
  friends,
  chosen,
  title,
}: {
  friends: Profile[];
  chosen?: string;
  title: string;
}) {
  const [state, action, pending] = useActionState(startFriendship, {});
  return (
    <form action={action} onSubmit={keepValues(action)} className="flex flex-col gap-6 px-3 md:px-0">
      <label className="flex flex-col gap-1.5">
        <span className="font-medium">Name</span>
        <input name="title" defaultValue={title} required maxLength={80} placeholder="Us, since ninth grade" className="field" />
      </label>
      <fieldset>
        <legend className="mb-1 font-medium">Who&apos;s on it?</legend>
        <ul className="max-h-80 overflow-y-auto">
          {friends.map((friend) => (
            <li key={friend.id}>
              <label className="flex min-h-12 cursor-pointer items-center gap-3 hover:bg-wash">
                <input
                  type="checkbox"
                  name="friend"
                  value={friend.id}
                  defaultChecked={friend.id === chosen}
                  className="size-5 shrink-0 accent-ink"
                />
                <Avatar person={friend} />
                <span className="truncate">{displayName(friend)}</span>
              </label>
            </li>
          ))}
        </ul>
      </fieldset>
      {state.error ? (
        <p role="alert" className="text-alert">
          {state.error}
        </p>
      ) : null}
      <button type="submit" disabled={pending} className="btn btn-main min-h-12">
        Start the page
      </button>
    </form>
  );
}
