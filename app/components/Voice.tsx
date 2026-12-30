"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/app/components/Icon";
import { buzz } from "@/lib/haptics";

export const MAX_SECONDS = 120;
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

// AAC plays everywhere. Opus is the fallback where a browser can't record AAC.
const TYPES = ["audio/mp4;codecs=mp4a.40.2", "audio/webm;codecs=opus", "audio/mp4", "audio/ogg"];

/** Starts recording as soon as it appears. */
export function VoiceRecorder({
  onSend,
  onCancel,
}: {
  onSend: (voice: { blob: Blob; seconds: number }) => void;
  onCancel: (problem?: string) => void;
}) {
  const [seconds, setSeconds] = useState(0);
  const recorder = useRef<MediaRecorder>(undefined);
  const chunks = useRef<Blob[]>([]);
  const started = useRef(0);
  const finish = useRef({ onSend, onCancel });
  useEffect(() => {
    finish.current = { onSend, onCancel };
  });

  useEffect(() => {
    let stopped = false;
    let mic: MediaStream | undefined;
    let timer: ReturnType<typeof setInterval> | undefined;
    const type = typeof MediaRecorder === "undefined" ? undefined : TYPES.find((t) => MediaRecorder.isTypeSupported(t));
    async function begin() {
      if (!type) return finish.current.onCancel("This device can't record voice notes.");
      try {
        mic = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch {
        return finish.current.onCancel("Allow Catalogs to use the microphone in your settings, then try again.");
      }
      if (stopped) return mic.getTracks().forEach((track) => track.stop());
      const record = new MediaRecorder(mic, { mimeType: type, audioBitsPerSecond: 48_000 });
      chunks.current = [];
      record.ondataavailable = (event) => chunks.current.push(event.data);
      record.start();
      started.current = performance.now();
      recorder.current = record;
      timer = setInterval(() => {
        const passed = (performance.now() - started.current) / 1000;
        setSeconds(passed);
        if (passed >= MAX_SECONDS) send();
      }, 200);
    }
    void begin();
    return () => {
      stopped = true;
      clearInterval(timer);
      if (recorder.current?.state === "recording") recorder.current.stop();
      mic?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  function send() {
    const record = recorder.current;
    if (!record || record.state !== "recording") return;
    const length = Math.min(MAX_SECONDS, Math.max(1, Math.round((performance.now() - started.current) / 1000)));
    record.onstop = () =>
      finish.current.onSend({
        blob: new Blob(chunks.current, { type: record.mimeType.split(";")[0] }),
        seconds: length,
      });
    record.stop();
  }

  return (
    <div className="flex h-12 items-center gap-3 px-2">
      <button type="button" aria-label="Throw it away" onClick={() => onCancel()} className="grid size-11 place-items-center hover:bg-wash">
        <Icon name="close" className="size-5" />
      </button>
      <span className="size-2.5 animate-pulse rounded-full bg-alert" />
      <span role="timer" className="flex-1 tabular-nums">
        Recording {clock(seconds)}
      </span>
      <button
        type="button"
        onClick={() => {
          buzz("sent");
          send();
        }}
        className="btn btn-main"
      >
        Send
      </button>
    </div>
  );
}

export function VoicePlayer({ url, seconds }: { url: string; seconds: number }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  return (
    <div className="flex w-52 items-center gap-2">
      <button
        type="button"
        aria-label={playing ? "Pause" : `Play voice note, ${seconds} seconds`}
        onClick={() => {
          if (playing) audio.current?.pause();
          else void audio.current?.play().catch(() => setPlaying(false));
        }}
        className="-ml-2 grid size-11 shrink-0 place-items-center"
      >
        <Icon name={playing ? "pause" : "play"} className="size-6" />
      </button>
      <span className="h-[5px] flex-1 bg-current/20">
        <span className="block h-full bg-current" style={{ width: `${Math.min(100, (at / seconds) * 100)}%` }} />
      </span>
      <span className="tabular-nums">{clock(at || seconds)}</span>
      <audio
        ref={audio}
        src={url}
        preload="none"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onTimeUpdate={(event) => setAt(event.currentTarget.currentTime)}
        onEnded={() => {
          setPlaying(false);
          setAt(0);
        }}
      />
    </div>
  );
}
