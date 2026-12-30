import Link from "next/link";
import { ExploreToo, FindMe, getAdultChoices } from "@/app/components/young/AdultChoices";
import { Shell } from "@/app/components/young/Shell";
import { getMember } from "@/lib/member";

/** One short card at a time, for people under 18 and on the day someone turns 18. The database says which. */
export async function YoungCard() {
  const member = await getMember();
  if (!member?.settings) return null;
  const { data } = await member.supabase.rpc("young_card");
  if (data === "safety") return <StayingSafe />;
  if (data === "ask_first") return <AskFirst />;
  if (data === "eighteen") return <NowEighteen />;
  return null;
}

const list = "flex list-[square] flex-col gap-1.5 pl-5 marker:text-tab-deep";

function StayingSafe() {
  return (
    <Shell card="safety" title="Staying safe" done="Got it">
      <ul className={list}>
        <li>Only add people you know outside the app.</li>
        <li>Nobody should ask you for secret pictures. You can always say no, or just not answer.</li>
        <li>If something goes wrong, it&apos;s never your fault. Tell an adult you trust.</li>
        <li>To report someone, open the three dots on their profile, card or slip and choose Report. They won&apos;t know it was you.</li>
      </ul>
      <p className="mt-3">
        Is there a nude picture of you out there, or are you worried there might be?{" "}
        <a href="https://takeitdown.ncmec.org" target="_blank" rel="noreferrer noopener" className="link">
          Take It Down
        </a>{" "}
        helps get it off the internet. It&apos;s free, you don&apos;t have to say who you are, and the picture never leaves
        your phone.
      </p>
    </Shell>
  );
}

function AskFirst() {
  return (
    <Shell card="ask_first" title="People ask you first now" done="OK">
      <p>
        We switched on &ldquo;Ask me before someone adds me&rdquo; for everyone under 18. When someone wants to add you,
        you get to say yes or no first. Your regulars stay as they are.
      </p>
      <p className="mt-2">
        You can change it in{" "}
        <Link href="/settings#privacy" className="link">
          Settings
        </Link>
        .
      </p>
    </Shell>
  );
}

async function NowEighteen() {
  const choices = await getAdultChoices();
  if (!choices) return null;
  return (
    <Shell card="eighteen" title="Now that you're 18" done="Done">
      <p>Some rules here are different for adults. Nothing new has been switched on, and you don&apos;t have to do anything.</p>
      <ul className={`mt-3 ${list}`}>
        <li>Your regulars are still your regulars.</li>
        <li>Cards, notes and slips from before you were 18 stay hidden from adults you don&apos;t know.</li>
        <li>You can&apos;t look for or add people under 18 any more. They can still add you.</li>
        <li>In group booths, you and people under 18 who aren&apos;t your regulars don&apos;t see each other&apos;s slips.</li>
      </ul>
      <h3 className="mb-2 mt-4 font-medium">Two things are yours to choose. Both are off.</h3>
      <div className="flex flex-col gap-4">
        <FindMe on={choices.open_to_adults} />
        <ExploreToo on={choices.discoverable} />
      </div>
      <p className="mt-4 text-muted">
        Both are also in{" "}
        <Link href="/settings#privacy" className="link">
          Settings
        </Link>
        , whenever you like.
      </p>
    </Shell>
  );
}
