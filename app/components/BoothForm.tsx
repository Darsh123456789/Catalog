"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { startBooth } from "@/app/actions/booth";
import { FriendChecks } from "@/app/components/FriendChecks";
import { keepValues } from "@/lib/forms";
import type { Profile } from "@/types/database";

export function BoothForm({ friends, card }: { friends: Profile[]; card?: string }) {
  const [state, action, pending] = useActionState(startBooth, {});
  const [picked, setPicked] = useState<string[]>([]);
  if (!friends.length) {
    return (
      <div className="px-3 md:px-0">
        <p className="mb-4">You need a friend on Catalogs first. Booths are only for friends.</p>
        <Link href="/friends" className="btn btn-main">
          Find friends
        </Link>
      </div>
    );
  }
  return (
    <form action={action} onSubmit={keepValues(action)} className="flex flex-col gap-4 px-3 md:px-0">
      {card ? <input type="hidden" name="card" value={card} /> : null}
      <FriendChecks friends={friends} picked={picked} onChange={setPicked} />
      {picked.length > 1 ? (
        <label className="flex flex-col gap-1.5">
          <span className="font-medium">Name it (optional)</span>
          <input name="title" maxLength={60} placeholder="Sunday table" className="field" />
          <span className="text-muted">Anyone who doesn&apos;t know everyone here is asked before they sit down.</span>
        </label>
      ) : null}
      {state.error ? (
        <p role="alert" className="text-alert">
          {state.error}
        </p>
      ) : null}
      <button type="submit" disabled={pending || !picked.length} className="btn btn-main min-h-12">
        Sit down
      </button>
    </form>
  );
}
