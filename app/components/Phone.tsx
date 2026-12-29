"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { Avatar } from "@/app/components/Avatar";
import { Icon } from "@/app/components/Icon";
import { ask, shell } from "@/lib/app";
import { buzz } from "@/lib/haptics";
import { CallStage } from "@/app/components/CallStage";
import type { LensName } from "@/lib/lens";
import { Line, NO_PICTURE, ring, type LineState, type Picture } from "@/lib/line";
import { announce, goLive, listen, type Caller } from "@/lib/live";
import { displayName } from "@/lib/people";
import { phoneRings, refreshPush, savePhone } from "@/lib/push";
import { createClient } from "@/utils/supabase/client";

type Call = { id: string | null; boothId: string; who: Caller; state: "ringing you" | LineState; video: boolean };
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
  const [picture, setPicture] = useState<Picture>(NO_PICTURE);
  const [lens, setLens] = useState<LensName>("none");
  const [small, setSmall] = useState(false);
  const [problem, setProblem] = useState<string>();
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
    setPicture(NO_PICTURE);
    setLens("none");
    setSmall(false);
    setProblem(undefined);
    setNote(message);
  }, []);

  /** Someone may be ringing already, for example if a notification opened the app. */
  const checkRinging = useCallback(async () => {
    if (current.current) return null;
    const { data } = await createClient().rpc("ringing");
    const caller = (data as { id: string; booth_id: string; who: Caller; video: boolean }[] | null)?.[0];
    if (!caller || current.current) return null;
    current.current = { id: caller.id };
    setNote(undefined);
    const ringing: Call = { id: caller.id, boothId: caller.booth_id, who: caller.who, state: "ringing you", video: caller.video };
    setCall(ringing);
    if (!phoneRings()) stopRing.current = ring(false);
    return ringing;
  }, []);

  const dial = useCallback(
    async (boothId: string, who: Caller, video: boolean) => {
      if (current.current) return;
      const mine: { id: string | null } = { id: null };
      current.current = mine;
      setNote(undefined);
      setCall({ id: null, boothId, who, state: "waiting", video });
      const supabase = createClient();
      const phone = new Line(supabase, true, (state) => setCall((now) => now && { ...now, state }), setPicture);
      line.current = phone;
      try {
        await phone.openMic();
        // Without a camera it's still a call.
        if (video) await phone.cameraOn().catch((caught: Error) => setProblem(caught.message));
        if (current.current !== mine) return;
        const { data, error } = await supabase.rpc("start_call", { p_booth: boothId, p_video: video });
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
      listen("dial", ({ booth_id, who, video }) => void dial(booth_id, who, video)),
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
  const watching = Boolean(picture.myCamera || picture.myScreen || picture.theirCamera || picture.theirScreen);
  const staged = watching && !small;
  const busy = call !== null && !staged;
  useEffect(() => {
    document.documentElement.toggleAttribute("data-onphone", busy);
    return () => document.documentElement.removeAttribute("data-onphone");
  }, [busy]);

  async function answer(video: boolean, ringing = call) {
    if (!ringing?.id || line.current) return;
    const { id, boothId } = ringing;
    buzz("open");
    hush();
    const supabase = createClient();
    const phone = new Line(supabase, false, (state) => setCall((now) => now && { ...now, state }), setPicture);
    line.current = phone;
    setCall({ ...ringing, state: "connecting" });
    try {
      // The phone's own call screen can hold on to the microphone for a moment after you answer.
      await phone.openMic().catch(async (caught) => {
        if (!shell()) throw caught;
        await new Promise((resolve) => setTimeout(resolve, 1000));
        await phone.openMic();
      });
      if (video) await phone.cameraOn().catch((caught: Error) => setProblem(caught.message));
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

  // The phone's own call screen, in the apps. It knows a call by the same id as here.
  const pressed = useEffectEvent(async (did: { action: string; id: string; video?: boolean; muted?: boolean }) => {
    if (did.action === "answer") {
      const ringing = call?.id === did.id ? call : await checkRinging();
      if (ringing?.id === did.id) await answer(Boolean(did.video), ringing);
      else void ask("CatalogsPhone", "callEnded", { id: did.id });
    } else if (did.action === "mute") {
      line.current?.mute(Boolean(did.muted));
      setMuted(Boolean(did.muted));
    } else if (call?.id === did.id) hangUp();
    else void createClient().rpc("end_call", { p_call: did.id }).then();
  });
  useEffect(() => {
    // The app keeps these until someone is signed in to hear them.
    const app = shell();
    if (!app) return;
    const heard = [
      app.addListener("CatalogsPhone", "call", pressed),
      // A tapped notification or link, or a shortcut on the app's icon.
      app.addListener("CatalogsPhone", "open", ({ url }: { url: string }) => {
        if (/^\/(?!\/)/.test(url)) router.push(url);
      }),
      app.addListener("CatalogsPhone", "token", (phone: Parameters<typeof savePhone>[0]) => {
        void savePhone(phone).catch(() => {});
      }),
      app.addListener("CatalogsShare", "arrived", () => {
        if (location.pathname !== "/create") router.push("/create");
      }),
    ];
    return () => heard.forEach((one) => void one.remove());
  }, [router]);
  const state = call?.state;
  useEffect(() => {
    if (!callId) return;
    return () => void ask("CatalogsPhone", "callEnded", { id: callId });
  }, [callId]);
  const told = useRef<string>(null);
  const begun = useEffectEvent(() => {
    if (!call?.id || state === "ringing you" || told.current === call.id) return;
    told.current = call.id;
    void ask("CatalogsPhone", "callStarted", {
      id: call.id,
      boothId: call.boothId,
      name: displayName(call.who),
      photo: call.who.avatar_url ?? "",
      video: call.video,
      outgoing: state === "waiting",
    });
  });
  useEffect(() => begun(), [callId, state]);
  useEffect(() => {
    if (talking && callId) void ask("CatalogsPhone", "callConnected", { id: callId });
  }, [talking, callId]);

  if (!call) {
    return note ? (
      <p role="status" className="phone px-4 py-3.5">
        {note}
      </p>
    ) : null;
  }
  const status = {
    "ringing you": call.video ? "Video call" : "Voice call",
    waiting: call.id ? "Ringing…" : "Calling…",
    connecting: "Connecting…",
    talking: `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`,
    lost: "Your networks can't reach each other",
  }[call.state];
  const toggleMute = () => {
    buzz();
    line.current?.mute(!muted);
    setMuted(!muted);
  };
  const toggleCamera = () => {
    buzz();
    setProblem(undefined);
    setSmall(false);
    const phone = line.current;
    if (!phone) return;
    (picture.myCamera ? phone.cameraOff() : phone.cameraOn()).catch((caught: Error) => setProblem(caught.message));
  };
  if (staged) {
    return (
      <CallStage
        who={call.who}
        status={status}
        talking={talking}
        picture={picture}
        muted={muted}
        lens={lens}
        problem={problem}
        onMute={toggleMute}
        onCamera={toggleCamera}
        onFlip={() => void line.current?.flip().catch((caught: Error) => setProblem(caught.message))}
        onLens={(name) => {
          buzz();
          setLens(name);
          void line.current?.wear(name);
        }}
        onScreen={() => void (picture.myScreen ? line.current?.screenOff() : line.current?.screenOn())}
        onSmall={() => setSmall(true)}
        onHangUp={hangUp}
      />
    );
  }
  const round = "grid size-12 shrink-0 place-items-center rounded-full";
  return (
    <section aria-label="Call" className="phone flex items-center gap-2.5 px-3 py-2.5">
      <Avatar person={call.who} size="md" />
      <div className="min-w-0 flex-1 leading-snug">
        <p className="truncate font-medium">{displayName(call.who)}</p>
        <p role={talking ? "timer" : "status"} className="tabular-nums text-white/75">
          {problem ?? status}
        </p>
      </div>
      {call.state === "ringing you" ? (
        <>
          <button type="button" aria-label="Answer" onClick={() => void answer(false)} className={`${round} bg-tab text-on-tab`}>
            <Icon name="phone" />
          </button>
          {call.video ? (
            <button type="button" aria-label="Answer with your camera on" onClick={() => void answer(true)} className={`${round} bg-tab text-on-tab`}>
              <Icon name="video" />
            </button>
          ) : null}
        </>
      ) : (
        <>
          <button
            type="button"
            aria-label={watching ? "Show the video" : "Turn your camera on"}
            onClick={watching ? () => setSmall(false) : toggleCamera}
            className={`${round} bg-white/15`}
          >
            <Icon name="video" />
          </button>
        <button
          type="button"
          aria-pressed={muted}
          aria-label="Mute yourself"
          onClick={toggleMute}
          className={`${round} ${muted ? "bg-white text-black" : "bg-white/15"}`}
        >
          <Icon name={muted ? "quiet" : "mic"} />
        </button>
        </>
      )}
      <button type="button" aria-label={call.state === "ringing you" ? "Decline" : "Hang up"} onClick={hangUp} className={`${round} bg-[#c9372a] text-white`}>
        <Icon name="phone" className="size-[23px] rotate-[135deg]" />
      </button>
    </section>
  );
}
