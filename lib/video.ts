import type { ReadyPhoto } from "@/lib/photos";

export const MAX_VIDEO_SECONDS = 60;
export const SHORT_SIDE = 720;
export const MAX_BYTES = 50 * 1024 * 1024;
const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

/** Something worth telling the person, in words they can use. */
export class Problem extends Error {}

export const isVideoFile = (file: File) => file.type.startsWith("video/") || /\.(mp4|mov|m4v|webm)$/i.test(file.name);

/**
 * Shrinks a video on the phone itself, so it uploads fast and plays everywhere. Writing
 * a new file also leaves out where it was filmed. Keeps the first minute of longer ones.
 */
export async function prepareVideo(
  file: File,
  onProgress?: (done: number) => void,
): Promise<{ ready: ReadyPhoto; note?: string }> {
  if (typeof VideoEncoder === "undefined") {
    throw new Problem("This browser can't add videos. Updating it usually helps.");
  }
  // Loaded only when someone picks a video.
  const media = await import("mediabunny");
  const input = new media.Input({ source: new media.BlobSource(file), formats: media.ALL_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack().catch(() => null);
    if (!track) throw new Problem("That file isn't a video this browser can open.");
    const length = await input.computeDuration();
    const [w, h] = [await track.getDisplayWidth(), await track.getDisplayHeight()];
    const scale = Math.min(1, SHORT_SIDE / Math.min(w, h));
    const size = { width: even(w * scale), height: even(h * scale) };
    const codec = await media.getFirstEncodableVideoCodec(["avc", "vp9", "vp8"], { ...size, bitrate: 2_000_000 });
    if (!codec) throw new Problem("This browser can't prepare videos. Try another one.");
    const webm = codec === "vp8";
    const target = new media.BufferTarget();
    const output = new media.Output({
      format: webm ? new media.WebMOutputFormat() : new media.Mp4OutputFormat({ fastStart: "in-memory" }),
      target,
    });
    const conversion = await media.Conversion.init({
      input,
      output,
      tracks: "primary",
      tags: {},
      video: { ...size, fit: "contain", codec, bitrate: 2_000_000, forceTranscode: true, allowTransformationMetadata: false },
      trim: { start: 0, end: Math.min(length, MAX_VIDEO_SECONDS) },
      showWarnings: false,
    });
    if (!conversion.isValid) throw new Problem("This browser can't open that video. Try another one.");
    const silent = conversion.discardedTracks.some(
      ({ track: lost, reason }) => lost.type === "audio" && reason !== "discarded_by_user",
    );
    if (onProgress) conversion.onProgress = onProgress;
    await conversion.execute();
    const blob = new Blob([target.buffer!], { type: webm ? "video/webm" : "video/mp4" });
    if (blob.size > MAX_BYTES) throw new Problem("That video is too big, even after shrinking it. Try a shorter one.");
    return {
      ready: {
        blob: await still(blob, size),
        ...size,
        video: { blob, seconds: Math.min(MAX_VIDEO_SECONDS, Math.max(1, Math.round(length))) },
      },
      note:
        length > MAX_VIDEO_SECONDS + 0.5
          ? "Videos can be a minute long, so we kept the first minute."
          : silent
            ? "This browser couldn't keep the sound of that video."
            : undefined,
    };
  } catch (caught) {
    if (caught instanceof Problem) throw caught;
    console.error(caught);
    throw new Problem("That video couldn't be prepared. Try another one.");
  } finally {
    input.dispose();
  }
}

/** The picture that shows before it plays. */
async function still(video: Blob, size: { width: number; height: number }) {
  const media = await import("mediabunny");
  const input = new media.Input({ source: new media.BlobSource(video), formats: media.ALL_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack();
    const sink = new media.CanvasSink(track!, { ...size, fit: "contain" });
    // Slightly in: the very first frame is often black.
    const frame = (await sink.getCanvas(Math.min(0.4, (await track!.computeDuration()) / 2))) ?? (await sink.getCanvas(0));
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext("2d")!;
    if (frame) context.drawImage(frame.canvas, 0, 0, size.width, size.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.8));
    if (!blob) throw new Problem("That video couldn't be prepared.");
    return blob;
  } finally {
    input.dispose();
  }
}
