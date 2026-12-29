import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import { Lens, type LensName } from "@/lib/lens";

export type LineState = "waiting" | "connecting" | "talking" | "lost";

/** What there is to look at. Null means it's off. */
export type Picture = {
  theirCamera: MediaStream | null;
  theirScreen: MediaStream | null;
  myCamera: MediaStream | null;
  myScreen: MediaStream | null;
  /** The front camera is shown to you like a mirror. */
  mirrored: boolean;
};
export const NO_PICTURE: Picture = {
  theirCamera: null,
  theirScreen: null,
  myCamera: null,
  myScreen: null,
  mirrored: true,
};
export const canShareScreen = () => Boolean(navigator.mediaDevices?.getDisplayMedia);

// Every call has these three lanes from the start, empty until used. Turning a camera on
// only fills a lane, so the two phones never have to agree on anything new mid-call.
const LANES = { mic: 0, camera: 1, screen: 2 } as const;
type Lane = keyof typeof LANES;

/**
 * One call, straight between two browsers. The private call channel only carries the setup
 * messages. The person who called makes the offer, once the other side says it is ready.
 */
export class Line {
  private pc: RTCPeerConnection | null = null;
  private channel: RealtimeChannel | null = null;
  private mic: MediaStream | null = null;
  private camera: MediaStream | null = null;
  private lens: Lens | null = null;
  private lensName: LensName = "none";
  private facing: "user" | "environment" = "user";
  private speaker = new Audio();
  private early: RTCIceCandidateInit[] = [];
  private incoming: Partial<Record<Lane, MediaStream>> = {};
  private ready: ReturnType<typeof setInterval> | undefined;
  private slow: ReturnType<typeof setTimeout> | undefined;
  private closed = false;
  private picture = NO_PICTURE;
  private onHide = () => void this.sendCamera();

  constructor(
    private supabase: SupabaseClient,
    private isCaller: boolean,
    private onState: (state: LineState) => void,
    private onPicture: (picture: Picture) => void,
  ) {
    this.speaker.autoplay = true;
    // Browsers stop drawing hidden pages, so a filter would freeze. The plain camera carries on.
    document.addEventListener("visibilitychange", this.onHide);
  }

  private show(change: Partial<Picture>) {
    if (this.closed) return;
    this.picture = { ...this.picture, ...change };
    this.onPicture(this.picture);
  }

  /** Asks for the microphone. Call this straight from a tap. */
  async openMic() {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("This browser can't make calls.");
    try {
      this.mic = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch {
      throw new Error("Catalogs needs your microphone for calls. Allow it in your browser's settings.");
    }
    if (this.closed) this.mic.getTracks().forEach((track) => track.stop());
  }

  async connect(callId: string) {
    const ice = await fetch("/api/ice")
      .then((response) => response.json() as Promise<RTCIceServer[]>)
      .catch(() => [{ urls: "stun:stun.cloudflare.com:3478" }]);
    if (this.closed) return;
    const pc = new RTCPeerConnection({ iceServers: ice });
    this.pc = pc;
    if (this.isCaller) {
      pc.addTransceiver("audio", { direction: "sendrecv" });
      pc.addTransceiver("video", { direction: "sendrecv" });
      pc.addTransceiver("video", { direction: "sendrecv" });
      await this.fill();
    }
    pc.ontrack = ({ transceiver, track }) => {
      const lane = (Object.keys(LANES) as Lane[])[pc.getTransceivers().indexOf(transceiver)];
      const stream = new MediaStream([track]);
      this.incoming[lane] = stream;
      if (lane !== "mic") return;
      this.speaker.srcObject = stream;
      void this.speaker.play().catch(() => {});
    };
    pc.onicecandidate = ({ candidate }) => {
      if (candidate) this.say("ice", candidate.toJSON());
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "connected") {
        clearTimeout(this.slow);
        this.onState("talking");
        this.tell(true);
      } else if (pc.connectionState === "disconnected") {
        this.onState("connecting");
      } else if (pc.connectionState === "failed") {
        // A phone moving from Wi-Fi to mobile data can often pick up again.
        this.watch();
        if (this.isCaller) void this.offer(true);
      }
    };

    const channel = this.supabase.channel(`call:${callId}`, { config: { private: true } });
    this.channel = channel;
    channel
      .on("broadcast", { event: "ready" }, () => {
        if (this.isCaller && pc.signalingState === "stable" && !pc.remoteDescription) void this.offer();
      })
      .on("broadcast", { event: "offer" }, async ({ payload }) => {
        if (this.isCaller || pc.signalingState !== "stable") return;
        clearInterval(this.ready);
        await this.hear(payload);
        for (const lane of pc.getTransceivers()) lane.direction = "sendrecv";
        await this.fill();
        await pc.setLocalDescription(await pc.createAnswer());
        this.say("answer", pc.localDescription!.toJSON());
      })
      .on("broadcast", { event: "answer" }, async ({ payload }) => {
        if (this.isCaller && pc.signalingState === "have-local-offer") await this.hear(payload);
      })
      .on("broadcast", { event: "ice" }, async ({ payload }) => {
        if (pc.remoteDescription) await pc.addIceCandidate(payload).catch(() => {});
        else this.early.push(payload);
      })
      // Which of their lanes are in use.
      .on("broadcast", { event: "showing" }, ({ payload }) => {
        this.show({
          theirCamera: payload.camera ? (this.incoming.camera ?? null) : null,
          theirScreen: payload.screen ? (this.incoming.screen ?? null) : null,
        });
        if (payload.ask) this.tell();
      });
    await this.supabase.realtime.setAuth();
    channel.subscribe((status) => {
      if (status !== "SUBSCRIBED" || this.isCaller || pc.remoteDescription) return;
      // The other side may still be joining, so keep saying it until an offer comes.
      clearInterval(this.ready);
      this.say("ready", {});
      this.ready = setInterval(() => this.say("ready", {}), 1000);
      this.watch();
    });
  }

  private say(event: string, payload: object) {
    void this.channel?.send({ type: "broadcast", event, payload });
  }

  /** Lets the other side know what's on. `ask` has them do the same back. */
  private tell(ask = false) {
    this.say("showing", { camera: Boolean(this.picture.myCamera), screen: Boolean(this.picture.myScreen), ask });
  }

  private async offer(restart = false) {
    if (!this.pc) return;
    this.watch();
    await this.pc.setLocalDescription(await this.pc.createOffer({ iceRestart: restart }));
    this.say("offer", this.pc.localDescription!.toJSON());
  }

  private async hear(description: RTCSessionDescriptionInit) {
    await this.pc!.setRemoteDescription(description);
    for (const candidate of this.early.splice(0)) await this.pc!.addIceCandidate(candidate).catch(() => {});
  }

  private watch() {
    this.onState("connecting");
    clearTimeout(this.slow);
    this.slow = setTimeout(() => this.onState("lost"), 20_000);
  }

  private async put(lane: Lane, track: MediaStreamTrack | null) {
    const sender = this.pc?.getTransceivers()[LANES[lane]]?.sender;
    if (!sender) return;
    await sender.replaceTrack(track);
    if (!track || lane === "mic") return;
    const settings = sender.getParameters();
    if (!settings.encodings?.length) return;
    settings.encodings[0].maxBitrate = lane === "screen" ? 2_500_000 : 1_200_000;
    await sender.setParameters(settings).catch(() => {});
  }

  /** Puts whatever is already on into its lane. */
  private async fill() {
    await this.put("mic", this.mic?.getAudioTracks()[0] ?? null);
    await this.sendCamera();
    await this.put("screen", this.picture.myScreen?.getVideoTracks()[0] ?? null);
  }

  private async sendCamera() {
    const plain = this.camera?.getVideoTracks()[0] ?? null;
    const track = document.hidden ? plain : (this.lens?.stream.getVideoTracks()[0] ?? plain);
    await this.put("camera", track);
  }

  mute(muted: boolean) {
    this.mic?.getAudioTracks().forEach((track) => (track.enabled = !muted));
  }

  async cameraOn(facing = this.facing) {
    // Phones can't open both cameras at once, so the old one goes first.
    this.camera?.getTracks().forEach((track) => track.stop());
    let camera: MediaStream;
    try {
      camera = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 30 } },
      });
    } catch {
      await this.cameraOff();
      throw new Error("Allow the camera in your browser's settings to be seen.");
    }
    if (this.closed) return camera.getTracks().forEach((track) => track.stop());
    this.facing = facing;
    this.camera = camera;
    camera.getVideoTracks()[0].onended = () => void this.cameraOff();
    await this.wear(this.lensName);
  }

  async cameraOff() {
    this.lens?.close();
    this.lens = null;
    this.camera?.getTracks().forEach((track) => track.stop());
    this.camera = null;
    await this.put("camera", null);
    this.show({ myCamera: null });
    this.tell();
  }

  flip() {
    return this.cameraOn(this.facing === "user" ? "environment" : "user");
  }

  /** Puts a filter on your camera. They see it too. */
  async wear(name: LensName) {
    this.lensName = name;
    if (!this.camera) return;
    this.lens?.close();
    this.lens = name === "none" ? null : Lens.make(this.camera, name);
    await this.sendCamera();
    this.show({ myCamera: this.lens?.stream ?? this.camera, mirrored: this.facing === "user" });
    this.tell();
  }

  async screenOn() {
    let screen: MediaStream;
    try {
      screen = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 15, max: 30 } }, audio: false });
    } catch {
      return; // They changed their mind.
    }
    const [track] = screen.getVideoTracks();
    if (this.closed) return track.stop();
    track.contentHint = "detail";
    // The browser has its own Stop button too.
    track.onended = () => void this.screenOff();
    await this.put("screen", track);
    this.show({ myScreen: screen });
    this.tell();
  }

  async screenOff() {
    this.picture.myScreen?.getTracks().forEach((track) => track.stop());
    await this.put("screen", null);
    this.show({ myScreen: null });
    this.tell();
  }

  close() {
    this.closed = true;
    document.removeEventListener("visibilitychange", this.onHide);
    clearInterval(this.ready);
    clearTimeout(this.slow);
    this.lens?.close();
    for (const stream of [this.mic, this.camera, this.picture.myScreen]) stream?.getTracks().forEach((track) => track.stop());
    this.pc?.close();
    this.speaker.srcObject = null;
    if (this.channel) void this.supabase.removeChannel(this.channel);
  }
}

/** A soft two-note ring, made in the browser. Returns a function that stops it. */
export function ring(outgoing: boolean) {
  let context: AudioContext;
  try {
    context = new AudioContext();
  } catch {
    return () => {};
  }
  const note = (frequency: number, at: number, length: number) => {
    const tone = context.createOscillator();
    const volume = context.createGain();
    tone.type = "sine";
    tone.frequency.value = frequency;
    volume.gain.setValueAtTime(0, at);
    volume.gain.linearRampToValueAtTime(outgoing ? 0.05 : 0.14, at + 0.03);
    volume.gain.exponentialRampToValueAtTime(0.001, at + length);
    tone.connect(volume).connect(context.destination);
    tone.start(at);
    tone.stop(at + length);
  };
  const once = () => {
    const now = context.currentTime;
    note(outgoing ? 392 : 523, now, 0.5);
    note(outgoing ? 392 : 659, now + 0.35, 0.7);
    if (!outgoing && "vibrate" in navigator) navigator.vibrate([220, 120, 220]);
  };
  once();
  const loop = setInterval(once, 2600);
  return () => {
    clearInterval(loop);
    if ("vibrate" in navigator) navigator.vibrate(0);
    void context.close();
  };
}
