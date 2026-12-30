"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { setBlocked, setQuiet } from "@/app/actions/people";
import { answerWith, deletePost, hideCard, keepCard, setCard } from "@/app/actions/posts";
import { offerUndo } from "@/app/components/HideUndo";
import { Confirm, CopyLink, MenuButton, Row } from "@/app/components/MenuParts";
import { NoteSettings } from "@/app/components/NoteSettings";
import { ReportForm } from "@/app/components/Report";
import { SendTo } from "@/app/components/SendTo";
import { Sheet } from "@/app/components/Sheet";
import { buzz } from "@/lib/haptics";
import { displayName } from "@/lib/people";
import type { FeedPost, FormState } from "@/types/database";

type View = "menu" | "delete" | "block" | "report" | "send" | "notes";
const labels: Record<View, string> = {
  menu: "This card",
  delete: "This card",
  block: "This card",
  report: "Report",
  send: "Send to a Booth",
  notes: "Notes on this card",
};

export function PostMenu({ post }: { post: FeedPost }) {
  const sheet = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>("menu");
  const [message, setMessage] = useState<string>();
  const [pending, start] = useTransition();
  const name = displayName(post.author);

  /** Runs, then closes, or says what happened. */
  const run = (action: () => Promise<FormState | void>, done?: string, then?: () => void) => () => {
    buzz();
    start(async () => {
      const result = await action();
      if (result?.error) return setMessage(result.error);
      if (done) return setMessage(done);
      sheet.current?.close();
      then?.();
    });
  };

  return (
    <>
      <MenuButton
        label="Card options"
        onClick={() => {
          setOpen(true);
          sheet.current?.showModal();
        }}
      />
      <Sheet
        label={labels[view]}
        sheet={sheet}
        onClose={() => {
          setOpen(false);
          setView("menu");
          setMessage(undefined);
        }}
      >
        {!open ? null : message ? (
          <p role="status" className="px-3 py-5">
            {message}
          </p>
        ) : view === "delete" ? (
          <Confirm
            question="Delete this card for good? This can't be undone."
            yes="Delete"
            pending={pending}
            onYes={run(() => deletePost(post.id))}
            onNo={() => setView("menu")}
          />
        ) : view === "block" ? (
          <Confirm
            question={`Block ${name}? You'll stop being regulars and won't see each other.`}
            yes="Block"
            pending={pending}
            onYes={run(() => setBlocked(post.author.id, true), undefined, () => router.push("/"))}
            onNo={() => setView("menu")}
          />
        ) : view === "report" ? (
          <ReportForm kind="card" id={post.id} onDone={() => sheet.current?.close()} />
        ) : view === "notes" ? (
          <NoteSettings post={post} onDone={() => sheet.current?.close()} />
        ) : view === "send" ? (
          <SendTo postId={post.id} />
        ) : (
          <div className="overflow-y-auto">
            <Row onClick={() => setView("send")}>Send to a Booth</Row>
            <Row disabled={pending} onClick={run(() => keepCard(post.id, !post.kept))}>
              {post.kept ? "Stop keeping this card" : "Keep this card"}
            </Row>
            <CopyLink path={`/post/${post.id}`} />
            {post.isMine ? (
              <>
                <Row disabled={pending} onClick={run(() => setCard(post.id, { pinned: !post.pinned }))}>
                  {post.pinned ? "Unpin from your profile" : "Pin to your profile"}
                </Row>
                <Row onClick={() => setView("notes")}>Notes: who can write, reply and like</Row>
                <Row href={`/post/${post.id}/edit`}>Edit card, or change who sees it</Row>
                <Row alert onClick={() => setView("delete")}>
                  Delete card
                </Row>
              </>
            ) : (
              <>
                {post.onIt === "joined" ? (
                  <Row disabled={pending} onClick={run(() => answerWith(post.id, false))}>
                    Take me off this card
                  </Row>
                ) : null}
                <Row disabled={pending} onClick={run(() => hideCard(post.id), undefined, () => offerUndo(post.id))}>
                  Hide this card
                </Row>
                <Row
                  disabled={pending}
                  onClick={run(
                    () => setQuiet(post.author.id, true),
                    `${name}'s cards won't show in your Drawer. They won't know. Undo it from their profile.`,
                  )}
                >
                  Quiet {name}
                </Row>
                <Row alert onClick={() => setView("report")}>
                  Report card
                </Row>
                <Row alert onClick={() => setView("block")}>
                  Block {name}
                </Row>
              </>
            )}
          </div>
        )}
      </Sheet>
    </>
  );
}
