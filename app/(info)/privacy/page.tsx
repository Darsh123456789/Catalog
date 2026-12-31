import type { Metadata } from "next";
import { Contact } from "@/app/components/Contact";
import { CONTACT } from "@/lib/contact";

export const metadata: Metadata = { title: "Privacy" };

export default function PrivacyPage() {
  return (
    <>
      <h1 className="title">Privacy</h1>
      <p>
        Catalogs has no ads and no ad trackers, and doesn&apos;t sell your information. Last changed
        December 31, 2026.
      </p>

      <h2 className="subtitle">What it keeps</h2>
      <ul>
        <li>Your email or phone number and a scrambled copy of your password, so you can log in.</li>
        <li>Your birth date, to check that you&apos;re 13 or older and to keep adults and children apart. Nobody else sees it.</li>
        <li>Your name, username, photo and whatever else you put on your profile.</li>
        <li>What you make: cards, photos, videos, notes, slips, voice messages, stickies and catalogs.</li>
        <li>Who your regulars are, who you&apos;ve blocked, and what you&apos;ve reported.</li>
        <li>That a call happened and how long it took. Calls themselves aren&apos;t recorded.</li>
        <li>If you turn on notifications, an address for reaching your phone.</li>
        <li>If you add a Catalogs widget to your Home Screen, a few of your regulars&apos; newest cards, kept on your phone until you sign out.</li>
      </ul>
      <p>
        Your camera, microphone and photos are used only when you open something that needs them.
        Location data is taken out of photos before they leave your phone.
      </p>

      <h2 className="subtitle">Who sees it</h2>
      <p>
        You choose who sees each card. Adults can also appear in Explore, which shows some of their
        photos to adults they don&apos;t know. You can turn that off in Settings. Profile photos can be
        opened by anyone who has their exact web address.
      </p>
      <p>
        When something is reported, the person who reviews reports sees it. Slips aren&apos;t
        end-to-end encrypted, which means they&apos;re protected on the way and where they&apos;re
        stored, but the service could technically read them.
      </p>

      <h2 className="subtitle">Who helps run it</h2>
      <ul>
        <li>Supabase stores accounts and everything you post, in the United States.</li>
        <li>Vercel runs the website.</li>
        {CONTACT ? <li>Zoho keeps the messages you send to support.</li> : null}
        <li>Cloudflare helps connect calls.</li>
        <li>Apple, Google or your browser&apos;s maker delivers notifications.</li>
        <li>
          Have I Been Pwned checks whether a new password has been in a leak. It gets a small piece of
          a scrambled copy, never the password.
        </li>
      </ul>

      <h2 className="subtitle" id="delete">Deleting your account</h2>
      <p>
        Go to Settings, then Delete my account, and type your password. Your profile, cards, photos, videos, notes,
        slips and list of regulars are erased right away, for you and everyone who could see them. Backups
        can hold a copy for a short time before they&apos;re overwritten. When anyone reports something,
        a private copy of it can be kept for up to 90 days after the report is closed, or for a year where the law asks for it.
      </p>

      <h2 className="subtitle">Children</h2>
      <p>Catalogs isn&apos;t for anyone under 13. If a younger child has an account, tell us and it will be deleted.</p>
      <Contact about="Questions about any of this go to" />
    </>
  );
}
