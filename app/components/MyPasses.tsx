import Link from "next/link";
import { Icon } from "@/app/components/Icon";
import { requireMember } from "@/lib/member";
import { getMyPasses, yourMove } from "@/lib/passes";

export async function MyPasses() {
  const { supabase, userId } = await requireMember();
  const passes = await getMyPasses(supabase);
  return (
    <section className="mt-6 px-3">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 className="subtitle">Pass the Camera</h2>
        <Link href="/pass/new" className="link relative before:absolute before:-inset-3 before:content-['']">
          Start one
        </Link>
      </div>
      {passes.length ? (
        <ul className="divide-y divide-line border-y border-line">
          {passes.map((pass) => (
            <li key={pass.catalog_id}>
              <Link href={`/pass/${pass.catalog_id}`} className="flex min-h-12 items-center gap-3 py-2 hover:bg-wash">
                <Icon name="camera" />
                <span className="min-w-0 flex-1 truncate font-medium">{pass.title}</span>
                <span className="text-muted">
                  {pass.finished
                    ? "Finished"
                    : yourMove(pass, userId) === "photo"
                      ? "Your turn"
                      : yourMove(pass, userId) === "repass"
                        ? "Needs you"
                        : "On the move"}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted">
          Take a photo and pass the camera to one of your regulars. They have 24 hours to add theirs and pass it on.
        </p>
      )}
    </section>
  );
}
