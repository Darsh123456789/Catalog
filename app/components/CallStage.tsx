"use client";

import { useEffect, useRef, useState } from "react";
import { Avatar } from "@/app/components/Avatar";
import { Icon, type IconName } from "@/app/components/Icon";
import { LENSES, type LensName } from "@/lib/lens";
import { canShareScreen, type Picture } from "@/lib/line";
import type { Caller } from "@/lib/live";
import { displayName } from "@/lib/people";

function Live({ stream, label, className }: { stream: MediaStream; label: string; className: string }) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = video.current;
    if (!el) return;
    el.srcObject = stream;
    void el.play().catch(() => {});
    return () => {
      el.srcObject = null;
    };
  }, [stream]);
  return <video ref={video} autoPlay playsInline muted aria-label={label} className={className} />;
}

/** A call with something to look at. It fills the screen until you make it small again. */
export function CallStage({
  who,
  status,
  talking,
  picture,
  muted,
  lens,
  problem,
  onMute,
  onCamera,
  onFlip,
  onLens,
  onScreen,
  onSmall,
  onHangUp,
}: {
  who: Caller;
  status: string;
  talking: boolean;
  picture: Picture;
  muted: boolean;
  lens: LensName;
  problem?: string;
  onMute: () => void;
  onCamera: () => void;
  onFlip: () => void;
  onLens: (name: LensName) => void;
  onScreen: () => void;
  onSmall: () => void;
  onHangUp: () => void;
}) {
  const [choosing, setChoosing] = useState(false);
  const stage = useRef<HTMLElement>(null);
  const name = displayName(who);
  const { theirCamera, theirScreen, myCamera, myScreen, mirrored } = picture;
  const main = theirScreen ?? theirCamera;
  const touch = typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches;

  // Phones dim after a while. Not in the middle of a video call.
  useEffect(() => {
    let lock: WakeLockSentinel | undefined;
    let gone = false;
    const hold = () => {
      if (document.visibilityState !== "visible" || !("wakeLock" in navigator)) return;
      navigator.wakeLock.request("screen").then(
        (got) => {
          if (gone) void got.release();
          else lock = got;
        },
        () => {},
      );
    };
    hold();
    document.addEventListener("visibilitychange", hold);
    stage.current?.focus();
    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", hold);
      void lock?.release().catch(() => {});
    };
  }, []);

  const control = (icon: IconName, label: string, action: () => void, on = false) => (
    <button
      type="button"
      aria-label={label}
      aria-pressed={on}
      onClick={action}
      className={`grid size-[52px] shrink-0 place-items-center rounded-full transition-[background-color,transform] duration-150 active:scale-95 ${
        on ? "bg-tab text-on-tab" : "bg-white/15 hover:bg-white/25"
      }`}
    >
      <Icon name={icon} />
    </button>
  );

  return (
    <section ref={stage} tabIndex={-1} aria-label={`Video call with ${name}`} className="stage">
      <div className="absolute inset-0">
        {main ? (
          <Live
            key={theirScreen ? "screen" : "camera"}
            stream={main}
            label={theirScreen ? `${name}'s screen` : name}
            className={`size-full ${theirScreen ? "object-contain" : "object-cover md:object-contain"}`}
          />
        ) : (
          <div className="grid size-full place-content-center justify-items-center gap-3">
            <Avatar person={who} size="lg" />
            <p className="text-white/75">{talking ? `${name}'s camera is off` : ""}</p>
          </div>
        )}
      </div>

      <header className="stage-top">
        <div className="min-w-0 flex-1 leading-snug">
          <p className="truncate font-medium">{name}</p>
          <p role={talking ? "timer" : "status"} className="tabular-nums text-white/80">
            {problem ?? (myScreen ? `${status}, sharing your screen` : status)}
          </p>
        </div>
        <button type="button" aria-label="Make the call small" onClick={onSmall} className="grid size-11 place-items-center rounded-full bg-white/15 hover:bg-white/25">
          <Icon name="minimize" className="size-5" />
        </button>
      </header>

      <div className="absolute right-3 top-[calc(4.75rem+env(safe-area-inset-top))] flex w-[104px] flex-col gap-2 md:w-52">
        {theirScreen && theirCamera ? <Live stream={theirCamera} label={name} className="w-full bg-black" /> : null}
        {myCamera ? (
          <Live stream={myCamera} label="You" className={`stage-me w-full bg-black ${mirrored ? "-scale-x-100" : ""}`} />
        ) : null}
      </div>

      <footer className="stage-bottom">
        {choosing && myCamera ? (
          <div role="group" aria-label="Filters" className="flex w-full gap-1.5 overflow-x-auto px-3 pb-3 [scrollbar-width:none] md:justify-center">
            {(Object.keys(LENSES) as LensName[]).map((id) => (
              <button
                key={id}
                type="button"
                aria-pressed={lens === id}
                onClick={() => onLens(id)}
                className={`h-10 shrink-0 px-3.5 transition-colors duration-150 ${
                  lens === id ? "bg-tab font-medium text-on-tab" : "bg-black/55 hover:bg-black/75"
                }`}
              >
                {LENSES[id]}
              </button>
            ))}
          </div>
        ) : null}
        <div className="flex justify-center gap-2.5 px-2 md:gap-3.5">
          {control(muted ? "quiet" : "mic", "Mute yourself", onMute, muted)}
          {control("video", myCamera ? "Turn your camera off" : "Turn your camera on", onCamera, Boolean(myCamera))}
          {myCamera ? control("effects", "Filters", () => setChoosing(!choosing), choosing) : null}
          {myCamera && touch ? control("flip", "Use the other camera", onFlip) : null}
          {canShareScreen() ? control("screen", myScreen ? "Stop sharing your screen" : "Share your screen", onScreen, Boolean(myScreen)) : null}
          <button type="button" aria-label="Hang up" onClick={onHangUp} className="grid size-[52px] shrink-0 place-items-center rounded-full bg-[#c9372a] text-white transition-transform duration-150 active:scale-95">
            <Icon name="phone" className="size-[23px] rotate-[135deg]" />
          </button>
        </div>
      </footer>
    </section>
  );
}
