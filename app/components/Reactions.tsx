"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type RefObject } from "react";
import { Avatar } from "@/app/components/Avatar";
import { Icon } from "@/app/components/Icon";
import { ReactionIcon } from "@/app/components/ReactionIcon";
import { Sheet } from "@/app/components/Sheet";
import { buzz } from "@/lib/haptics";
import { displayName } from "@/lib/people";
import { MORE, ranked, REACTIONS, type ReactionKind } from "@/lib/reactions";
import type { Reaction } from "@/types/database";

/** The ten, five to a row. */
export function ReactionGrid({
  mine,
  aimed,
  onPick,
  withNod = false,
}: {
  mine: ReactionKind | null;
  /** The one a finger is currently over. */
  aimed?: ReactionKind | null;
  onPick: (kind: ReactionKind) => void;
  withNod?: boolean;
}) {
  return (
    <div role="group" aria-label="Reactions" className={`grid ${withNod ? "grid-cols-6" : "grid-cols-5"}`}>
      {(withNod ? (["nod", ...MORE] as ReactionKind[]) : MORE).map((kind) => (
        <button
          key={kind}
          type="button"
          data-reaction={kind}
          aria-pressed={mine === kind}
          onClick={() => onPick(kind)}
          className={`group flex h-[62px] min-w-0 flex-col items-center justify-center gap-1 text-[11px] leading-none text-ink ${
            mine === kind || aimed === kind ? "bg-track" : "hover:bg-wash"
          }`}
        >
          <ReactionIcon
            kind={kind}
            className={`size-7 transition-transform duration-150 ease-out group-hover:-translate-y-0.5 ${
              aimed === kind ? "-translate-y-1 scale-110" : ""
            }`}
          />
          <span className="max-w-full truncate">{REACTIONS[kind]}</span>
        </button>
      ))}
    </div>
  );
}

const WIDTH = 316;
const HEIGHT = 136;

/** Puts the pop-up just above its button, or below when there's no room. */
function place(pop: HTMLElement, button: HTMLElement) {
  const box = button.getBoundingClientRect();
  const left = Math.min(Math.max(8, box.left + box.width / 2 - WIDTH / 2), innerWidth - WIDTH - 8);
  const above = box.top > HEIGHT + 12;
  pop.style.left = `${left}px`;
  pop.style.top = `${above ? box.top - HEIGHT - 6 : box.bottom + 6}px`;
  pop.style.transformOrigin = `${box.left + box.width / 2 - left}px ${above ? "100%" : "0%"}`;
}

/**
 * One tap nods, or takes your reaction back. Resting a mouse on it, or holding a
 * finger down, brings up the other ten. A held finger can slide onto one and let go.
 */
export function ReactButton({
  mine,
  onReact,
}: {
  mine: ReactionKind | null;
  onReact: (kind: ReactionKind | null) => void;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const held = useRef(false);
  const ignoreUntil = useRef(0);
  const [open, setOpen] = useState(false);
  const [aimed, setAimed] = useState<ReactionKind | null>(null);
  const [dipped, setDipped] = useState(false);

  function show() {
    if (!pop.current || !button.current || pop.current.matches(":popover-open")) return;
    place(pop.current, button.current);
    pop.current.showPopover();
    setOpen(true);
  }
  function hide() {
    clearTimeout(timer.current);
    if (pop.current?.matches(":popover-open")) pop.current.hidePopover();
    setOpen(false);
    setAimed(null);
  }
  function react(kind: ReactionKind | null) {
    buzz();
    hide();
    setDipped(true);
    setTimeout(() => setDipped(false), 190);
    onReact(kind);
  }
  const under = (event: React.PointerEvent) => {
    const el = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-reaction]");
    return el && pop.current?.contains(el) ? (el.dataset.reaction as ReactionKind) : null;
  };

  useEffect(() => {
    if (!open) return;
    const away = (event: Event) => {
      const target = event.target as Node;
      if (!pop.current?.contains(target) && !button.current?.contains(target)) hide();
    };
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      hide();
      button.current?.focus();
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    addEventListener("scroll", hide, { passive: true, capture: true });
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", key);
      removeEventListener("scroll", hide, { capture: true });
    };
  }, [open]);
  useEffect(() => {
    const el = button.current;
    // Once the pop-up is held open, the finger is choosing, not scrolling.
    const stay = (event: TouchEvent) => {
      if (held.current && event.cancelable) event.preventDefault();
    };
    el?.addEventListener("touchmove", stay, { passive: false });
    return () => {
      clearTimeout(timer.current);
      el?.removeEventListener("touchmove", stay);
    };
  }, []);

  const leave = (event: React.PointerEvent) => {
    if (event.pointerType !== "mouse") return;
    clearTimeout(timer.current);
    timer.current = setTimeout(hide, 260);
  };

  return (
    <>
      <button
        ref={button}
        type="button"
        aria-pressed={mine !== null}
        aria-label={mine ? `You reacted: ${REACTIONS[mine]}. Take it back` : "Nod"}
        aria-haspopup="true"
        aria-expanded={open}
        aria-keyshortcuts="ArrowUp"
        title={open ? undefined : "Nod. Hold for more"}
        onPointerEnter={(event) => {
          if (event.pointerType !== "mouse") return;
          clearTimeout(timer.current);
          timer.current = setTimeout(show, 450);
        }}
        onPointerLeave={leave}
        onPointerDown={(event) => {
          held.current = false;
          if (event.pointerType === "mouse") return;
          event.currentTarget.setPointerCapture(event.pointerId);
          clearTimeout(timer.current);
          timer.current = setTimeout(() => {
            held.current = true;
            buzz("open");
            show();
          }, 380);
        }}
        onPointerMove={(event) => {
          if (held.current) setAimed(under(event));
        }}
        onPointerUp={(event) => {
          if (event.pointerType === "mouse") return;
          clearTimeout(timer.current);
          if (!held.current) return;
          held.current = false;
          // Letting go after a long press also counts as a click. That one is ignored.
          ignoreUntil.current = performance.now() + 500;
          const kind = under(event);
          if (kind) react(kind);
        }}
        onPointerCancel={() => {
          clearTimeout(timer.current);
          held.current = false;
          setAimed(null);
        }}
        onContextMenu={(event) => event.preventDefault()}
        onKeyDown={(event) => {
          if (event.key !== "ArrowUp") return;
          event.preventDefault();
          show();
          pop.current?.querySelector("button")?.focus();
        }}
        onClick={() => {
          if (performance.now() > ignoreUntil.current) react(mine ? null : "nod");
        }}
        className="grid size-11 shrink-0 touch-manipulation select-none place-items-center [-webkit-touch-callout:none] hover:bg-wash"
      >
        <span
          className="origin-[50%_85%] transition-transform duration-[180ms] ease-out"
          style={{ transform: `perspective(50px) rotateX(${dipped ? -58 : 0}deg)` }}
        >
          {mine && mine !== "nod" ? <ReactionIcon kind={mine} /> : <Icon name="nod" filled={mine === "nod"} />}
        </span>
      </button>
      <div
        ref={pop}
        popover="manual"
        onPointerEnter={(event) => {
          if (event.pointerType === "mouse") clearTimeout(timer.current);
        }}
        onPointerLeave={leave}
        className="reaction-pop"
        style={{ width: WIDTH }}
      >
        <ReactionGrid mine={mine} aimed={aimed} onPick={(kind) => react(kind === mine ? null : kind)} />
      </div>
    </>
  );
}

const plural = (n: number) => `${n} ${n === 1 ? "reaction" : "reactions"}`;

/** Every reaction counts as one. Tap the number to see who, and which. */
export function ReactionCount({ reactions, words = false }: { reactions: Reaction[]; words?: boolean }) {
  const sheet = useRef<HTMLDialogElement>(null);
  if (!reactions.length) return null;
  const top = ranked(reactions.map((reaction) => reaction.kind)).filter(([kind]) => kind !== "nod");
  return (
    <>
      <button
        type="button"
        aria-label={`${plural(reactions.length)}. See who`}
        onClick={() => sheet.current?.showModal()}
        className="flex h-11 min-w-11 shrink-0 items-center gap-1 pl-0.5 pr-2 tabular-nums hover:bg-wash"
      >
        {top.length ? (
          <span className="flex -space-x-1.5">
            {top.slice(0, 3).map(([kind]) => (
              <ReactionIcon key={kind} kind={kind} className="size-[18px]" />
            ))}
          </span>
        ) : null}
        {words ? plural(reactions.length) : reactions.length}
      </button>
      <ReactionSheet reactions={reactions} sheet={sheet} />
    </>
  );
}

export function ReactionSheet({
  reactions,
  sheet,
}: {
  reactions: Reaction[];
  sheet: RefObject<HTMLDialogElement | null>;
}) {
  const [picked, setPicked] = useState<ReactionKind | null>(null);
  const kinds = ranked(reactions.map((reaction) => reaction.kind));
  // The last of a kind can be taken back while it's the one showing.
  const only = kinds.some(([kind]) => kind === picked) ? picked : null;
  const chip = (on: boolean) =>
    `flex h-11 shrink-0 items-center gap-1.5 border-b-2 px-2.5 tabular-nums ${
      on ? "border-ink font-medium" : "border-transparent text-muted hover:text-ink"
    }`;
  return (
    <Sheet label="Reactions" sheet={sheet} onClose={() => setPicked(null)}>
      <div className="flex shrink-0 overflow-x-auto border-b border-line">
        <button type="button" aria-pressed={!only} className={chip(!only)} onClick={() => setPicked(null)}>
          All {reactions.length}
        </button>
        {kinds.map(([kind, count]) => (
          <button key={kind} type="button" aria-pressed={only === kind} className={chip(only === kind)} onClick={() => setPicked(kind)}>
            <ReactionIcon kind={kind} className="size-5 text-ink" />
            <span className="sr-only">{REACTIONS[kind]}</span>
            {count}
          </button>
        ))}
      </div>
      <ul className="min-h-52 overflow-y-auto px-3 py-1.5">
        {reactions
          .filter((reaction) => !only || reaction.kind === only)
          .map(({ kind, person }, i) => {
            const row = (
              <>
                <Avatar person={person ?? { full_name: null, username: "?", avatar_url: null }} />
                <span className="min-w-0 flex-1 truncate">{person ? displayName(person) : "Someone"}</span>
                <span className="text-muted">{REACTIONS[kind]}</span>
                <ReactionIcon kind={kind} className="size-6" />
              </>
            );
            return (
              <li key={person?.id ?? i}>
                {person ? (
                  <Link href={`/u/${person.username}`} className="flex min-h-12 items-center gap-2.5 hover:bg-wash">
                    {row}
                  </Link>
                ) : (
                  <span className="flex min-h-12 items-center gap-2.5">{row}</span>
                )}
              </li>
            );
          })}
      </ul>
    </Sheet>
  );
}
