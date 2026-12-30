import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import { ask, hear, shell } from "@/lib/app";
import type { LensName } from "@/lib/lens";
import { Line, type LineState, NO_PICTURE, type Picture } from "@/lib/line";

/**
 * Whether iPhones with a new enough app keep a voice call's sound in Swift. Turning this off
 * sends every call back to the page the next time the site opens, without a new app.
 */
const ON = true;
const NOT_HERE = "This call is voice only.";
/** Hides the camera button, once app/components/Phone.tsx knows about it. */
const VOICE_ONLY: Picture & { voiceOnly: true } = { ...NO_PICTURE, voiceOnly: true };

/** Who a call is with. The app gives it back if this page has to start over. */
export type About = { boothId: string; name: string; photo: string };
/** What an iPhone can do that a browser can't. */
export type Extras = { muted: boolean; held: boolean; speaker: boolean };
/** A call that was already going when this page opened. */
export type Going = About & Extras & { id: string; caller: boolean; state: string; seconds?: number };
type Described = { type: RTCSdpType; sdp: string };

const tell = <Answer = unknown>(method: string, options?: object) =>
  ask("CatalogsLine", method, options) as Promise<Answer | undefined>;

let native = false;

/**
 * Asks the app once, as the page opens. It also lets the app know that this page can do this,
 * which is what a locked phone goes by when a call comes. Gives back a call that's still going.
 */
export async function checkNative(): Promise<Going | null> {
  if (shell()?.getPlatform() !== "ios") return null;
  const said = await tell<{ native: boolean; call?: Going }>("state", { knows: ON });
  native = ON && Boolean(said?.native);
  return native ? (said?.call ?? null) : null;
}

type Options = {
  supabase: SupabaseClient;
  isCaller: boolean;
  video: boolean;
  about: About;
  onState: (state: LineState) => void;
  onPicture: (picture: Picture) => void;
  onExtras: (extras: Extras) => void;
  /** False when the phone rang for a call it's handing to the page. */
  allowNative?: boolean;
};

/** The right kind of line for this call. Video stays in the page, and so does every browser. */
export function makeLine(options: Options): Line | NativeLine {
  const { supabase, isCaller, video, onState, onPicture, allowNative = true } = options;
  return native && allowNative && !video ? new NativeLine(options) : new Line(supabase, isCaller, onState, onPicture);
}

/**
 * Line from lib/line.ts, with the connection and the sound in the iPhone app. The messages
 * still go through here, and they're the same ones, so the other side can be any browser or phone.
 * While the phone is locked this page sleeps, and the app passes them itself.
 */
export class NativeLine {
  /** The app plays the waiting tone. Sound from the page would cut into the call. */
  readonly ringsItself = true;
  private supabase: SupabaseClient;
  private isCaller: boolean;
  private about: About;
  private onState: (state: LineState) => void;
  private onPicture: (picture: Picture) => void;
  private onExtras: (extras: Extras) => void;
  private id = "";
  private channel: RealtimeChannel | null = null;
  private stops: (() => void)[] = [];
  private ready: ReturnType<typeof setInterval> | undefined;
  private slow: ReturnType<typeof setTimeout> | undefined;
  private offered: "no" | "yes" | "answered" = "no";
  private closed = false;
  /** Their phone may be asleep, so messages are left for it as well. */
  private post = false;

  constructor({ supabase, isCaller, about, onState, onPicture, onExtras }: Options) {
    this.supabase = supabase;
    this.isCaller = isCaller;
    this.about = about;
    this.onState = onState;
    this.onPicture = onPicture;
    this.onExtras = onExtras;
  }

  async openMic() {
    const said = await tell<{ allowed: boolean }>("mic");
    if (!said) throw new Error("The call didn't go through. Try again.");
    if (!said.allowed) throw new Error("Catalogs needs your microphone for calls. Allow it in your iPhone's settings.");
  }

  async connect(callId: string) {
    this.id = callId;
    const [ice, key] = await Promise.all([
      fetch("/api/ice")
        .then((response) => response.json() as Promise<RTCIceServer[]>)
        .catch(() => [{ urls: "stun:stun.cloudflare.com:3478" }]),
      // Lets the app carry on alone while the phone is locked. Calls work without it too.
      this.supabase.rpc("line_key", { p_call: callId }).then(({ data }) => data as string | null, () => null),
    ]);
    if (this.closed) return;
    this.listen();
    const started = await this.do("start", { caller: this.isCaller, ice, ...this.about, ...(key ? { key } : {}) });
    if (!started) throw new Error("The call didn't go through. Try again.");
    if (this.closed) return void this.do("close");
    this.onPicture(VOICE_ONLY);
    this.onExtras({ muted: false, held: false, speaker: false });
    await this.join(true);
  }

  /** Looks after a call that's already going, after this page loaded again or slept through the start. */
  async resume(going: Going) {
    this.id = going.id;
    this.offered = "answered";
    this.listen();
    this.onPicture(VOICE_ONLY);
    this.onExtras(going);
    this.heard(going.state);
    await this.do("resume");
    await this.join(false);
  }

  /** Nothing comes back when the app is looking after the call itself, or it's over. */
  private do<Answer = object>(method: string, options: object = {}) {
    return tell<Answer>(method, { id: this.id, ...options });
  }

  private listen() {
    const mine =
      <Data extends { id: string }>(run: (data: Data) => void) =>
      (data: Data) => {
        if (data.id === this.id && !this.closed) run(data);
      };
    const wake = () => {
      if (document.visibilityState !== "visible") return;
      void checkNative().then((going) => {
        if (this.closed || going?.id !== this.id) return;
        this.onExtras(going);
        this.heard(going.state);
        void this.do("resume");
      });
    };
    document.addEventListener("visibilitychange", wake);
    this.stops = [
      hear("CatalogsLine", "candidate", mine<{ id: string; candidate: object }>(({ candidate }) => this.say("ice", candidate))),
      hear("CatalogsLine", "state", mine<{ id: string; state: string }>(({ state }) => this.heard(state))),
      hear("CatalogsLine", "extras", mine<{ id: string } & Extras>((extras) => this.onExtras(extras))),
      () => document.removeEventListener("visibilitychange", wake),
    ];
  }

  private heard(state: string) {
    if (state === "connected") {
      clearInterval(this.ready);
      clearTimeout(this.slow);
      this.onState("talking");
      this.show(true);
    } else if (state === "disconnected") {
      this.onState("connecting");
    } else if (state === "failed") {
      this.watch();
      if (this.isCaller) void this.offer(true);
    } else this.onState("connecting");
  }

  private async join(fresh: boolean) {
    const channel = this.supabase.channel(`call:${this.id}`, { config: { private: true } });
    this.channel = channel;
    const on = (event: string, run: (payload: never) => void) =>
      channel.on("broadcast", { event }, ({ payload }) => {
        if (payload?.post) this.post = true;
        run(payload as never);
      });
    on("ready", () => {
      if (this.isCaller && this.offered === "no") void this.offer();
    });
    on("offer", async (offer: Described) => {
      if (this.isCaller) return;
      clearInterval(this.ready);
      if (!(await this.do("take", { type: offer.type, sdp: offer.sdp }))) return;
      const answer = await this.do<Described>("answer");
      if (answer) this.say("answer", answer);
    });
    on("answer", async (answer: Described) => {
      if (!this.isCaller || this.offered !== "yes") return;
      if (await this.do("take", { type: answer.type, sdp: answer.sdp })) this.offered = "answered";
    });
    on("ice", (candidate: object) => void this.do("candidate", { candidate }));
    on("showing", ({ ask: asks }: { ask?: boolean }) => {
      if (asks) this.show();
    });
    await this.supabase.realtime.setAuth();
    if (this.closed) return void this.supabase.removeChannel(channel);
    channel.subscribe((status) => {
      if (status !== "SUBSCRIBED" || !fresh || this.isCaller) return;
      fresh = false;
      // The other side may still be joining, so keep saying it until an offer comes.
      const say = () => {
        this.say("ready", {});
        this.leave("ready", {});
      };
      say();
      this.ready = setInterval(say, 1000);
      this.watch();
    });
  }

  private say(event: string, payload: object) {
    void this.channel?.send({ type: "broadcast", event, payload });
    if (this.post && event !== "showing" && event !== "ready") this.leave(event, payload);
  }

  /** For a phone that's asleep. Does nothing unless it has asked for a key. */
  private leave(event: string, payload: object) {
    void this.supabase.rpc("line_post", { p_call: this.id, p_event: event, p_payload: payload }).then(
      () => {},
      () => {},
    );
  }

  /** The other side can hide its camera button, as nobody would see the picture. */
  private show(ask = false) {
    this.say("showing", { camera: false, screen: false, voice: true, ask });
  }

  private async offer(restart = false) {
    this.watch();
    this.offered = "yes";
    const offer = await this.do<Described>("offer", { restart });
    if (offer) this.say("offer", offer);
    else if (!restart) this.offered = "no";
  }

  private watch() {
    this.onState("connecting");
    clearTimeout(this.slow);
    this.slow = setTimeout(() => this.onState("lost"), 20_000);
  }

  mute(muted: boolean) {
    void this.do("mute", { muted });
  }

  /** The loudspeaker, or the earpiece and whatever headphones are connected. */
  speaker(on: boolean) {
    void this.do("speaker", { on });
  }

  // Cameras, filters and screens need the page, so a call like this one doesn't have them.
  cameraOn(): Promise<void> {
    return Promise.reject(new Error(NOT_HERE));
  }
  async cameraOff() {}
  flip() {
    return this.cameraOn();
  }
  async wear(name: LensName) {
    void name;
  }
  async screenOn() {}
  async screenOff() {}

  close() {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.ready);
    clearTimeout(this.slow);
    this.stops.forEach((stop) => stop());
    if (this.id) void this.do("close");
    if (this.channel) void this.supabase.removeChannel(this.channel);
  }
}
