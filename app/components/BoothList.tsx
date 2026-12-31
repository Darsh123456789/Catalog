"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Avatar } from "@/app/components/Avatar";
import { Icon } from "@/app/components/Icon";
import { PostTimestamp } from "@/app/components/PostTimestamp";
import { boothName, gist, type Booth } from "@/lib/booth";
import { listen } from "@/lib/live";
import { displayName } from "@/lib/people";

/** One face, or two overlapping for a group. */
export function BoothFace({ booth }: { booth: Pick<Booth, "people" | "is_group"> }) {
  const [first, second] = booth.people;
  if (!first) {
    return (
      <span aria-hidden="true" className="grid size-[42px] shrink-0 place-items-center rounded-full bg-track">
        <Icon name="booth" className="size-[22px] text-muted" />
      </span>
    );
  }
  if (!booth.is_group || !second) return <Avatar person={first} size="md" />;
  return (
    <span className="relative block size-[42px] shrink-0">
      <span className="absolute right-0 top-0">
        <Avatar person={first} />
      </span>
      <span className="absolute bottom-0 left-0 rounded-full border-2 border-paper">
        <Avatar person={second} />
      </span>
    </span>
  );
}

export function BoothList({ booths, me, current }: { booths: Booth[]; me: string; current?: string }) {
  const router = useRouter();
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const again = () => {
      clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), 250);
    };
    const stops = [listen("slip", again), listen("read", (read) => read.user_id === me && again()), listen("sync", again)];
    return () => {
      clearTimeout(timer);
      stops.forEach((stop) => stop());
    };
  }, [router, me]);

  return (
    <ul>
      {booths.map((booth) => {
        const { last } = booth;
        const by = last?.user_id === me ? "You" : booth.people.find((person) => person.id === last?.user_id);
        const who = by === "You" ? "You: " : by && booth.is_group ? `${displayName(by).split(" ")[0]}: ` : "";
        const fresh = booth.unread > 0 && !booth.muted;
        return (
          <li key={booth.id}>
            <Link
              href={`/booth/${booth.id}`}
              transitionTypes={["deeper"]}
              aria-current={booth.id === current ? "page" : undefined}
              className={`flex min-h-[66px] items-center gap-3 px-3 hover:bg-wash ${booth.id === current ? "bg-wash" : ""}`}
            >
              <BoothFace booth={booth} />
              <span className="min-w-0 flex-1 leading-snug">
                <span className="flex items-baseline justify-between gap-3">
                  <span className="truncate font-medium">{boothName(booth)}</span>
                  <span className="shrink-0 text-[12.5px] text-muted">
                    <PostTimestamp iso={booth.last_at} />
                  </span>
                </span>
                <span className={`flex items-center gap-2 ${fresh ? "font-medium" : "text-muted"}`}>
                  <span className="min-w-0 flex-1 truncate">
                    {last
                      ? who + gist({ ...last, takenBack: last.taken_back })
                      : "Nobody has said anything yet"}
                  </span>
                  {booth.muted ? <Icon name="quiet" className="size-4" /> : null}
                  {fresh ? (
                    <span className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-tab px-1.5 text-[12px] tabular-nums text-on-tab">
                      {booth.unread > 99 ? "99+" : booth.unread}
                      <span className="sr-only"> new</span>
                    </span>
                  ) : null}
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
