import { CONTACT } from "@/lib/contact";

export function Contact({ about }: { about: string }) {
  const who = CONTACT as { name: string; email: string } | null;
  if (!who) return null;
  return (
    <p>
      {about} {who.name},{" "}
      <a href={`mailto:${who.email}`} className="underline">
        {who.email}
      </a>
      .
    </p>
  );
}
