import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CONTACT } from "@/lib/contact";
import { ARTICLES } from "@/lib/help";

export const metadata: Metadata = { title: "Help" };

export default function HelpPage() {
  if (!CONTACT) notFound();
  return (
    <>
      <h1 className="title">Help</h1>
      {ARTICLES.map(({ slug, title, summary }) => (
        <p key={slug}>
          <Link href={`/help/${slug}`} className="font-medium underline">{title}</Link>
          <br />
          <span className="text-muted">{summary}</span>
        </p>
      ))}
    </>
  );
}
