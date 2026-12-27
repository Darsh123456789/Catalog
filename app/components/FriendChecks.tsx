"use client";

import { Avatar } from "@/app/components/Avatar";
import { displayName } from "@/lib/people";
import type { Profile } from "@/types/database";

export function FriendChecks({
  friends,
  picked,
  onChange,
}: {
  friends: Pick<Profile, "id" | "username" | "full_name" | "avatar_url">[];
  picked: string[];
  onChange: (picked: string[]) => void;
}) {
  return (
    <ul className="max-h-[50dvh] overflow-y-auto">
      {friends.map((friend) => (
        <li key={friend.id}>
          <label className="flex min-h-14 cursor-pointer items-center gap-3 hover:bg-wash">
            <Avatar person={friend} size="md" />
            <span className="min-w-0 flex-1 truncate">{displayName(friend)}</span>
            <input
              type="checkbox"
              name="friend"
              value={friend.id}
              checked={picked.includes(friend.id)}
              onChange={(event) =>
                onChange(
                  event.target.checked
                    ? [...picked, friend.id]
                    : picked.filter((id) => id !== friend.id),
                )
              }
              className="mr-1 size-5 shrink-0 accent-ink"
            />
          </label>
        </li>
      ))}
    </ul>
  );
}
