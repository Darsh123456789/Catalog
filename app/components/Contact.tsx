import { CONTACT } from "@/lib/contact";

export function Contact({ about }: { about: string }) {
  const who = CONTACT as { name: string; email: string; form?: string } | null;
  if (!who) return null;
  return (
    <p>
      {about} {who.name},{" "}
      <a href={`mailto:${who.email}`} className="underline">
        {who.email}
      </a>
      {who.form ? (
        <>
          , or{" "}
          <a href={who.form} target="_blank" rel="noreferrer" className="underline">
            send us a message
          </a>
        </>
      ) : null}
      .
    </p>
  );
}
