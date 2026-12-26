import Link from "next/link";
import { Icon } from "@/app/components/Icon";
import { TimeZoneSync } from "@/app/components/TimeZoneSync";
import { requireMember } from "@/lib/member";
import { getMyPasses, yourMove } from "@/lib/passes";
import type { Streak } from "@/types/database";

export async function Today() {
  const { supabase, userId, settings } = await requireMember();
  const [{ data }, passes] = await Promise.all([
    supabase.rpc("get_streak", { person: userId }),
    getMyPasses(supabase),
  ]);
  const streak = (data as Streak[] | null)?.[0];
  const waiting = passes.flatMap((pass) => {
    const move = yourMove(pass, userId);
    return move ? [{ ...pass, move }] : [];
  });

  return (
    <div className="mb-6 flex flex-col gap-2 px-4 md:px-0">
      <TimeZoneSync stored={settings!.time_zone} />
      {streak ? <StreakBar streak={streak} /> : null}
      {waiting.map((pass) => (
        <Link
          key={pass.catalog_id}
          href={`/pass/${pass.catalog_id}`}
          className="flex min-h-12 items-center gap-3 rounded-lg bg-ink px-4 py-2.5 font-semibold text-white hover:bg-ink/85"
        >
          <Icon name="camera" className="size-6 text-tab" />
          <span className="min-w-0 flex-1 break-words">
            {pass.move === "photo"
              ? `Your turn with the camera: ${pass.title}`
              : `${pass.title} needs someone new to pass to`}
          </span>
          <Icon name="right" className="size-5" />
        </Link>
      ))}
    </div>
  );
}

function StreakBar({ streak: { days, today, target } }: { streak: Streak }) {
  const left = target - today;
  const posts = `${left} ${today ? "more " : ""}${left === 1 ? "post" : "posts"}`;
  return (
    <div className="flex items-center gap-3 border-b border-line pb-3">
      <Icon name="flame" filled={days > 0} className={`size-6 ${days > 0 ? "text-tab-deep" : "text-muted"}`} />
      <p className="min-w-0 flex-1 leading-snug">
        <span className="font-bold">{days ? `${days}-day streak` : "No streak yet"}</span>{" "}
        <span className="text-muted">
          {left <= 0 ? "Done for today" : days ? `${posts} to keep it today` : `${posts} today to start one`}
        </span>
      </p>
      <span className="flex gap-1" aria-hidden="true">
        {Array.from({ length: target }, (_, i) => (
          <span key={i} className={`h-5 w-3 rounded-t-[3px] ${i < today ? "bg-tab" : "bg-line"}`} />
        ))}
      </span>
    </div>
  );
}
