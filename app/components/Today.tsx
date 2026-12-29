import Link from "next/link";
import { Icon } from "@/app/components/Icon";
import { TimeZoneSync } from "@/app/components/TimeZoneSync";
import { startMember } from "@/lib/member";
import { getMyPasses, yourMove } from "@/lib/passes";

/** Passes that are waiting for you. Your streak lives in the top bar. */
export async function Today() {
  const { supabase, userId, ready } = await startMember();
  const [passes, { settings }] = await Promise.all([getMyPasses(supabase), ready]);
  const waiting = passes.flatMap((pass) => {
    const move = yourMove(pass, userId);
    return move ? [{ ...pass, move }] : [];
  });

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-0.5">
      <TimeZoneSync stored={settings!.time_zone} />
      {waiting.map((pass) => (
        <Link
          key={pass.catalog_id}
          href={`/pass/${pass.catalog_id}`}
          className="flex min-h-12 items-center gap-3 bg-seal px-3 py-2 font-medium text-white hover:opacity-90"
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
