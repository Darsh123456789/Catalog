import type { ReadyPhoto } from "@/lib/photos";
import { lengthOf, type Clip, type Edit } from "@/lib/studio/edit";
import { finishedSize, loadFonts, Painter, sizeOf } from "@/lib/studio/paint";
import { MAX_BYTES, MAX_VIDEO_SECONDS, Problem, SHORT_SIDE } from "@/lib/video";

const jpeg = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Problem("That couldn't be saved. Try again."))), "image/jpeg", quality),
  );

export async function makePhoto(blob: Blob, edit: Edit): Promise<ReadyPhoto> {
  const [picture] = await Promise.all([createImageBitmap(blob, { imageOrientation: "from-image" }), loadFonts()]);
  const painter = new Painter();
  try {
    const canvas = document.createElement("canvas");
    const size = finishedSize(sizeOf(picture), edit, { long: 1800 });
    Object.assign(canvas, size);
    painter.paint(canvas, picture, edit);
    return { blob: await jpeg(canvas, 0.86), ...size };
  } finally {
    picture.close();
    painter.close();
  }
}

/**
 * Writes a new video, one painted frame at a time, on the phone itself. Several clips
 * become one. Nothing about where or when it was filmed is carried over.
 */
export async function makeVideo(clips: Clip[], edit: Edit, onProgress: (done: number) => void, stop?: AbortSignal): Promise<ReadyPhoto> {
  if (typeof VideoEncoder === "undefined") throw new Problem("This browser can't make videos. Updating it usually helps.");
  const media = await import("mediabunny");
  await loadFonts();
  const painter = new Painter();
  const inputs = clips.map((clip) => new media.Input({ source: new media.BlobSource(clip.blob), formats: media.ALL_FORMATS }));
  try {
    const from = Math.max(0, edit.from);
    const to = Math.min(edit.to || Infinity, lengthOf(clips), from + MAX_VIDEO_SECONDS * edit.speed);
    const length = (to - from) / edit.speed;
    const tracks = await Promise.all(inputs.map((input) => input.getPrimaryVideoTrack()));
    if (!tracks[0]) throw new Problem("This browser can't open that video.");
    const size = finishedSize(
      { width: await tracks[0].getDisplayWidth(), height: await tracks[0].getDisplayHeight() },
      edit,
      { short: SHORT_SIDE },
    );
    const canvas = document.createElement("canvas");
    Object.assign(canvas, size);

    const bitrate = 2_600_000;
    const codec = await media.getFirstEncodableVideoCodec(["avc", "vp9", "vp8"], { ...size, bitrate });
    if (!codec) throw new Problem("This browser can't make videos. Try another one.");
    const webm = codec === "vp8";
    const sound = edit.volume > 0 ? await mix(inputs, clips, edit, from, to, length) : null;
    // iPhones before iOS 26, and Firefox, can't write this kind of sound by themselves.
    if (sound && !webm && !(await media.canEncodeAudio("aac"))) {
      await import("@mediabunny/aac-encoder").then(({ registerAacEncoder }) => registerAacEncoder()).catch(() => {});
    }
    const audioCodec = sound
      ? await media.getFirstEncodableAudioCodec(webm ? ["opus"] : ["aac", "opus"], { numberOfChannels: 2, sampleRate: sound.sampleRate, bitrate: 128_000 })
      : null;
    const target = new media.BufferTarget();
    const output = new media.Output({
      format: webm ? new media.WebMOutputFormat() : new media.Mp4OutputFormat({ fastStart: "in-memory" }),
      target,
    });
    const pictures = new media.CanvasSource(canvas, { codec, bitrate, keyFrameInterval: 2 });
    output.addVideoTrack(pictures);
    const audio = sound && audioCodec ? new media.AudioBufferSource({ codec: audioCodec, bitrate: 128_000 }) : null;
    if (audio) output.addAudioTrack(audio);
    await output.start();

    // Sound goes in alongside the pictures, about a second at a time.
    let heard = 0;
    const hear = async (until: number) => {
      while (audio && sound && heard < sound.length && heard < until * sound.sampleRate) {
        const count = Math.min(sound.sampleRate, sound.length - heard);
        const part = new AudioBuffer({ length: count, numberOfChannels: 2, sampleRate: sound.sampleRate });
        for (const channel of [0, 1]) part.copyToChannel(sound.getChannelData(channel).subarray(heard, heard + count), channel);
        await audio.add(part);
        heard += count;
      }
    };

    // 30 pictures a second at most. Phones film at 60 and it only makes the file bigger.
    const gap = 1 / 30;
    let last = -1;
    let start = 0;
    let waiting: { at: number } | null = null;
    for (const [i, clip] of clips.entries()) {
      const end = start + clip.seconds;
      if (end > from && start < to && tracks[i]) {
        const sink = new media.CanvasSink(tracks[i], { poolSize: 2 });
        const first = await tracks[i].getFirstTimestamp();
        for await (const { canvas: picture, timestamp } of sink.canvases(first + Math.max(0, from - start), first + Math.min(clip.seconds, to - start))) {
          if (stop?.aborted) throw new Problem("Stopped.");
          const time = Math.max(from, start + timestamp - first);
          const at = Math.max(0, (time - from) / edit.speed);
          if (waiting && at - last < gap * 0.7) continue;
          painter.paint(canvas, picture, edit, time, clip);
          // The first picture always starts at nothing.
          const stamp: number = waiting ? at : 0;
          await pictures.add(stamp, gap);
          waiting = { at: stamp };
          last = stamp;
          await hear(at + 1);
          onProgress(Math.min(0.99, at / length));
        }
      }
      start = end;
    }
    if (!waiting) throw new Problem("That video is too short. Try a longer one.");
    // The last picture stays up until the end, even if the camera stopped sending early.
    if (length - last > gap * 2) await pictures.add(Math.max(last + gap, length - gap), gap);
    await hear(Infinity);
    await output.finalize();
    const blob = new Blob([target.buffer!], { type: webm ? "video/webm" : "video/mp4" });
    if (blob.size > MAX_BYTES) throw new Problem("That video is too big. Try a shorter one.");

    return {
      blob: await cover(),
      ...size,
      video: { blob, seconds: Math.min(MAX_VIDEO_SECONDS, Math.max(1, Math.round(length))) },
    };

    /** The picture that shows before it plays, with everything on it except the captions. */
    async function cover() {
      const at = Math.min(Math.max(edit.cover, from), to - 0.05);
      let begin = 0;
      for (const [i, clip] of clips.entries()) {
        if (at < begin + clip.seconds || i === clips.length - 1) {
          const sink = new media.CanvasSink(tracks[i]!);
          const first = await tracks[i]!.getFirstTimestamp();
          const found = (await sink.getCanvas(first + Math.max(0, at - begin))) ?? (await sink.getCanvas(first));
          if (found) painter.paint(canvas, found.canvas, edit, at, clip);
          return jpeg(canvas, 0.82);
        }
        begin += clip.seconds;
      }
      return jpeg(canvas, 0.82);
    }
  } catch (caught) {
    if (caught instanceof Problem) throw caught;
    console.error(caught);
    throw new Problem("That video couldn't be made. Try again, or use a shorter one.");
  } finally {
    painter.close();
    inputs.forEach((input) => input.dispose());
  }
}

/** The sound of every clip in one piece, at the right speed and volume. Null when there's none. */
async function mix(inputs: InstanceType<(typeof import("mediabunny"))["Input"]>[], clips: Clip[], edit: Edit, from: number, to: number, length: number) {
  const media = await import("mediabunny");
  const rate = 48_000;
  const room = new OfflineAudioContext(2, Math.max(1, Math.ceil(length * rate)), rate);
  const volume = room.createGain();
  volume.gain.value = edit.volume;
  volume.connect(room.destination);
  let any = false;
  let start = 0;
  for (const [i, clip] of clips.entries()) {
    const track = await inputs[i].getPrimaryAudioTrack().catch(() => null);
    const begins = Math.max(from, start);
    const ends = Math.min(to, start + clip.seconds);
    if (track && ends > begins && (typeof AudioDecoder === "undefined" || !(await track.canDecode()))) {
      // The older way of opening sound, all at once.
      const whole = await clip.blob.arrayBuffer().then((bytes) => room.decodeAudioData(bytes)).catch(() => null);
      if (whole) {
        const player = room.createBufferSource();
        player.buffer = whole;
        player.playbackRate.value = edit.speed;
        player.connect(volume);
        player.start((begins - from) / edit.speed, begins - start, ends - begins);
        any = true;
      }
    } else if (track && ends > begins) {
      const picture = await inputs[i].getPrimaryVideoTrack();
      const first = picture ? await picture.getFirstTimestamp() : 0;
      for await (const { buffer, timestamp } of new media.AudioBufferSink(track).buffers(first + begins - start, first + ends - start)) {
        const at = (start + timestamp - first - from) / edit.speed;
        const player = room.createBufferSource();
        player.buffer = buffer;
        player.playbackRate.value = edit.speed;
        player.connect(volume);
        // Sound from just before the start is skipped, not played late.
        if (at >= 0) player.start(at);
        else player.start(0, -at * edit.speed);
        any = true;
      }
    }
    start += clip.seconds;
  }
  return any ? room.startRendering() : null;
}

/** How long a recording is. Browsers often don't write that into the file. */
export async function measure(blob: Blob) {
  const media = await import("mediabunny");
  const input = new media.Input({ source: new media.BlobSource(blob), formats: media.ALL_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) return 0;
    return (await track.computeDuration()) - (await track.getFirstTimestamp());
  } finally {
    input.dispose();
  }
}
