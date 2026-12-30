"use client";

import Link from "next/link";
import { useRef } from "react";
import { Avatar } from "@/app/components/Avatar";
import { Icon } from "@/app/components/Icon";
import { Video } from "@/app/components/Photos";
import { PostTimestamp } from "@/app/components/PostTimestamp";
import { ReactionIcon } from "@/app/components/ReactionIcon";
import { VoicePlayer } from "@/app/components/Voice";
import { gist, type Slip } from "@/lib/booth";
import { buzz } from "@/lib/haptics";
import { displayName } from "@/lib/people";
import { ranked } from "@/lib/reactions";
import type { Profile } from "@/types/database";

export type Someone = Pick<Profile, "id" | "username" | "full_name" | "avatar_url">;

export function SlipRow({
  slip,
  mine,
  fresh,
  author,
  named,
  last,
  quoted,
  quotedBy,
  onQuote,
  onMenu,
  onReactions,
  onRetry,
}: {
  slip: Slip;
  mine: boolean;
  /** Came while you were looking. */
  fresh: boolean;
  author: Someone | undefined;
  /** In a group, the first of a run says whose it is. */
  named: boolean;
  /** The last of a run carries the face and the time. */
  last: boolean;
  quoted?: Slip;
  quotedBy?: string;
  onQuote: () => void;
  onMenu: () => void;
  onReactions: () => void;
  onRetry: () => void;
}) {
  const hold = useRef<ReturnType<typeof setTimeout>>(undefined);
  if (slip.event) {
    const who = mine ? "You" : author ? displayName(author) : "Someone";
    const line = gist(slip);
    return (
      <li className="flex items-center justify-center gap-1.5 py-2.5 text-center text-[12.5px] text-muted">
        {slip.event === "call" || slip.event === "missed" ? <Icon name="phone" className="size-4" /> : null}
        <span>
          {slip.event === "missed" ? (mine ? "No answer" : `Missed call from ${who}`) : slip.event === "call" ? line : `${who} ${line[0].toLowerCase()}${line.slice(1)}`}
          , <PostTimestamp iso={slip.createdAt} style="clock" />
        </span>
      </li>
    );
  }

  const picture = slip.photo && !slip.takenBack;
  const kinds = ranked(slip.reactions.map((reaction) => reaction.kind));
  return (
    <li id={`slip-${slip.id}`} className={`${fresh ? "slip-in" : ""} flex items-end gap-2 px-3 ${last ? "pb-3" : "pb-1"} ${mine ? "flex-row-reverse" : ""}`}>
      {mine ? null : last && author ? (
        <Link href={`/u/${author.username}`} aria-label={displayName(author)} className="shrink-0">
          <Avatar person={author} />
        </Link>
      ) : (
        <span className="w-[30px] shrink-0 lg:w-8" />
      )}
      <div className={`flex min-w-0 max-w-[78%] flex-col lg:max-w-[60%] ${mine ? "items-end" : "items-start"}`}>
        {named && author ? <span className="mb-0.5 text-[12.5px] text-muted">{displayName(author)}</span> : null}
        <div
          className={`relative min-w-0 max-w-full select-none [-webkit-touch-callout:none] md:select-text ${
            slip.takenBack
              ? "border border-line px-3 py-2 text-muted"
              : picture && !slip.body
                ? ""
                : `px-3 py-2 ${mine ? "bg-tab text-on-tab" : "bg-track"}`
          } ${slip.state ? "opacity-60" : ""}`}
          onTouchStart={() => {
            clearTimeout(hold.current);
            if (!slip.takenBack && !slip.state) {
              hold.current = setTimeout(() => {
                buzz("open");
                onMenu();
              }, 420);
            }
          }}
          onTouchMove={() => clearTimeout(hold.current)}
          onTouchEnd={() => clearTimeout(hold.current)}
          onContextMenu={(event) => {
            if (matchMedia("(pointer: coarse)").matches) event.preventDefault();
          }}
        >
          {quoted ? (
            <button
              type="button"
              onClick={onQuote}
              className={`mb-1.5 block w-full border-l-2 pl-2 text-left text-[12.5px] ${mine ? "border-on-tab/60" : "border-muted text-muted"}`}
            >
              <span className="block font-medium">{quotedBy}</span>
              <span className="line-clamp-2 break-words">{gist(quoted)}</span>
            </button>
          ) : null}
          {slip.takenBack ? "Took this back" : null}
          {picture && slip.photo!.video ? (
            <div
              className="max-h-[46dvh] max-w-full border border-line"
              style={{ aspectRatio: `${slip.photo!.width ?? 3} / ${slip.photo!.height ?? 4}`, width: (slip.photo!.width ?? 0) > (slip.photo!.height ?? 1) ? 340 : 220 }}
            >
              <Video photo={slip.photo!} label="Video" />
            </div>
          ) : picture ? (
            <a href={slip.photo!.url} target="_blank" rel="noreferrer" draggable={false}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={slip.photo!.url}
                width={slip.photo!.width ?? undefined}
                height={slip.photo!.height ?? undefined}
                alt="Photo"
                draggable={false}
                className="h-auto max-h-[46dvh] w-auto max-w-full border border-line bg-wash"
              />
            </a>
          ) : null}
          {slip.voice ? <VoicePlayer {...slip.voice} /> : null}
          {slip.card === "gone" ? (
            <p className="text-current/70">A card that&apos;s gone, or isn&apos;t shared with you.</p>
          ) : slip.card ? (
            <Link href={`/post/${slip.card.id}`} className="flex w-60 max-w-full items-center gap-2.5 text-left">
              {slip.card.photo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={slip.card.photo} alt="" className="h-[72px] w-[58px] shrink-0 object-cover" />
              ) : null}
              <span className="min-w-0 leading-snug">
                <span className="block text-[12.5px]">{slip.card.by}&apos;s card</span>
                <span className="line-clamp-2 break-words font-medium">{slip.card.caption || "Open it"}</span>
              </span>
            </Link>
          ) : null}
          {slip.body ? (
            <p className={`read whitespace-pre-line break-words text-[15px] leading-snug ${picture ? "mt-1.5" : ""}`}>{slip.body}</p>
          ) : null}
          {slip.carved ? (
            <span className="absolute -top-2 right-1 grid size-5 place-items-center rounded-full bg-ink text-paper">
              <Icon name="pin" className="size-3" />
              <span className="sr-only">Carved into the table</span>
            </span>
          ) : null}
        </div>
        {kinds.length ? (
          <button type="button" onClick={onReactions} aria-label={`${slip.reactions.length} ${slip.reactions.length === 1 ? "reaction" : "reactions"}. See who`} className="relative z-[1] -mt-1.5 flex h-7 before:absolute before:-inset-x-2 before:-inset-y-2 before:content-[''] items-center gap-0.5 border border-line bg-paper px-1.5 text-[12px] tabular-nums hover:bg-wash">
            {kinds.slice(0, 4).map(([kind]) => (
              <ReactionIcon key={kind} kind={kind} className="size-[18px]" />
            ))}
            {slip.reactions.length > 1 ? <span className="pl-0.5">{slip.reactions.length}</span> : null}
          </button>
        ) : null}
        {slip.state === "failed" ? (
          <button type="button" onClick={onRetry} className="min-h-8 text-[12.5px] text-alert hover:underline">
            Didn&apos;t send. Try again
          </button>
        ) : last ? (
          <span className="mt-0.5 text-[11.5px] text-muted">
            {slip.state === "sending" ? "Sending…" : <PostTimestamp iso={slip.createdAt} style="clock" />}
            {slip.edited ? ", edited" : ""}
          </span>
        ) : null}
      </div>
      {slip.takenBack || slip.state ? null : (
        <button
          type="button"
          aria-label="Slip options"
          onClick={onMenu}
          className="-mx-1.5 grid size-11 shrink-0 place-items-center self-center text-muted hover:bg-wash hover:text-ink"
        >
          <Icon name="more" className="size-[18px]" />
        </button>
      )}
    </li>
  );
}
