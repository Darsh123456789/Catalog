import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { DeleteAccount, DownloadThings, EmailForm, HiddenCards, PasswordForm, SignOut, SignOutOthers } from "@/app/components/AccountForms";
import { signOut } from "@/app/actions/auth";
import { addressOf } from "@/app/auth/email/address";
import { Fold } from "@/app/components/Fold";
import { FriendButton } from "@/app/components/FriendButton";
import { Icon, type IconName } from "@/app/components/Icon";
import { Loading, Narrow, PageTitle } from "@/app/components/Page";
import { LookPicker } from "@/app/components/LookPicker";
import { PersonRow } from "@/app/components/PersonRow";
import { HapticsSwitch, PushSwitch } from "@/app/components/PushSwitch";
import { AvatarPicker, CoverPicker, ProfileForm, ProfileLookForm, StreakPicker, Switch } from "@/app/components/SettingsForms";
import { AdultChoices } from "@/app/components/young/AdultChoices";
import { DRAWER_COOKIE } from "@/lib/look";
import { isAdult, requireMember, type Supabase } from "@/lib/member";
import { displayName } from "@/lib/people";
import { getSortCards, PROFILE_COLUMNS } from "@/lib/posts";
import type { FullProfile, Profile } from "@/types/database";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <Narrow>
      <PageTitle>Settings</PageTitle>
      <Suspense fallback={<Loading as="form" />}>
        <SettingsView />
      </Suspense>
    </Narrow>
  );
}

async function SettingsView() {
  const { supabase, userId, settings } = await requireMember();
  const [{ data: profile, error }, { data: blocks }, { data: moderator }, { data: waiting }, { data: account }, hidden] = await Promise.all([
    supabase.from("profiles").select(`${PROFILE_COLUMNS}, cover_url, link, now_line, color, photo_shape, grid, hidden`).eq("id", userId).single(),
    supabase.from("blocks").select("blocked_id"),
    supabase.rpc("is_moderator"),
    supabase.rpc("reports_waiting"),
    supabase.auth.getUser(),
    getHidden(supabase, userId),
  ]);
  if (error) throw new Error(error.message);
  const { data: blocked } = await supabase
    .from("profiles")
    .select(PROFILE_COLUMNS)
    .in("id", (blocks ?? []).map((block) => block.blocked_id));
  const me = profile as unknown as FullProfile;

  const gone = (blocks ?? []).filter((block) => !blocked?.some((person) => person.id === block.blocked_id));
  const address = addressOf(account.user);
  const adult = isAdult(settings!.birth_date, settings!.time_zone);
  return (
    <div className="flex flex-col gap-8 pb-4">
      <Group title="Your profile">
        <Fold id="profile" icon="you" title="Name, photo and bio" about="What people see at the top of your profile.">
          <CoverPicker person={me} />
          <AvatarPicker person={me} />
          <ProfileForm person={me} />
        </Fold>
        <Fold id="look" icon="page" title="How your profile looks" about="Its color, the shape of your photo, and which numbers show.">
          <ProfileLookForm person={me} />
        </Fold>
      </Group>

      <Group title="The app">
        <Fold id="colors" icon="light" title="Color, Dark mode and text size" about="Only changes how Catalogs looks to you.">
          <LookPicker drawer={(await cookies()).get(DRAWER_COOKIE)?.value === "grid" ? "grid" : "cards"} />
        </Fold>
        <Fold id="phone" icon="bell" title="Notifications" about="What you hear about, and whether your phone tells you.">
          <div className="flex flex-col gap-7">
            <div>
              <h3 className="mb-2 font-medium">On this device</h3>
              <PushSwitch />
            </div>
            <div className="flex flex-col gap-4">
              <h3 className="font-medium">Tell me on my phone about</h3>
              <Switch name="push_booth" on={settings!.push_booth} label="Slips in the Booth" />
              <Switch name="push_calls" on={settings!.push_calls} label="Calls" />
              <Switch name="push_news" on={settings!.push_news} label="Everything on my Notifications page" />
            </div>
            <div className="flex flex-col gap-4">
              <h3 className="font-medium">Put on my Notifications page</h3>
              <Switch name="notify_posts" on={settings!.notify_posts} label="New cards from regulars" />
              <Switch name="notify_likes" on={settings!.notify_likes} label="Reactions to your cards and notes" />
              <Switch name="notify_comments" on={settings!.notify_comments} label="Notes and replies" />
              <p className="text-muted">People adding you, invitations and catalog openings always show up.</p>
            </div>
            <HapticsSwitch />
          </div>
        </Fold>
        <Fold id="streak" icon="flame" title="Daily streak" about={`Your goal is ${settings!.streak_target} ${settings!.streak_target === 1 ? "card" : "cards"} a day.`}>
          <StreakPicker target={settings!.streak_target} />
        </Fold>
      </Group>

      <Group title="Privacy">
        <Fold id="privacy" icon="lock" title="Who can see you" about={adult ? "Requests, and showing up in Explore." : "Requests, and how you're kept out of sight."}>
          <div className="flex flex-col gap-5">
            <Switch name="ask_first" on={settings!.ask_first} label="Ask me before someone adds me">
              On: they send a request first. Off: they start sharing their cards with you right away.
              Either way, nobody sees your cards until you add them.
            </Switch>
            {adult ? <AdultChoices /> : null}
            {adult ? (
              <Switch name="discoverable" on={settings!.discoverable} label="Show me in Explore New Friends">
                Adults you don&apos;t know can see some of your photos and their captions. Private, shared and
                sealed catalogs are never included.
              </Switch>
            ) : (
              <p>
                Only people you add see your cards. Because you&apos;re under 18, adults can&apos;t find your
                profile or add you. You can still add adults you know, like a parent. They see your cards once they add you back.
              </p>
            )}
          </div>
        </Fold>
        <Fold id="hidden" icon="handback" title="Hidden cards" about="Cards you've put out of sight. Nobody is told.">
          <HiddenCards cards={hidden} />
        </Fold>
        {blocks?.length ? (
          <Fold id="blocked" icon="close" title="Blocked people" about={`${blocks.length} ${blocks.length === 1 ? "person" : "people"}. They don't know.`}>
            <ul className="flex flex-col gap-1">
              {(blocked as Profile[]).map((person) => (
                <li key={person.id}>
                  <PersonRow person={person} friendship="blocked" />
                </li>
              ))}
              {/* Someone you couldn't find before you blocked them, so their name isn't shown. */}
              {gone.map(({ blocked_id }) => (
                <li key={blocked_id} className="flex min-h-[60px] items-center justify-between gap-3">
                  <span className="text-muted">Someone</span>
                  <FriendButton personId={blocked_id} name="Someone" friendship="blocked" />
                </li>
              ))}
            </ul>
          </Fold>
        ) : null}
      </Group>

      <Group title="Account">
        {moderator ? <Go href="/reports" icon="flag" title="Reports" count={Number(waiting) || 0} about="See what people have reported, and decide what happens." /> : null}
        <Go href="/import" icon="photo" title="Bring in Instagram photos" about="Turn your old Instagram posts into a catalog." />
        <Fold id="account" icon="settings" title="Password and signing in" about={address.next ? `Waiting for you to confirm ${address.next}.` : "Change your email or password, or sign out other devices."}>
          <div className="flex flex-col items-start gap-3 [&>form]:w-full">
            <EmailForm start={address} />
            <PasswordForm />
            <SignOutOthers />
          </div>
        </Fold>
        <Fold id="download" icon="page" title="Download your things" about="A copy of everything you've made here, in one file.">
          <DownloadThings username={me.username} />
        </Fold>
        <Fold id="delete" icon="trash" title="Delete my account" about="Takes everything you've made with it, for good.">
          <DeleteAccount />
        </Fold>
      </Group>

      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-3 md:px-2">
        <SignOut action={signOut} />
        <nav aria-label="About Catalogs" className="flex gap-3 text-muted">
          <Link href="/rules" className="flex min-h-11 min-w-11 items-center hover:text-ink hover:underline">Rules</Link>
          <Link href="/privacy" className="flex min-h-11 min-w-11 items-center hover:text-ink hover:underline">Privacy</Link>
          <Link href="/support" className="flex min-h-11 min-w-11 items-center hover:text-ink hover:underline">Support</Link>
        </nav>
      </div>
    </div>
  );
}

/** Cards you've hidden and could still open. Any that aren't yours to see any more are left out, without a word. */
async function getHidden(supabase: Supabase, userId: string) {
  const { data: rows } = await supabase.from("hidden_posts").select("post_id").eq("user_id", userId).order("created_at", { ascending: false }).limit(100);
  const ids = (rows ?? []).map((row) => row.post_id as string);
  if (!ids.length) return [];
  const { data: posts } = await supabase.from("posts").select("id, user_id, caption").in("id", ids);
  const found = (posts ?? []).sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
  const [cards, { data: people }] = await Promise.all([
    getSortCards(supabase, userId, found),
    supabase.from("profiles").select("id, username, full_name").in("id", found.map((post) => post.user_id)),
  ]);
  return cards.flatMap(({ id, caption, photo }, i) => {
    const author = people?.find((person) => person.id === found[i].user_id);
    return author ? [{ id, caption, photo, by: displayName(author) }] : [];
  });
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="subtitle px-3 pb-1.5 md:px-2">{title}</h2>
      <div className="border-t-2 border-tab">{children}</div>
    </section>
  );
}

/** A line that leads to a page of its own. */
function Go({ href, icon, title, about, count = 0 }: { href: string; icon: IconName; title: string; about: string; count?: number }) {
  return (
    <Link href={href} className="flex min-h-[68px] items-center gap-3.5 border-b border-line px-3 py-2.5 hover:bg-wash md:px-2">
      <Icon name={icon} className="size-[22px]" />
      <span className="min-w-0 flex-1 leading-snug">
        <span className="block font-medium">{title}</span>
        <span className="block text-[14px] text-muted">{about}</span>
      </span>
      {count ? (
        <span className="min-w-7 bg-tab px-1.5 text-center font-medium tabular-nums leading-7 text-on-tab">
          {count}
          <span className="sr-only"> waiting</span>
        </span>
      ) : null}
      <Icon name="right" className="size-[18px] text-muted" />
    </Link>
  );
}
