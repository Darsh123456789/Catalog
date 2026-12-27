import Link from "next/link";
import { getMember } from "@/lib/member";
import type { Streak } from "@/types/database";

/** Today's posts as small tabs, one for each your streak needs. */
export async function StreakTabs({ words = false }: { words?: boolean }) {
  const member = await getMember();
  if (!member?.settings) return null;
  const { data } = await member.supabase.rpc("get_streak", { person: member.userId });
  const streak = (data as Streak[] | null)?.[0];
  if (!streak) return null;
  const { days, today, target } = streak;
  return (
    <Link
      href="/settings#streak"
      aria-label={`${today} of ${target} cards today. ${days ? `${days}-day streak` : "No streak yet"}.`}
      className="flex h-11 items-center gap-[3px] px-2.5 text-[13.5px] text-muted lg:px-0"
    >
      {Array.from({ length: target }, (_, i) => (
        <svg key={i} width="14" height="12" viewBox="0 0 14 12" aria-hidden="true" className="text-ink">
          <path
            d="M1 11.300 3 2Q3.300 .7 4.600 .7H9.400Q10.700 .7 11 2L13 11.300Z"
            fill={i < today ? "var(--tab)" : "none"}
            stroke="currentColor"
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
        </svg>
      ))}
      {words ? (
        <span className="ml-1.5 leading-tight">
          {Math.min(today, target)} of {target} today
          {days ? <span className="block">{days}-day streak</span> : null}
        </span>
      ) : null}
    </Link>
  );
}
