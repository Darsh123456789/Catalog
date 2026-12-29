import type { Clip } from "@/lib/studio/edit";

/** Plays several clips as if they were one video. */
export class Reel {
  private videos: HTMLVideoElement[];
  private urls: string[];
  private index = 0;
  playing = false;

  constructor(private clips: Clip[], holder: HTMLElement) {
    this.urls = clips.map((clip) => URL.createObjectURL(clip.blob));
    this.videos = this.urls.map((url) => {
      const video = document.createElement("video");
      video.playsInline = true;
      video.preload = "auto";
      // Sped-up sound is higher here too, the same as in the finished video.
      video.preservesPitch = false;
      video.src = url;
      holder.append(video);
      return video;
    });
  }

  get clip() {
    return this.clips[this.index];
  }
  /** What's on screen now, once it has loaded. */
  get picture() {
    const video = this.videos[this.index];
    return video && video.readyState >= 2 ? video : null;
  }
  private startOf(index: number) {
    return this.clips.slice(0, index).reduce((sum, clip) => sum + clip.seconds, 0);
  }
  get time() {
    return this.startOf(this.index) + Math.min(this.videos[this.index].currentTime, this.clip.seconds);
  }

  seek(time: number) {
    let index = 0;
    while (index < this.clips.length - 1 && time >= this.startOf(index + 1)) index++;
    if (index !== this.index) {
      this.videos[this.index].pause();
      this.index = index;
    }
    this.videos[index].currentTime = Math.max(0, time - this.startOf(index));
    if (this.playing) void this.start();
  }

  async play() {
    this.playing = true;
    await this.start();
  }
  private async start() {
    const video = this.videos[this.index];
    try {
      await video.play();
    } catch {
      // Phones only allow sound right after a tap. Without one, it plays silently.
      if (!this.playing || video !== this.videos[this.index]) return;
      video.muted = true;
      await video.play().catch(() => {});
    }
  }
  pause() {
    this.playing = false;
    this.videos[this.index].pause();
  }

  /** Call before drawing each picture. Moves between clips and loops the part being kept. */
  tick({ from, to, speed, volume }: { from: number; to: number; speed: number; volume: number }) {
    const video = this.videos[this.index];
    video.playbackRate = speed;
    video.volume = Math.min(1, volume);
    if (volume === 0) video.muted = true;
    if (!this.playing) return;
    const over = video.ended || video.currentTime >= this.clip.seconds - 0.02;
    if (this.time >= to - 0.02 || (over && this.index === this.clips.length - 1)) this.seek(from);
    else if (over) this.seek(this.startOf(this.index + 1));
  }
  unmute() {
    for (const video of this.videos) video.muted = false;
  }

  close() {
    this.playing = false;
    for (const video of this.videos) {
      video.pause();
      video.removeAttribute("src");
      video.load();
      video.remove();
    }
    this.urls.forEach((url) => URL.revokeObjectURL(url));
  }
}
