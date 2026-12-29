import type { Metadata } from "next";
import { Contact } from "@/app/components/Contact";

export const metadata: Metadata = { title: "Rules" };

export default function RulesPage() {
  return (
    <>
      <h1 className="title">Rules</h1>
      <p>Catalogs is for people who know each other. These keep it that way.</p>

      <h2 className="subtitle">What isn&apos;t allowed</h2>
      <ul>
        <li>Bullying, threats, or going after someone for who they are.</li>
        <li>Nudity or sexual content.</li>
        <li>Anything that could get someone hurt, including encouraging self-harm.</li>
        <li>Sharing someone&apos;s photos or private details to embarrass or scare them.</li>
        <li>Pretending to be someone else, spam, and scams.</li>
        <li>Anything against the law.</li>
      </ul>
      <p>
        If you break these, what you posted can be removed and you can lose your account.
      </p>

      <h2 className="subtitle" id="children">Keeping children safe</h2>
      <p>
        You have to be 13 or older to use Catalogs. Child sexual abuse and exploitation are banned,
        in any form. That covers sexual content about anyone under 18, grooming, asking a child for
        photos, threatening to share a child&apos;s photos, and trafficking.
      </p>
      <p>
        Accounts that do any of this are removed. Child sexual abuse material is reported to the
        National Center for Missing &amp; Exploited Children, as the law requires.
      </p>
      <p>The app also keeps adults and children apart by default:</p>
      <ul>
        <li>Adults can&apos;t find or add anyone under 18. Only the younger person can add them.</li>
        <li>People under 18 never appear in Explore, and don&apos;t see it.</li>
      </ul>

      <h2 className="subtitle">How to report something</h2>
      <p>
        Open the three dots on any card or profile, or press and hold a slip in the Booth, then
        choose Report. Pick &ldquo;Someone under 18 is at risk&rdquo; if a child is involved. The
        person you report is never told it was you. You can block them from the same menu.
      </p>
      <p>If someone is in danger right now, call your local emergency number first.</p>
      <Contact about="For anything about child safety, write to" />
    </>
  );
}
