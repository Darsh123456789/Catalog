import { AdultSwitch } from "@/app/components/young/AdultSwitch";
import { requireMember } from "@/lib/member";

/** What someone who grew up here can open after turning 18. Nothing, for anyone else. */
export async function getAdultChoices() {
  const { supabase, userId } = await requireMember();
  const { data } = await supabase
    .from("account_settings")
    .select("grew_up, open_to_adults, discoverable")
    .eq("user_id", userId)
    .maybeSingle();
  return data as { grew_up: boolean; open_to_adults: boolean; discoverable: boolean } | null;
}

export const FindMe = ({ on }: { on: boolean }) => (
  <AdultSwitch choice="open_to_adults" on={on} label="Let other adults find me">
    On: they can search for you, see your name, photo and bio, and add you. Off: only people about your age who also
    joined before they were 18 can.
  </AdultSwitch>
);

export const ExploreToo = ({ on }: { on: boolean }) => (
  <AdultSwitch choice="discoverable" on={on} label="Explore New Friends">
    On: you see photos from adults you don&apos;t know, and they can see some of yours and add you. Only cards you make
    from now on, never one from before you were 18.
  </AdultSwitch>
);

/** For Settings, under "Who can see you". */
export async function AdultChoices() {
  const choices = await getAdultChoices();
  if (!choices?.grew_up) return null;
  return <FindMe on={choices.open_to_adults} />;
}
