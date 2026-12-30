"use client";

import { useEffect, useRef, useState } from "react";
import { buzz } from "@/lib/haptics";
import type { ReadyPhoto } from "@/lib/photos";

const SHOTS = 4;
const W = 480;
const H = 360;
const EDGE = 26;
const FOOT = 84;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Fills the frame from the middle of the picture, mirrored the way you saw it. */
function grab(video: HTMLVideoElement, to: CanvasRenderingContext2D, y: number) {
  const scale = Math.max(W / video.videoWidth, H / video.videoHeight);
  const [w, h] = [W / scale, H / scale];
  to.save();
  to.translate(EDGE + W, y);
  to.scale(-1, 1);
  to.drawImage(video, (video.videoWidth - w) / 2, (video.videoHeight - h) / 2, w, h, 0, 0, W, H);
  to.restore();
}

/** Four photos, three seconds apart, on one strip. Like the real thing, no retakes of just one. */
export function PhotoStrip({ onDone }: { onDone: (strip: ReadyPhoto) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const alive = useRef(true);
  const [problem, setProblem] = useState<string>();
  const [ready, setReady] = useState(false);
  const [count, setCount] = useState<number | null>(null);
  const [taken, setTaken] = useState(0);
  const [flash, setFlash] = useState(false);
  const [strip, setStrip] = useState<(ReadyPhoto & { preview: string }) | null>(null);

  useEffect(() => {
    let stream: MediaStream | undefined;
    alive.current = true;
    async function open() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 1280 } } });
      } catch {
        return setProblem("Allow Catalogs to use the camera in your settings, then try again.");
      }
      if (!alive.current || !video.current) return stream.getTracks().forEach((track) => track.stop());
      video.current.srcObject = stream;
      await video.current.play().catch(() => {});
      setReady(true);
    }
    void open();
    return () => {
      alive.current = false;
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  async function start() {
    const canvas = document.createElement("canvas");
    canvas.width = W + EDGE * 2;
    canvas.height = EDGE + SHOTS * (H + EDGE) + FOOT - EDGE;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    for (let shot = 0; shot < SHOTS; shot++) {
      for (let left = 3; left > 0; left--) {
        setCount(left);
        await wait(800);
        if (!alive.current || !video.current) return;
      }
      setCount(null);
      setFlash(true);
      buzz();
      grab(video.current!, context, EDGE + shot * (H + EDGE));
      setTaken(shot + 1);
      await wait(180);
      setFlash(false);
      await wait(350);
      if (!alive.current) return;
    }
    // The footer: today's date on a tab in your color.
    const style = getComputedStyle(document.documentElement);
    context.fillStyle = style.getPropertyValue("--tab");
    context.fillRect(EDGE, canvas.height - FOOT + 18, W, 44);
    context.fillStyle = "#1b2420";
    context.font = `500 24px ${getComputedStyle(document.body).fontFamily}`;
    context.textBaseline = "middle";
    context.textAlign = "center";
    context.fillText(
      new Intl.DateTimeFormat(undefined, { dateStyle: "long" }).format(new Date()),
      canvas.width / 2,
      canvas.height - FOOT + 41,
    );
    canvas.toBlob(
      (blob) => {
        if (!blob || !alive.current) return;
        setStrip({ blob, width: canvas.width, height: canvas.height, preview: URL.createObjectURL(blob) });
      },
      "image/jpeg",
      0.86,
    );
  }

  if (problem) return <p className="px-3 py-6">{problem}</p>;
  if (strip) {
    return (
      <div className="flex min-h-0 flex-col items-center gap-3 overflow-y-auto bg-wash px-3 py-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={strip.preview} alt="Your photo strip" className="strip-out h-[52dvh] w-auto" />
        <div className="flex gap-2">
          <button type="button" className="btn btn-main" onClick={() => onDone(strip)}>
            Send strip
          </button>
          <button
            type="button"
            className="btn btn-quiet"
            onClick={() => {
              URL.revokeObjectURL(strip.preview);
              setStrip(null);
              setTaken(0);
              setReady(false);
              // The camera view was put away with the preview, so hook it up again.
              requestAnimationFrame(() => void reopen());
            }}
          >
            Again
          </button>
        </div>
      </div>
    );
  }

  async function reopen() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 1280 } } });
      if (!alive.current || !video.current) return stream.getTracks().forEach((track) => track.stop());
      video.current.srcObject = stream;
      await video.current.play().catch(() => {});
      setReady(true);
    } catch {
      setProblem("The camera didn't come back. Close this and try again.");
    }
  }

  const busy = count !== null || taken > 0;
  return (
    <div>
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-ink">
        <video ref={video} playsInline muted className="size-full -scale-x-100 object-cover" />
        {count !== null ? (
          <span role="timer" className="absolute inset-0 grid place-items-center text-[120px] font-light text-white [text-shadow:0_2px_16px_rgb(0_0_0/.5)]">
            {count}
          </span>
        ) : null}
        <span className={`absolute inset-0 bg-white transition-opacity duration-150 ${flash ? "opacity-90" : "opacity-0"}`} />
      </div>
      <div className="flex min-h-16 items-center justify-between gap-3 px-3">
        {busy ? (
          <p role="status">
            {taken < SHOTS ? `Photo ${taken + 1} of ${SHOTS}. Hold that face.` : "Printing…"}
          </p>
        ) : (
          <>
            <p className="text-muted">Four photos, a few seconds apart.</p>
            <button type="button" disabled={!ready} className="btn btn-main" onClick={() => void start()}>
              Start
            </button>
          </>
        )}
      </div>
    </div>
  );
}
