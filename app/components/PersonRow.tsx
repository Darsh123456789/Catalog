import Link from "next/link";
import type { ReactNode } from "react";
import { Avatar } from "@/app/components/Avatar";
import { FriendButton } from "@/app/components/FriendButton";
import { displayName } from "@/lib/people";
import type { Friendship, Profile } from "@/types/database";

export function PersonRow({
  person,
  friendship,
  note,
}: {
  person: Pick<Profile, "id" | "username" | "full_name" | "avatar_url">;
  friendship: Friendship;
  note?: ReactNode;
}) {
  const name = displayName(person);
  return (
    <div className="flex items-center gap-3">
      <Link
        href={`/u/${person.username}`}
        className="flex min-w-0 flex-1 items-center gap-3 min-h-[60px] hover:underline"
      >
        <Avatar person={person} size="md" />
        <span className="min-w-0 leading-snug">
          <span className="block truncate font-medium">{name}</span>
          <span className="block truncate text-muted">{note ?? `@${person.username}`}</span>
        </span>
      </Link>
      <FriendButton personId={person.id} name={name} friendship={friendship} />
    </div>
  );
}
