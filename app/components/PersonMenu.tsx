"use client";

import { useRef, useState, useTransition } from "react";
import { endConnection, setBlocked, setQuiet } from "@/app/actions/people";
import { Confirm, CopyLink, MenuButton, Row } from "@/app/components/MenuParts";
import { ReportForm } from "@/app/components/Report";
import { Sheet } from "@/app/components/Sheet";
import type { FormState, Friendship } from "@/types/database";

type View = "menu" | "remove" | "block" | "report";

export function PersonMenu({
  person,
  name,
  friendship,
  quieted,
}: {
  person: { id: string; username: string };
  name: string;
  friendship: Friendship;
  quieted: boolean;
}) {
  const sheet = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>("menu");
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const run = (action: () => Promise<FormState>) => () =>
    start(async () => {
      const result = await action();
      setError(result.error);
      if (!result.error) sheet.current?.close();
    });

  return (
    <>
      <MenuButton
        label={`More about ${name}`}
        onClick={() => {
          setOpen(true);
          sheet.current?.showModal();
        }}
      />
      <Sheet
        label={view === "report" ? "Report" : name}
        sheet={sheet}
        onClose={() => {
          setOpen(false);
          setView("menu");
          setError(undefined);
        }}
      >
        {error ? (
          <p role="alert" className="px-3 pt-3 text-alert">
            {error}
          </p>
        ) : null}
        {!open ? null : view === "remove" ? (
          <Confirm
            question={`Remove ${name} from your regulars? They aren't told, but you'll stop seeing each other's cards.`}
            yes="Remove"
            pending={pending}
            onYes={run(() => endConnection(person.id))}
            onNo={() => setView("menu")}
          />
        ) : view === "block" ? (
          <Confirm
            question={`Block ${name}? You'll stop being regulars and won't see each other.`}
            yes="Block"
            pending={pending}
            onYes={run(() => setBlocked(person.id, true))}
            onNo={() => setView("menu")}
          />
        ) : view === "report" ? (
          <ReportForm kind="person" id={person.id} onDone={() => sheet.current?.close()} />
        ) : (
          <>
            {friendship === "friends" ? (
              <>
                <Row href={`/friendship/new?with=${person.id}`}>Start a friendship page</Row>
                <Row disabled={pending} onClick={run(() => setQuiet(person.id, !quieted))}>
                  {quieted ? "Show their cards in your Drawer again" : "Quiet: keep their cards out of your Drawer"}
                </Row>
              </>
            ) : null}
            <CopyLink path={`/u/${encodeURIComponent(person.username)}`} />
            {friendship === "friends" ? <Row onClick={() => setView("remove")}>Remove from your regulars</Row> : null}
            {friendship === "received" || friendship === "requested" ? (
              <Row disabled={pending} onClick={run(() => endConnection(person.id))}>
                Stop getting their cards
              </Row>
            ) : null}
            <Row alert onClick={() => setView("report")}>
              Report {name}
            </Row>
            {friendship === "blocked" ? null : (
              <Row alert onClick={() => setView("block")}>
                Block {name}
              </Row>
            )}
          </>
        )}
      </Sheet>
    </>
  );
}
