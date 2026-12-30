"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/app/components/Icon";
import type { Photo } from "@/types/database";

const ratioOf = (photo: Photo) => (photo.width && photo.height ? photo.width / photo.height : 0.8);

/** `wide` is for a card on its own page, where a laptop shows its notes beside it. */
export function Photos({ photos, alt, wide = false }: { photos: Photo[]; alt: string; wide?: boolean }) {
  const strip = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  // The first photo sets the frame, between 4:5 and wide, so swiping never moves the page.
  const frame = Math.min(1.91, Math.max(0.8, ratioOf(photos[0])));

  function go(step: number) {
    const el = strip.current;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    el?.scrollTo({ left: (index + step) * el.clientWidth, behavior: still ? "auto" : "smooth" });
  }

  return (
    <div>
      <div className="relative bg-wash">
        <div
          ref={strip}
          tabIndex={photos.length > 1 ? 0 : undefined}
          role={photos.length > 1 ? "group" : undefined}
          aria-label={photos.length > 1 ? `${photos.length} photos and videos` : undefined}
          onScroll={(event) => {
            const el = event.currentTarget;
            if (el.clientWidth) setIndex(Math.round(el.scrollLeft / el.clientWidth));
          }}
          className={`flex aspect-(--frame) snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] ${
            wide ? "lg:aspect-[3/2]" : "md:aspect-(--roomy)"
          }`}
          style={{ "--frame": frame, "--roomy": Math.max(1, frame) } as React.CSSProperties}
        >
          {photos.map((photo, i) => {
            if (photo.video) return <Video key={photo.url} photo={photo} label={`${alt}, video`} />;
            // Photos fill the frame when that trims little, and otherwise show whole.
            const ratio = ratioOf(photo);
            const trims = Math.max(ratio / frame, frame / ratio) > 1.35;
            const screen = wide ? 1.5 : Math.max(1, frame);
            const trimsWide = Math.max(ratio / screen, screen / ratio) > 1.35;
            return (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={photo.url}
                src={photo.url}
                alt={photos.length > 1 ? `${alt}, ${i + 1} of ${photos.length}` : alt}
                loading="lazy"
                decoding="async"
                width={photo.width ?? undefined}
                height={photo.height ?? undefined}
                className={`size-full shrink-0 snap-start ${trims ? "object-contain" : "object-cover"} ${
                  wide
                    ? trimsWide ? "lg:object-contain" : "lg:object-cover"
                    : trimsWide ? "md:object-contain" : "md:object-cover"
                }`}
              />
            );
          })}
        </div>
        {index > 0 ? <Arrow side="left" onClick={() => go(-1)} /> : null}
        {index < photos.length - 1 ? <Arrow side="right" onClick={() => go(1)} /> : null}
      </div>
      {photos.length > 1 ? (
        <div aria-hidden="true" className="mt-0.5 flex h-0.5 gap-0.5">
          {photos.map((photo, i) => (
            <span
              key={photo.url}
              className={`flex-1 transition-colors duration-200 ${i === index ? "bg-ink" : "bg-line"}`}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

function Arrow({ side, onClick }: { side: "left" | "right"; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={side === "left" ? "Previous photo" : "Next photo"}
      className={`absolute top-1/2 hidden h-[52px] w-11 -translate-y-1/2 place-items-center bg-paper hover:bg-tab hover:text-on-tab pointer-fine:grid ${
        side === "left" ? "left-0" : "right-0"
      }`}
    >
      <Icon name={side} className="size-5" />
    </button>
  );
}

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/** Nothing downloads until you tap play. It pauses once you scroll or swipe past it. */
export function Video({ photo, label, className = "size-full" }: { photo: Photo; label: string; className?: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(false);
  const { url, seconds } = photo.video!;
  useEffect(() => {
    if (!started || !video.current) return;
    const watch = new IntersectionObserver(([entry]) => {
      if (entry.intersectionRatio < 0.4 && !document.fullscreenElement) video.current?.pause();
    }, { threshold: [0.4] });
    watch.observe(video.current);
    return () => watch.disconnect();
  }, [started]);
  return (
    <div className={`relative shrink-0 snap-start bg-[#1b2420] ${className}`}>
      <video
        ref={video}
        src={started ? url : undefined}
        poster={photo.url}
        controls={started}
        autoPlay={started}
        playsInline
        preload="none"
        aria-label={label}
        className="size-full object-contain"
      />
      {started ? null : (
        <button
          type="button"
          aria-label={`Play video, ${seconds} seconds`}
          onClick={() => setStarted(true)}
          className="group absolute inset-0 grid place-items-center"
        >
          <span className="grid size-16 place-items-center rounded-full bg-tab text-on-tab transition-transform duration-200 ease-out group-hover:scale-105 group-active:scale-95">
            <Icon name="play" className="ml-1 size-7" />
          </span>
          <span className="absolute bottom-0 right-0 bg-paper px-2 py-1 text-[12.5px] tabular-nums text-ink">{clock(seconds)}</span>
        </button>
      )}
    </div>
  );
}
