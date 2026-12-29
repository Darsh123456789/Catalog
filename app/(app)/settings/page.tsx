import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { Suspense } from "react";
import { DeleteAccount, PasswordForm, SignOutOthers } from "@/app/components/AccountForms";
import { signOut } from "@/app/actions/auth";
import { Loading, Narrow, PageTitle } from "@/app/components/Page";
import { LookPicker } from "@/app/components/LookPicker";
import { PersonRow } from "@/app/components/PersonRow";
import { HapticsSwitch, PushSwitch, SignOutButton } from "@/app/components/PushSwitch";
import { AvatarPicker, CoverPicker, ProfileForm, ProfileLookForm, StreakPicker, Switch } from "@/app/components/SettingsForms";
import { DRAWER_COOKIE } from "@/lib/look";
import { isAdult, requireMember } from "@/lib/member";
import { PROFILE_COLUMNS } from "@/lib/posts";
import type { FullProfile, Profile } from "@/types/database";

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
  const [{ data: profile, error }, { data: blocks }, { data: moderator }] = await Promise.all([
    supabase.from("profiles").select(`${PROFILE_COLUMNS}, cover_url, link, now_line, color, photo_shape, grid, hidden`).eq("id", userId).single(),
    supabase.from("blocks").select("blocked_id"),
    supabase.rpc("is_moderator"),
  ]);
  if (error) throw new Error(error.message);
  const { data: blocked } = await supabase
    .from("profiles")
    .select(PROFILE_COLUMNS)
    .in("id", (blocks ?? []).map((block) => block.blocked_id));
  const me = profile as unknown as FullProfile;

  return (
    <div className="flex flex-col gap-9 px-3 pt-2 md:px-0">
      <section>
        <h2 className="subtitle mb-4">Profile</h2>
        <CoverPicker person={me} />
        <AvatarPicker person={me} />
        <ProfileForm person={me} />
      </section>
      <section>
        <h2 className="subtitle mb-1">How your profile looks</h2>
        <p className="mb-4 text-muted">Everyone who opens it sees this.</p>
        <ProfileLookForm person={me} />
      </section>
      <section>
        <h2 className="subtitle mb-3">How Catalogs looks to you</h2>
        <LookPicker drawer={(await cookies()).get(DRAWER_COOKIE)?.value === "grid" ? "grid" : "cards"} />
      </section>
      <section>
        <h2 className="subtitle mb-3">Who can see you</h2>
        <div className="mb-5">
          <Switch name="ask_first" on={settings!.ask_first} label="Ask me before someone adds me">
            Off, anyone who adds you starts sharing their cards with you right away. On, they send a
            request first. Either way, nobody sees your cards until you add them.
          </Switch>
        </div>
        {isAdult(settings!.birth_date) ? (
          <Switch name="discoverable" on={settings!.discoverable} label="Show me in Explore New Friends">
            Adults you don&apos;t know can see the first photo of every five in your latest photo
            card, plus its caption. Private, shared and sealed catalogs are never included. Turn this
            off to keep everything between friends.
          </Switch>
        ) : (
          <p>
            Only people you add see your cards. Because you&apos;re under 18, adults can&apos;t find your
            profile or add you. You can still add adults you know, like a parent. They see your cards once they add you back.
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
          <Switch name="notify_likes" on={settings!.notify_likes} label="Reactions to your cards and notes" />
          <Switch name="notify_comments" on={settings!.notify_comments} label="Notes and replies" />
        </div>
        <p className="mt-3 text-muted">
          People adding you, invitations and catalog openings always show up.
        </p>
      </section>
      <section id="phone" className="scroll-mt-4">
        <h2 className="subtitle mb-3">On your phone</h2>
        <div className="flex flex-col gap-4">
          <PushSwitch />
          <Switch name="push_booth" on={settings!.push_booth} label="Slips in the Booth" />
          <Switch name="push_calls" on={settings!.push_calls} label="Calls" />
          <Switch name="push_news" on={settings!.push_news} label="Everything else">
            Whatever shows up on your Notifications page.
          </Switch>
          <HapticsSwitch />
        </div>
      </section>
      {moderator ? (
        <section>
          <h2 className="subtitle mb-1">Reports</h2>
          <p className="mb-3">See what people have reported, and decide what happens.</p>
          <Link href="/reports" className="btn btn-quiet">
            Open reports
          </Link>
        </section>
      ) : null}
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
      <section>
        <h2 className="subtitle mb-3">Account</h2>
        <div className="flex flex-col items-start gap-3 [&>form]:w-full">
          <PasswordForm />
          <SignOutOthers />
          <SignOutButton action={signOut} />
          <DeleteAccount />
        </div>
      </section>
      <nav aria-label="About Catalogs" className="flex gap-5 pb-4 text-muted">
        <Link href="/rules" className="py-2 hover:text-ink hover:underline">Rules</Link>
        <Link href="/privacy" className="py-2 hover:text-ink hover:underline">Privacy</Link>
        <Link href="/support" className="py-2 hover:text-ink hover:underline">Support</Link>
      </nav>
    </div>
  );
}
