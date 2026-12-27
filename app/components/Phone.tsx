"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Avatar } from "@/app/components/Avatar";
import { Icon } from "@/app/components/Icon";
import { buzz } from "@/lib/haptics";
import { Line, ring, type LineState } from "@/lib/line";
import { announce, goLive, listen, type Caller } from "@/lib/live";
import { displayName } from "@/lib/people";
import { refreshPush } from "@/lib/push";
import { createClient } from "@/utils/supabase/client";

type Call = { id: string | null; boothId: string; who: Caller; state: "ringing you" | LineState };
const NO_ANSWER = 45_000;

/**
 * Keeps this browser connected, and holds the phone. It sits in the frame around
 * every page, so a call carries on while you look through your Drawer.
 */
export function Phone({ userId }: { userId: string }) {
  const [call, setCall] = useState<Call | null>(null);
  const [note, setNote] = useState<string>();
  const [muted, setMuted] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const line = useRef<Line>(null);
  const stopRing = useRef<() => void>(undefined);
  const current = useRef<{ id: string | null } | null>(null);
  const router = useRouter();
  const pathname = usePathname();

  const hush = () => {
    stopRing.current?.();
    stopRing.current = undefined;
  };
  const putDown = useCallback((message?: string) => {
    hush();
    line.current?.close();
    line.current = null;
    current.current = null;
    setCall(null);
    setMuted(false);
    setSeconds(0);
    setNote(message);
  }, []);

  /** Someone may be ringing already, for example if a notification opened the app. */
  const checkRinging = useCallback(async () => {
    if (current.current) return;
    const { data } = await createClient().rpc("ringing");
    const caller = (data as { id: string; booth_id: string; who: Caller }[] | null)?.[0];
    if (!caller || current.current) return;
    current.current = { id: caller.id };
    setNote(undefined);
    setCall({ id: caller.id, boothId: caller.booth_id, who: caller.who, state: "ringing you" });
    stopRing.current = ring(false);
  }, []);

  const dial = useCallback(
    async (boothId: string, who: Caller) => {
      if (current.current) return;
      const mine: { id: string | null } = { id: null };
      current.current = mine;
      setNote(undefined);
      setCall({ id: null, boothId, who, state: "waiting" });
      const supabase = createClient();
      const phone = new Line(supabase, true, (state) => setCall((now) => now && { ...now, state }));
      line.current = phone;
      try {
        await phone.openMic();
        if (current.current !== mine) return;
        const { data, error } = await supabase.rpc("start_call", { p_booth: boothId });
        if (error) throw new Error(error.code === "P0001" ? error.message : "The call didn't go through. Try again.");
        mine.id = data as string;
        if (current.current !== mine) {
          await supabase.rpc("end_call", { p_call: mine.id });
          return;
        }
        setCall((now) => now && { ...now, id: mine.id });
        stopRing.current = ring(true);
        await phone.connect(mine.id);
      } catch (caught) {
        if (current.current === mine) putDown((caught as Error).message);
      }
    },
    [putDown],
  );

  useEffect(() => {
    const stops = [
      goLive(userId),
      listen("ring", () => void checkRinging()),
      listen("sync", () => void checkRinging()),
      listen("dial", ({ booth_id, who }) => void dial(booth_id, who)),
      listen("hangup", ({ id }) => {
        if (current.current?.id === id) putDown("Call ended");
      }),
      // Picked up on another of your devices.
      listen("picked_up", ({ id }) => {
        if (current.current?.id === id && !line.current) putDown();
      }),
    ];
    void checkRinging();
    void refreshPush();
    return () => stops.forEach((stop) => stop());
  }, [userId, checkRinging, dial, putDown]);

  // Hang up properly if the whole app closes.
  useEffect(() => () => putDown(), [putDown]);

  const talking = call?.state === "talking";
  const waiting = call?.state === "waiting" || call?.state === "ringing you";
  const callId = call?.id ?? null;
  useEffect(() => {
    if (!talking) return;
    hush();
    const from = Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - from) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [talking]);
  useEffect(() => {
    if (!waiting || !callId) return;
    const timer = setTimeout(() => {
      void createClient().rpc("end_call", { p_call: callId }).then();
      putDown("No answer");
    }, NO_ANSWER);
    return () => clearTimeout(timer);
  }, [waiting, callId, putDown]);
  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setNote(undefined), 6000);
    return () => clearTimeout(timer);
  }, [note]);

  // Pages move down to make room, so the bar never covers a button.
  const busy = call !== null;
  useEffect(() => {
    document.documentElement.toggleAttribute("data-onphone", busy);
    return () => document.documentElement.removeAttribute("data-onphone");
  }, [busy]);

  async function answer() {
    if (!call?.id) return;
    const { id, boothId } = call;
    buzz("open");
    hush();
    const supabase = createClient();
    const phone = new Line(supabase, false, (state) => setCall((now) => now && { ...now, state }));
    line.current = phone;
    setCall({ ...call, state: "connecting" });
    try {
      await phone.openMic();
      if (line.current !== phone) return;
      const { error } = await supabase.rpc("answer_call", { p_call: id });
      if (error) throw new Error("They'd already hung up.");
      await phone.connect(id);
      if (pathname !== `/booth/${boothId}`) router.push(`/booth/${boothId}`);
    } catch (caught) {
      void supabase.rpc("end_call", { p_call: id }).then();
      putDown((caught as Error).message);
    }
  }

  function hangUp() {
    buzz();
    const id = call?.id;
    putDown();
    if (id) void createClient().rpc("end_call", { p_call: id }).then(() => announce("sync", null));
  }

  if (!call) {
    return note ? (
      <p role="status" className="phone px-4 py-3.5">
        {note}
      </p>
    ) : null;
  }
  const status = {
    "ringing you": "is calling",
    waiting: call.id ? "Ringing…" : "Calling…",
    connecting: "Connecting…",
    talking: `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`,
    lost: "Your networks can't reach each other",
  }[call.state];
  const round = "grid size-12 shrink-0 place-items-center rounded-full";
  return (
    <section aria-label="Voice call" className="phone flex items-center gap-3 px-3 py-2.5">
      <Avatar person={call.who} size="md" />
      <div className="min-w-0 flex-1 leading-snug">
        <p className="truncate font-medium">{displayName(call.who)}</p>
        <p role={talking ? "timer" : "status"} className="tabular-nums text-white/75">
          {status}
        </p>
      </div>
      {call.state === "ringing you" ? (
        <button type="button" aria-label="Answer" onClick={() => void answer()} className={`${round} bg-tab text-on-tab`}>
          <Icon name="phone" />
        </button>
      ) : (
        <button
          type="button"
          aria-pressed={muted}
          aria-label="Mute yourself"
          onClick={() => {
            buzz();
            line.current?.mute(!muted);
            setMuted(!muted);
          }}
          className={`${round} ${muted ? "bg-white text-black" : "bg-white/15"}`}
        >
          <Icon name={muted ? "quiet" : "mic"} />
        </button>
      )}
      <button type="button" aria-label={call.state === "ringing you" ? "Decline" : "Hang up"} onClick={hangUp} className={`${round} bg-[#c9372a] text-white`}>
        <Icon name="phone" className="size-[23px] rotate-[135deg]" />
      </button>
    </section>
  );
}
