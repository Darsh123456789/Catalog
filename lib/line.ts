import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";

export type LineState = "waiting" | "connecting" | "talking" | "lost";

/**
 * One voice call, straight between two browsers. The private call channel only
 * carries the setup messages. The person who called makes the offer, once the
 * other side says it is ready.
 */
export class Line {
  private pc: RTCPeerConnection | null = null;
  private channel: RealtimeChannel | null = null;
  private mic: MediaStream | null = null;
  private speaker = new Audio();
  private early: RTCIceCandidateInit[] = [];
  private ready: ReturnType<typeof setInterval> | undefined;
  private slow: ReturnType<typeof setTimeout> | undefined;
  private closed = false;

  constructor(
    private supabase: SupabaseClient,
    private isCaller: boolean,
    private onState: (state: LineState) => void,
  ) {
    this.speaker.autoplay = true;
  }

  /** Asks for the microphone. Call this straight from a tap. */
  async openMic() {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("This browser can't make calls.");
    try {
      this.mic = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch {
      throw new Error("Catalog needs your microphone for calls. Allow it in your browser's settings.");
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
    this.mic!.getTracks().forEach((track) => pc.addTrack(track, this.mic!));
    pc.ontrack = (event) => {
      this.speaker.srcObject = event.streams[0];
      void this.speaker.play().catch(() => {});
    };
    pc.onicecandidate = ({ candidate }) => {
      if (candidate) this.say("ice", candidate.toJSON());
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "connected") {
        clearTimeout(this.slow);
        this.onState("talking");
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
        if (this.isCaller) return;
        clearInterval(this.ready);
        await this.hear(payload);
        await pc.setLocalDescription(await pc.createAnswer());
        this.say("answer", pc.localDescription!.toJSON());
      })
      .on("broadcast", { event: "answer" }, async ({ payload }) => {
        if (this.isCaller && pc.signalingState === "have-local-offer") await this.hear(payload);
      })
      .on("broadcast", { event: "ice" }, async ({ payload }) => {
        if (pc.remoteDescription) await pc.addIceCandidate(payload).catch(() => {});
        else this.early.push(payload);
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

  mute(muted: boolean) {
    this.mic?.getAudioTracks().forEach((track) => (track.enabled = !muted));
  }

  close() {
    this.closed = true;
    clearInterval(this.ready);
    clearTimeout(this.slow);
    this.mic?.getTracks().forEach((track) => track.stop());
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
