import type { Metadata } from "next";
import Link from "next/link";
import { Contact } from "@/app/components/Contact";
import { CONTACT } from "@/lib/contact";

export const metadata: Metadata = { title: "Support" };

export default function SupportPage() {
  return (
    <>
      <h1 className="title">Support</h1>

      <h2 className="subtitle">You can&apos;t log in</h2>
      <p>
        Use <Link href="/forgot" className="underline">Forgot your password?</Link> on the log in page.
        If the email doesn&apos;t come, look in your spam folder and check that you typed the address you
        signed up with.
      </p>

      <h2 className="subtitle">Notifications don&apos;t arrive</h2>
      <p>
        Open Settings, then Notifications, and check that it says &ldquo;On for this device.&rdquo; If
        your phone blocked them, allow notifications for Catalogs in the phone&apos;s own settings.
      </p>

      <h2 className="subtitle">The camera or microphone won&apos;t open</h2>
      <p>Allow them for Catalogs in your phone&apos;s or browser&apos;s settings, then open Catalogs again.</p>

      <h2 className="subtitle">Someone is bothering you</h2>
      <p>
        Open the three dots on their profile to block or report them. They&apos;re never told. The{" "}
        <Link href="/rules" className="underline">Rules</Link> explain what isn&apos;t allowed.
      </p>

      {CONTACT ? (
        <>
          <h2 className="subtitle">Someone shared a private photo of you</h2>
          <p>
            You can ask for it to be taken down, even without an account.{" "}
            <Link href="/help/private-photo-shared" className="underline">What to do and what to send</Link>
          </p>
        </>
      ) : null}

      <h2 className="subtitle">You want to leave</h2>
      <p>
        Go to Settings, then Delete my account. <Link href="/privacy#delete" className="underline">What gets deleted</Link>
      </p>
      <Contact about="Something else? Write to" />
    </>
  );
}
