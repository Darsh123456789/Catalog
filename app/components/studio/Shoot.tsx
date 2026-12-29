"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "@/app/components/Icon";
import { AdjustTool, FilterTool, shapes } from "@/app/components/studio/LookTools";
import { Chips, clock, Slide, Strip, Tools, type Tool } from "@/app/components/studio/Parts";
import { buzz } from "@/lib/haptics";
import { lengthOf, type Clip, type Edit, type Source } from "@/lib/studio/edit";
import { measure } from "@/lib/studio/make";
import { finishedSize, Painter } from "@/lib/studio/paint";
import { MAX_VIDEO_SECONDS } from "@/lib/video";

const RECORDINGS = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4", "video/webm;codecs=vp8,opus", "video/webm"];
const names = { filter: "Filters", adjust: "Adjust", zoom: "Zoom", shape: "Shape", timer: "Timer" };
type Name = keyof typeof names;

const WHY: Record<string, string> = {
  NotAllowedError: "Catalogs can't use your camera. Allow it in your browser's settings for this site, then try again.",
  NotFoundError: "There's no camera on this device.",
  NotReadableError: "Something else is using your camera. Close it and try again.",
};

/** The camera. Nearly all of the screen is what it sees. */
export function Shoot({
  videos,
  edit,
  change,
  clips,
  setClips,
  onShot,
  onFiles,
  onClose,
}: {
  videos: boolean;
  edit: Edit;
  change: (next: Partial<Edit>) => void;
  clips: Clip[];
  setClips: (clips: Clip[]) => void;
  onShot: (source: Source, edit: Partial<Edit>) => void;
  onFiles: () => void;
  onClose: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream>(null);
  const recorder = useRef<MediaRecorder>(null);
  const [mode, setMode] = useState<"photo" | "video">(clips.length ? "video" : "photo");
  const [facing, setFacing] = useState<"user" | "environment">("environment");
  const [state, setState] = useState<"opening" | "ready" | "failed">("opening");
  const [problem, setProblem] = useState<string>();
  const [round, setRound] = useState(0);
  const [mirror, setMirror] = useState(true);
  const [front, setFront] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [grid, setGrid] = useState(false);
  const [light, setLight] = useState(false);
  const [wait, setWait] = useState(0);
  const [counting, setCounting] = useState(0);
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [tool, setTool] = useState<Name | null>(null);
  const [leaving, setLeaving] = useState(false);
  const flipped = front && mirror;
  const filmed = lengthOf(clips);
  // What the drawing loop reads, so it never has to restart.
  const live = useRef({ edit, zoom, flipped });
  useEffect(() => {
    live.current = { edit, zoom, flipped };
  });

  const wantsSound = mode === "video";
  useEffect(() => {
    let gone = false;
    let mine: MediaStream | null = null;
    async function open() {
      const picture = { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1080 } };
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new DOMException("", "NotFoundError");
        try {
          mine = await navigator.mediaDevices.getUserMedia({ video: picture, audio: wantsSound ? { echoCancellation: false } : false });
        } catch (caught) {
          if (!wantsSound) throw caught;
          // A camera without a microphone still films.
          mine = await navigator.mediaDevices.getUserMedia({ video: picture });
          if (!gone) setProblem("Your microphone is off, so this will have no sound.");
        }
        if (gone) return mine.getTracks().forEach((track) => track.stop());
        stream.current = mine;
        const track = mine.getVideoTracks()[0];
        const side = track.getSettings().facingMode;
        // Laptops don't say which way their camera faces. It's at you.
        setFront(side ? side === "user" : facing === "user" || !matchMedia("(pointer: coarse)").matches);
        // Taken away by a call or another app. Starts again by itself.
        track.addEventListener("ended", () => {
          if (gone) return;
          setState("opening");
          setRound((n) => n + 1);
        });
        if (video.current) {
          video.current.srcObject = mine;
          await video.current.play().catch(() => {});
        }
        if (!gone) setState("ready");
      } catch (caught) {
        if (gone) return;
        setProblem(WHY[(caught as DOMException).name] ?? "Your camera didn't open. Try again.");
        setState("failed");
      }
    }
    void open();
    return () => {
      gone = true;
      if (recorder.current?.state === "recording") recorder.current.stop();
      mine?.getTracks().forEach((track) => track.stop());
      stream.current = null;
    };
  }, [facing, wantsSound, round]);

  // Draws what the camera sees, with the filter already on it.
  useEffect(() => {
    const painter = new Painter();
    let frame = 0;
    const draw = () => {
      frame = requestAnimationFrame(draw);
      const from = video.current;
      const to = canvas.current;
      if (!from?.videoWidth || !to || from.readyState < 2) return;
      const now = live.current;
      const size = finishedSize({ width: from.videoWidth, height: from.videoHeight }, now.edit, { short: 720 });
      if (to.width !== size.width || to.height !== size.height) Object.assign(to, size);
      painter.paint(to, from, now.edit, performance.now() / 1000, { zoom: now.zoom, mirror: now.flipped });
    };
    draw();
    return () => {
      cancelAnimationFrame(frame);
      painter.close();
    };
  }, []);

  // The phone's own light, when there is one.
  useEffect(() => {
    const track = stream.current?.getVideoTracks()[0];
    const can = track?.getCapabilities?.() as { torch?: boolean } | undefined;
    if (state === "ready" && can?.torch) {
      void track!.applyConstraints({ advanced: [{ torch: light } as MediaTrackConstraintSet] }).catch(() => {});
    }
  }, [light, state, facing, mode]);

  const finish = useCallback(
    (all: Clip[]) => onShot({ kind: "video", clips: all }, { from: 0, to: lengthOf(all), cover: 0 }),
    [onShot],
  );

  const taking = useRef(false);
  async function take() {
    const from = video.current;
    // A second tap before the first photo is ready does nothing.
    if (!from?.videoWidth || taking.current) return;
    taking.current = true;
    buzz("sent");
    const whole = document.createElement("canvas");
    whole.width = from.videoWidth;
    whole.height = from.videoHeight;
    whole.getContext("2d")!.drawImage(from, 0, 0);
    const blob = await new Promise<Blob | null>((resolve) => whole.toBlob(resolve, "image/jpeg", 0.95));
    if (blob) onShot({ kind: "photo", blob }, { zoom, mirror: flipped });
    else setProblem("That didn't work. Try again.");
    taking.current = false;
  }

  function film() {
    if (!stream.current || recorder.current) return;
    if (typeof MediaRecorder === "undefined") return setProblem("This browser can't film. Updating it usually helps.");
    buzz("open");
    setProblem(undefined);
    setTool(null);
    const mimeType = RECORDINGS.find((type) => MediaRecorder.isTypeSupported(type));
    const tape = new MediaRecorder(stream.current, { ...(mimeType && { mimeType }), videoBitsPerSecond: 7_000_000 });
    const parts: Blob[] = [];
    const how = { zoom, mirror: flipped };
    tape.ondataavailable = (event) => event.data.size && parts.push(event.data);
    tape.onstop = async () => {
      setRecording(false);
      recorder.current = null;
      const blob = new Blob(parts, { type: tape.mimeType });
      const seconds = await measure(blob).catch(() => 0);
      if (seconds < 0.3) return setProblem("That was too short. Hold on a little longer.");
      const all = [...clips, { blob, seconds, ...how }];
      setClips(all);
      setElapsed(0);
      if (lengthOf(all) >= MAX_VIDEO_SECONDS - 0.5) finish(all);
    };
    try {
      tape.start();
    } catch {
      return setProblem("The camera wasn't ready. Try again.");
    }
    recorder.current = tape;
    setElapsed(0);
    setRecording(true);
  }

  // Counts while filming, and stops at the limit.
  useEffect(() => {
    if (!recording) return;
    const began = performance.now();
    const timer = setInterval(() => {
      const seconds = (performance.now() - began) / 1000;
      setElapsed(seconds);
      if (filmed + seconds >= MAX_VIDEO_SECONDS && recorder.current?.state === "recording") recorder.current.stop();
    }, 100);
    return () => clearInterval(timer);
  }, [recording, filmed]);

  const act = mode === "photo" ? take : film;
  const latest = useRef(act);
  useEffect(() => {
    latest.current = act;
  });
  useEffect(() => {
    if (!counting) return;
    const timer = setTimeout(() => {
      setCounting(counting - 1);
      if (counting === 1) void latest.current();
      else buzz();
    }, 1000);
    return () => clearTimeout(timer);
  }, [counting]);

  function press() {
    if (recording) return recorder.current?.stop();
    if (counting) return setCounting(0);
    if (state !== "ready") return;
    if (wait) setCounting(wait);
    else void act();
  }

  // Two fingers zoom.
  const fingers = useRef(new Map<number, [number, number]>());
  const pinch = useRef<{ apart: number; zoom: number } | null>(null);
  const apart = () => {
    const [a, b] = [...fingers.current.values()];
    return a && b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : 0;
  };

  const tools: Tool[] = [
    { id: "filter", label: "Filters", icon: "effects" },
    { id: "adjust", label: "Adjust", icon: "settings" },
    { id: "shape", label: "Shape", icon: "crop" },
    { id: "zoom", label: "Zoom", icon: "search" },
    { id: "timer", label: "Timer", icon: "timer" },
    { id: "light", label: "Light", icon: "light", on: light, run: () => setLight(!light) },
    { id: "grid", label: "Grid", icon: "grid", on: grid, run: () => setGrid(!grid) },
    ...(front ? [{ id: "mirror", label: "Mirror", icon: "flip" as const, on: mirror, run: () => setMirror(!mirror) }] : []),
  ];
  const round_ = "grid size-12 place-items-center rounded-full bg-black/40 text-white hover:bg-black/60 disabled:opacity-40";
  const busy = recording || counting > 0;
  return (
    <div className="flex h-full flex-col">
      <div
        className={`absolute inset-0 touch-none ${light && front ? "bg-white p-5" : ""}`}
        onPointerDown={(event) => {
          fingers.current.set(event.pointerId, [event.clientX, event.clientY]);
          if (fingers.current.size === 2) pinch.current = { apart: apart(), zoom };
        }}
        onPointerMove={(event) => {
          if (!fingers.current.has(event.pointerId)) return;
          fingers.current.set(event.pointerId, [event.clientX, event.clientY]);
          if (pinch.current && fingers.current.size === 2 && !recording) {
            setZoom(Math.min(5, Math.max(1, (pinch.current.zoom * apart()) / pinch.current.apart)));
          }
        }}
        onPointerUp={(event) => {
          fingers.current.delete(event.pointerId);
          pinch.current = null;
        }}
        onPointerCancel={(event) => {
          fingers.current.delete(event.pointerId);
          pinch.current = null;
        }}
      >
        <canvas ref={canvas} width={2} height={2} role="img" aria-label="What your camera sees" className="size-full object-contain" />
        <video ref={video} muted playsInline aria-hidden="true" className="pointer-events-none absolute size-px opacity-0" />
        {grid ? (
          <span aria-hidden="true" className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
            {Array.from({ length: 9 }, (_, i) => (
              <span key={i} className={`border-white/45 ${i % 3 < 2 ? "border-r" : ""} ${i < 6 ? "border-b" : ""}`} />
            ))}
          </span>
        ) : null}
      </div>

      <button type="button" aria-label="Close the camera" onClick={() => (clips.length && !leaving ? setLeaving(true) : onClose())} className="absolute left-0 top-0 z-20 mt-[env(safe-area-inset-top)] grid size-12 place-items-center bg-black/40 hover:bg-black/60">
        <Icon name="close" />
      </button>
      {busy ? null : <Tools tools={tools} chosen={tool} onPick={(id) => setTool(id as Name)} below={176} />}

      {mode === "video" && (recording || clips.length) ? (
        <div className="pointer-events-none absolute inset-x-14 top-[env(safe-area-inset-top)] flex h-12 flex-col items-center justify-center gap-1.5">
          <span role="timer" className="bg-black/45 px-2 text-[13px] tabular-nums">
            {clock(filmed + elapsed)} of {clock(MAX_VIDEO_SECONDS)}
          </span>
          <span aria-hidden="true" className="flex h-1 w-full max-w-60 gap-0.5 bg-white/25">
            {[...clips.map((clip) => clip.seconds), ...(recording ? [elapsed] : [])].map((seconds, i) => (
              <span key={i} className="bg-tab" style={{ width: `${(seconds / MAX_VIDEO_SECONDS) * 100}%` }} />
            ))}
          </span>
        </div>
      ) : null}
      {counting ? (
        <span role="status" key={counting} className="count-in pointer-events-none absolute inset-0 grid place-items-center text-[140px] font-light">
          {counting}
        </span>
      ) : null}

      <div className="stage-bottom flex flex-col !p-0">
        {leaving ? (
          <div role="alertdialog" aria-label="Throw away what you filmed?" className="mx-3 mb-3 bg-paper p-3 text-ink">
            <p className="mb-3">Throw away what you filmed?</p>
            <div className="flex gap-2">
              <button type="button" className="btn bg-alert text-paper" onClick={onClose}>
                Throw it away
              </button>
              <button type="button" className="btn btn-quiet" onClick={() => setLeaving(false)}>
                Keep filming
              </button>
            </div>
          </div>
        ) : null}
        {problem ? (
          <div role="alert" className="mx-3 mb-3 flex items-center gap-3 bg-paper p-3 text-ink">
            <span className="flex-1">{problem}</span>
            {state === "failed" ? (
              <button
                type="button"
                className="btn btn-main shrink-0"
                onClick={() => {
                  setProblem(undefined);
                  setState("opening");
                  setRound((n) => n + 1);
                }}
              >
                Try again
              </button>
            ) : (
              <button type="button" aria-label="Dismiss" onClick={() => setProblem(undefined)} className="grid size-11 shrink-0 place-items-center">
                <Icon name="close" className="size-4" />
              </button>
            )}
          </div>
        ) : null}
        {tool && !busy ? (
          <Strip label={names[tool]} onDone={() => setTool(null)}>
            {tool === "filter" ? (
              <FilterTool edit={edit} change={change} picture={() => (video.current && video.current.readyState >= 2 ? video.current : null)} />
            ) : tool === "adjust" ? (
              <AdjustTool edit={edit} change={change} />
            ) : tool === "zoom" ? (
              <Slide label="Zoom" min={1} max={5} value={zoom} show={(n) => `${n.toFixed(1)}x`} onChange={setZoom} />
            ) : tool === "shape" ? (
              <Chips label="Shape" options={shapes} value={edit.shape} onPick={(shape) => change({ shape })} />
            ) : (
              <Chips label="Timer" options={[["0", "Off"], ["3", "3 seconds"], ["10", "10 seconds"]] as const} value={String(wait) as "0" | "3" | "10"} onPick={(value) => setWait(Number(value))} />
            )}
          </Strip>
        ) : null}
        <div className={`px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3 ${tool && !busy ? "bg-[#101513]" : ""}`}>
          {videos && !busy ? (
            <div role="group" aria-label="What to take" className="mb-2 flex justify-center gap-2">
              {(["photo", "video"] as const).map((id) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={mode === id}
                  disabled={id === "photo" && clips.length > 0}
                  onClick={() => {
                    if (id === mode) return;
                    // The camera starts again with or without sound.
                    setState("opening");
                    setMode(id);
                    setProblem(undefined);
                  }}
                  className={`h-9 px-3 disabled:opacity-40 ${mode === id ? "bg-tab font-medium text-on-tab" : "text-white"}`}
                >
                  {id === "photo" ? "Photo" : "Video"}
                </button>
              ))}
            </div>
          ) : null}
          <div className="mx-auto grid max-w-md grid-cols-3 items-center">
            <div className="justify-self-start">
              {clips.length && !busy ? (
                <button type="button" onClick={() => setClips(clips.slice(0, -1))} className="h-11 bg-black/40 px-3 hover:bg-black/60">
                  Undo clip
                </button>
              ) : (
                <button type="button" aria-label="Choose from your phone" title="Choose from your phone" disabled={busy} onClick={onFiles} className={round_}>
                  <Icon name="photo" />
                </button>
              )}
            </div>
            <button
              type="button"
              aria-label={recording ? "Stop filming" : counting ? "Stop the timer" : mode === "photo" ? "Take a photo" : clips.length ? "Film another clip" : "Start filming"}
              disabled={state !== "ready"}
              onClick={press}
              className="grid size-[76px] place-items-center justify-self-center rounded-full border-4 border-white transition-transform active:scale-95 disabled:opacity-40"
            >
              <span className={`transition-all duration-200 ${recording || counting ? "size-7 bg-tab" : `size-[60px] rounded-full ${mode === "video" ? "bg-tab" : "bg-white"}`}`} />
            </button>
            <div className="justify-self-end">
              {clips.length && !busy ? (
                <button type="button" onClick={() => finish(clips)} className="btn btn-main">
                  Next
                </button>
              ) : (
                <button type="button" aria-label="Switch cameras" title="Switch cameras" disabled={busy || state !== "ready"} onClick={() => {
                    setState("opening");
                    setFacing(facing === "user" ? "environment" : "user");
                  }} className={round_}>
                  <Icon name="flip" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
