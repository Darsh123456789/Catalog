import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { signOut } from "@/app/actions/auth";
import { Loading, Narrow, PageTitle } from "@/app/components/Page";
import { LookPicker } from "@/app/components/LookPicker";
import { PersonRow } from "@/app/components/PersonRow";
import { AvatarPicker, ProfileForm, StreakPicker, Switch } from "@/app/components/SettingsForms";
import { isAdult, requireMember } from "@/lib/member";
import { PROFILE_COLUMNS } from "@/lib/posts";
import type { Profile } from "@/types/database";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <Narrow>
      <PageTitle>Settings</PageTitle>
      <Suspense fallback={<Loading />}>
        <SettingsView />
      </Suspense>
    </Narrow>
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
    <div className="flex flex-col gap-9 px-3 pt-2 md:px-0">
      <section>
        <h2 className="subtitle mb-4">Profile</h2>
        <AvatarPicker person={me} />
        <ProfileForm person={me} />
      </section>
      <section>
        <h2 className="subtitle mb-3">Look</h2>
        <LookPicker />
      </section>
      <section>
        <h2 className="subtitle mb-3">Who can see you</h2>
        {isAdult(settings!.birth_date) ? (
          <Switch name="discoverable" on={settings!.discoverable} label="Show me in Explore New Friends">
            Adults you don&apos;t know can see the first photo of every five in your latest photo
            card, plus its caption. Private, shared and sealed catalogs are never included. Turn this
            off to keep everything between friends.
          </Switch>
        ) : (
          <p>
            Only friends see your cards. Because you&apos;re under 18, adults can&apos;t find your
            profile or send you requests. You can still add adults you know, like a parent.
          </p>
        )}
      </section>
      <section id="streak" className="scroll-mt-4">
        <h2 className="subtitle mb-1">Daily streak</h2>
        <StreakPicker target={settings!.streak_target} />
      </section>
      <section>
        <h2 className="subtitle mb-3">Notifications</h2>
        <div className="flex flex-col gap-4">
          <Switch name="notify_posts" on={settings!.notify_posts} label="New cards from friends" />
          <Switch name="notify_likes" on={settings!.notify_likes} label="Nods at your cards" />
          <Switch name="notify_comments" on={settings!.notify_comments} label="Notes on your cards" />
        </div>
        <p className="mt-3 text-muted">
          Friend requests, invitations and catalog openings always show up.
        </p>
      </section>
      <section>
        <h2 className="subtitle mb-1">Bring in Instagram photos</h2>
        <p className="mb-3">Turn your old Instagram posts into a catalog.</p>
        <Link href="/import" className="btn btn-quiet">
          Import from Instagram
        </Link>
      </section>
      {blocked?.length ? (
        <section>
          <h2 className="subtitle mb-3">Blocked people</h2>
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
