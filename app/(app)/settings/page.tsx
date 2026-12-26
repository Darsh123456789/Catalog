import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { signOut } from "@/app/actions/auth";
import { Loading, PageTitle } from "@/app/components/Page";
import { PersonRow } from "@/app/components/PersonRow";
import { AvatarPicker, ExploreSwitch, ProfileForm } from "@/app/components/SettingsForms";
import { isAdult, requireMember } from "@/lib/member";
import { PROFILE_COLUMNS } from "@/lib/posts";
import type { Profile } from "@/types/database";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <>
      <PageTitle>Settings</PageTitle>
      <Suspense fallback={<Loading />}>
        <SettingsView />
      </Suspense>
    </>
  );
}

async function SettingsView() {
  const { supabase, userId, settings } = await requireMember();
  const [{ data: profile, error }, { data: blocks }] = await Promise.all([
    supabase.from("profiles").select(PROFILE_COLUMNS).eq("id", userId).single(),
    supabase.from("blocks").select("blocked_id"),
  ]);
  if (error) throw new Error(error.message);
  const { data: blocked } = await supabase
    .from("profiles")
    .select(PROFILE_COLUMNS)
    .in("id", (blocks ?? []).map((block) => block.blocked_id));
  const me = profile as Profile;

  return (
    <div className="flex flex-col gap-10 px-4 md:px-0">
      <section>
        <h2 className="mb-4 text-xl font-bold">Profile</h2>
        <AvatarPicker person={me} />
        <ProfileForm person={me} />
      </section>
      <section>
        <h2 className="mb-3 text-xl font-bold">Who can see you</h2>
        {isAdult(settings!.birth_date) ? (
          <ExploreSwitch on={settings!.discoverable} />
        ) : (
          <p>
            Only friends see your posts. Because you&apos;re under 18, adults can&apos;t find your
            profile or send you requests. You can still add adults you know, like a parent.
          </p>
        )}
      </section>
      <section>
        <h2 className="mb-1 text-xl font-bold">Bring in Instagram photos</h2>
        <p className="mb-3">Turn your old Instagram posts into a catalog.</p>
        <Link href="/import" className="btn btn-quiet">
          Import from Instagram
        </Link>
      </section>
      {blocked?.length ? (
        <section>
          <h2 className="mb-3 text-xl font-bold">Blocked people</h2>
          <ul className="flex flex-col gap-3">
            {(blocked as Profile[]).map((person) => (
              <li key={person.id}>
                <PersonRow person={person} friendship="blocked" />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <form action={signOut}>
        <button type="submit" className="btn btn-quiet">
          Sign out
        </button>
      </form>
    </div>
  );
}
