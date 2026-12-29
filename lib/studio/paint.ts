import { art } from "@/app/components/ReactionIcon";
import { fragment, LOOKS, VERTEX, type LensName } from "@/lib/lens";
import { FONTS, fontAt, SHAPES, type Backing, type Edit, type Font, type Item } from "@/lib/studio/edit";

export type Picture = HTMLVideoElement | HTMLCanvasElement | OffscreenCanvas | ImageBitmap;
const INK = "#1b2420";
const NOD = "M2.500 19.500H21.500M4.500 19.500 7.300 7.600Q7.800 5.500 9.800 5.500H14.200Q16.200 5.500 16.700 7.600L19.500 19.500";

const INPUTS = `uniform float strength; uniform float light; uniform float contrast; uniform float color;
uniform float warmth; uniform float fade; uniform float sharp; uniform float grain; uniform float edges;`;
// The filter first, then the sliders on top of it.
const program = (name: LensName) =>
  fragment(
    `vec3 plain = c;
  ${name === "none" ? "" : LOOKS[name]}
  c = mix(plain, c, strength);
  if (sharp > 0.0) c += (c - (near(-1.0, 0.0) + near(1.0, 0.0) + near(0.0, -1.0) + near(0.0, 1.0)) * 0.25) * sharp * 1.4;
  c *= 1.0 + light * 0.55;
  c += light * 0.06;
  c = grade(c, 1.0 + color, 1.0 + contrast * 0.55);
  c *= vec3(1.0 + warmth * 0.16, 1.0 + warmth * 0.02, 1.0 - warmth * 0.18);
  c = mix(c, c * 0.8 + 0.13, fade);
  c += (noise(uv + fract(time)) - 0.5) * grain * 0.26;
  c *= vignette(edges * 0.95);`,
    INPUTS,
  );

/** Runs the filters on the graphics chip. Keeps each one it has already built. */
class Tint {
  readonly canvas = document.createElement("canvas");
  private gl: WebGLRenderingContext | null;
  private built = new Map<LensName, WebGLProgram | null>();

  constructor() {
    this.gl = this.canvas.getContext("webgl", { antialias: false, alpha: false, preserveDrawingBuffer: true });
    const gl = this.gl;
    if (!gl) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  }

  private build(name: LensName) {
    const gl = this.gl!;
    const made = gl.createProgram()!;
    for (const [type, source] of [
      [gl.VERTEX_SHADER, VERTEX],
      [gl.FRAGMENT_SHADER, program(name)],
    ] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(made, shader);
    }
    // The same place in every program, so the corners are only set up once.
    gl.bindAttribLocation(made, 0, "at");
    gl.linkProgram(made);
    if (!gl.getProgramParameter(made, gl.LINK_STATUS)) {
      console.error("Filter", name, gl.getProgramInfoLog(made));
      return null;
    }
    return made;
  }

  /** The filtered picture, or null when this browser can't. */
  apply(from: HTMLCanvasElement, edit: Pick<Edit, "filter" | "strength" | "adjust">, time: number) {
    const gl = this.gl;
    if (!gl || gl.isContextLost()) return null;
    if (!this.built.has(edit.filter)) this.built.set(edit.filter, this.build(edit.filter));
    const made = this.built.get(edit.filter);
    if (!made) return null;
    if (this.canvas.width !== from.width || this.canvas.height !== from.height) {
      this.canvas.width = from.width;
      this.canvas.height = from.height;
    }
    gl.useProgram(made);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.viewport(0, 0, from.width, from.height);
    gl.uniform2f(gl.getUniformLocation(made, "size"), from.width, from.height);
    const set = (name: string, value: number) => gl.uniform1f(gl.getUniformLocation(made, name), value);
    set("time", time % 60);
    set("strength", edit.strength);
    for (const [name, value] of Object.entries(edit.adjust)) set(name, value);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, from);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return this.canvas;
  }

  close() {
    this.gl?.getExtension("WEBGL_lose_context")?.loseContext();
    this.gl = null;
  }
}

export function sizeOf(picture: Picture) {
  return picture instanceof HTMLVideoElement
    ? { width: picture.videoWidth, height: picture.videoHeight }
    : { width: picture.width, height: picture.height };
}

const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

/** How big the finished picture is: as sharp as the original allows, up to a limit on one side. */
export function finishedSize(from: { width: number; height: number }, edit: Edit, limit: { long?: number; short?: number }) {
  const sideways = edit.turns % 2 === 1;
  const w = sideways ? from.height : from.width;
  const h = sideways ? from.width : from.height;
  const ratio = SHAPES[edit.shape][1] ?? w / h;
  // Zooming in a little doesn't have to make the photo smaller. It's drawn bigger instead.
  const width = Math.min(w, h * ratio);
  const height = width / ratio;
  const scale = Math.min(1, (limit.long ?? Infinity) / Math.max(width, height), (limit.short ?? Infinity) / Math.min(width, height));
  return { width: even(width * scale), height: even(height * scale) };
}

/** The part of the picture its frame leaves free. */
function opening(edit: Edit, W: number, H: number) {
  const unit = Math.min(W, H);
  const edge = {
    none: [0, 0, 0, 0],
    print: [0.045, 0.045, 0.17, 0.045],
    card: [0.105, 0, 0, 0],
    film: H >= W ? [0, 0.105, 0, 0.105] : [0.105, 0, 0.105, 0],
    line: [0, 0, 0, 0],
  }[edit.frame].map((share) => Math.round(share * unit));
  return { x: edge[3], y: edge[0], w: W - edge[1] - edge[3], h: H - edge[0] - edge[2] };
}

export const loadFonts = () =>
  Promise.all((Object.keys(FONTS) as Font[]).map((font) => document.fonts.load(FONTS[font][1], "Aa").catch(() => [])));

/** Draws a photo or one moment of a video, with everything done to it. */
export class Painter {
  private tint = new Tint();
  private work = document.createElement("canvas");

  /** `time` is seconds into the original. Leave it out for a photo, and everything shows. */
  paint(out: HTMLCanvasElement, picture: Picture, edit: Edit, time?: number, clip?: { zoom: number; mirror: boolean }) {
    const ctx = out.getContext("2d")!;
    const { width: W, height: H } = out;
    const from = sizeOf(picture);
    if (!from.width) return;
    const hole = opening(edit, W, H);
    const { work } = this;
    if (work.width !== hole.w || work.height !== hole.h) {
      work.width = hole.w;
      work.height = hole.h;
    }
    const base = work.getContext("2d")!;
    const sideways = edit.turns % 2 === 1;
    const w = sideways ? from.height : from.width;
    const h = sideways ? from.width : from.height;
    const scale = Math.max(hole.w / w, hole.h / h) * edit.zoom * (clip?.zoom ?? 1);
    const flip = edit.mirror !== (clip?.mirror ?? false);
    base.setTransform(1, 0, 0, 1, 0, 0);
    base.translate(
      hole.w / 2 + ((w * scale - hole.w) / 2) * edit.x,
      hole.h / 2 + ((h * scale - hole.h) / 2) * edit.y,
    );
    base.scale(flip ? -scale : scale, scale);
    base.rotate((edit.turns * Math.PI) / 2);
    base.drawImage(picture, -from.width / 2, -from.height / 2, from.width, from.height);

    const plain = edit.filter === "none" && Object.values(edit.adjust).every((value) => value === 0);
    const tinted = plain ? null : this.tint.apply(work, edit, time ?? 0);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    if (edit.frame !== "none") {
      ctx.fillStyle = edit.frame === "film" ? "#101513" : "#ffffff";
      ctx.fillRect(0, 0, W, H);
    }
    ctx.drawImage(tinted ?? work, hole.x, hole.y);
    frame(ctx, edit, W, H);
    for (const stroke of edit.strokes) draw(ctx, stroke, W, H);
    for (const item of edit.items) place(ctx, item, edit, W, H, time);
    if (time !== undefined) caption(ctx, edit, W, H, time);
  }

  close() {
    this.tint.close();
  }
}

/** The app's tab, with words on it. `x` is its left edge and `bottom` where it stands. */
function tabShape(ctx: CanvasRenderingContext2D, x: number, bottom: number, width: number, height: number) {
  const s = height / 25;
  const right = x + width;
  ctx.beginPath();
  ctx.moveTo(x, bottom);
  ctx.bezierCurveTo(x + s, bottom, x + 1.5 * s, bottom - 1.5 * s, x + 2 * s, bottom - 4 * s);
  ctx.lineTo(x + 5 * s, bottom - 19.5 * s);
  ctx.bezierCurveTo(x + 6 * s, bottom - 23 * s, x + 7 * s, bottom - height, x + 10.5 * s, bottom - height);
  ctx.lineTo(right - 10.5 * s, bottom - height);
  ctx.bezierCurveTo(right - 7 * s, bottom - height, right - 6 * s, bottom - 23 * s, right - 5 * s, bottom - 19.5 * s);
  ctx.lineTo(right - 2 * s, bottom - 4 * s);
  ctx.bezierCurveTo(right - 1.5 * s, bottom - 1.5 * s, right - s, bottom, right, bottom);
  ctx.closePath();
}

function frame(ctx: CanvasRenderingContext2D, edit: Edit, W: number, H: number) {
  const unit = Math.min(W, H);
  if (edit.frame === "card") {
    const top = Math.round(0.105 * unit);
    const line = Math.max(2, Math.round(unit * 0.007));
    ctx.fillStyle = edit.accent;
    ctx.fillRect(0, top - line, W, line);
    const height = top * 0.72;
    ctx.font = fontAt("plain", height * 0.56);
    const text = edit.frameText.trim() || "Catalogs";
    const width = Math.min(W * 0.8, ctx.measureText(text).width + height * 1.15);
    tabShape(ctx, unit * 0.04, top, width, height);
    ctx.fill();
    ctx.fillStyle = INK;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, unit * 0.04 + width / 2, top - height * 0.46, width - height);
  } else if (edit.frame === "print") {
    if (!edit.frameText.trim()) return;
    ctx.fillStyle = INK;
    ctx.font = fontAt("hand", unit * 0.085);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(edit.frameText.trim(), W / 2, H - unit * 0.088, W * 0.9);
  } else if (edit.frame === "film") {
    ctx.fillStyle = "#f4f6f1";
    const tall = H >= W;
    const step = unit * 0.085;
    const hole = unit * 0.045;
    const count = Math.floor((tall ? H : W) / step);
    const start = ((tall ? H : W) - count * step) / 2 + (step - hole) / 2;
    for (let i = 0; i < count; i++) {
      for (const side of [0.03 * unit, (tall ? W : H) - 0.03 * unit - hole]) {
        if (tall) ctx.fillRect(side, start + i * step, hole, hole * 0.8);
        else ctx.fillRect(start + i * step, side, hole * 0.8, hole);
      }
    }
  } else if (edit.frame === "line") {
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = Math.max(2, unit * 0.006);
    const inset = unit * 0.04;
    ctx.strokeRect(inset, inset, W - inset * 2, H - inset * 2);
  }
}

function draw(ctx: CanvasRenderingContext2D, stroke: Edit["strokes"][number], W: number, H: number) {
  const [first, ...rest] = stroke.points;
  if (!first) return;
  ctx.strokeStyle = stroke.color;
  ctx.lineWidth = stroke.size * Math.min(W, H);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(first[0] * W, first[1] * H);
  if (!rest.length) ctx.lineTo(first[0] * W + 0.1, first[1] * H);
  // Curves between the middles of the points, so a quick line isn't jagged.
  rest.forEach(([x, y], i) => {
    const next = rest[i + 1];
    if (next) ctx.quadraticCurveTo(x * W, y * H, ((x + next[0]) / 2) * W, ((y + next[1]) / 2) * H);
    else ctx.lineTo(x * W, y * H);
  });
  ctx.stroke();
}

const light = (color: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  return r * 0.299 + g * 0.587 + b * 0.114 > 140;
};

/** Breaks words into lines that fit. */
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number) {
  return text.split("\n").flatMap((part) => {
    const lines: string[] = [];
    let line = "";
    for (const word of part.split(" ")) {
      const longer = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(longer).width > width) {
        lines.push(line);
        line = word;
      } else line = longer;
    }
    return [...lines, line];
  });
}

/** Lines of words around the middle of nothing. Returns how much room they take. */
function words(
  ctx: CanvasRenderingContext2D,
  { text, font, size, color, backing, accent, room, shown = 1 }: {
    text: string;
    font: Font;
    size: number;
    color: string;
    backing: Backing;
    accent: string;
    room: number;
    /** The share of the letters that have been typed so far. */
    shown?: number;
  },
  measureOnly = false,
) {
  ctx.font = fontAt(font, size);
  const lines = wrap(ctx, text, room);
  const step = size * (backing === "none" ? 1.16 : 1.42);
  const pad = backing === "none" ? 0 : size * 0.36;
  const widths = lines.map((line) => ctx.measureText(line).width);
  const box = { width: Math.max(...widths, size * 0.4) + pad * (backing === "tab" ? 3.4 : 2), height: step * lines.length };
  if (measureOnly) return box;
  let left = Math.ceil(text.length * shown);
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  lines.forEach((line, i) => {
    const middle = (i - (lines.length - 1) / 2) * step;
    const start = -widths[i] / 2;
    const part = line.slice(0, Math.max(0, left));
    left -= line.length + 1;
    if (!part) return;
    if (backing === "strip") {
      ctx.fillStyle = color;
      ctx.fillRect(start - pad, middle - step / 2 - 0.5, widths[i] + pad * 2, step + 1);
    } else if (backing === "tab") {
      ctx.fillStyle = accent;
      tabShape(ctx, start - pad * 1.7, middle + step / 2, widths[i] + pad * 3.4, step);
      ctx.fill();
    }
    ctx.fillStyle = backing === "none" ? color : backing === "tab" || light(color) ? INK : "#ffffff";
    // A soft edge keeps plain words readable on any picture.
    ctx.shadowColor = backing === "none" ? (light(color) ? "rgb(0 0 0 / 0.55)" : "rgb(255 255 255 / 0.45)") : "transparent";
    ctx.shadowBlur = backing === "none" ? size * 0.16 : 0;
    ctx.fillText(part, start, middle + size * 0.04);
    ctx.shadowColor = "transparent";
  });
  return box;
}

const ROOM = 0.86;
const wordsOf = (item: Item & { kind: "words" }, accent: string, W: number, H: number) => ({
  text: item.text,
  font: item.font,
  size: item.size * Math.min(W, H),
  color: item.color,
  backing: item.backing,
  accent,
  room: W * ROOM,
});

/** How much room something takes before it's turned, as shares of the picture. */
export function boxOf(item: Item, edit: Edit, W: number, H: number) {
  if (item.kind === "sticker") {
    const side = item.size * Math.min(W, H) * 2.4;
    return { width: side / W, height: side / H };
  }
  const box = words(measuring(), wordsOf({ ...item, text: item.text || "Your words" }, edit.accent, W, H), true);
  return { width: box.width / W, height: box.height / H };
}
let ruler: CanvasRenderingContext2D | undefined;
const measuring = () => (ruler ??= document.createElement("canvas").getContext("2d")!);

const settle = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);

function place(ctx: CanvasRenderingContext2D, item: Item, edit: Edit, W: number, H: number, time?: number) {
  const since = time === undefined ? Infinity : time - item.from;
  if (since < 0 || (time !== undefined && item.to !== null && time > item.to)) return;
  const arrived = settle(since / 0.35);
  ctx.save();
  ctx.translate(item.x * W, item.y * H);
  ctx.rotate((item.angle * Math.PI) / 180);
  if (item.move === "pop") {
    // A little past full size, then back.
    const grow = arrived < 1 ? arrived * (1 + 0.35 * (1 - arrived)) : 1;
    ctx.scale(grow, grow);
  } else if (item.move === "rise") {
    ctx.translate(0, (1 - arrived) * H * 0.08);
    ctx.globalAlpha = arrived;
  }
  if (item.kind === "words") {
    const shown = item.move === "type" && time !== undefined ? Math.min(1, since / Math.max(0.3, item.text.length * 0.055)) : 1;
    if (item.text) words(ctx, { ...wordsOf(item, edit.accent, W, H), shown });
  } else sticker(ctx, item.sticker, item.size * Math.min(W, H) * 2.4, item.color);
  ctx.restore();
}

function sticker(ctx: CanvasRenderingContext2D, kind: Extract<Item, { kind: "sticker" }>["sticker"], side: number, color: string) {
  const { fill, line } = kind === "nod" ? { fill: NOD, line: undefined } : art[kind];
  const unit = side / 24;
  ctx.scale(unit, unit);
  ctx.translate(-12, -12);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const body = new Path2D(fill);
  // Cut out with a white edge, like a real sticker.
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 4;
  ctx.stroke(body);
  if (line) ctx.stroke(new Path2D(line));
  ctx.fillStyle = color;
  ctx.fill(body);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.4;
  ctx.stroke(body);
  if (line) {
    ctx.lineWidth = kind === "eyes" ? 2.4 : 1.4;
    ctx.stroke(new Path2D(line));
  }
}

function caption(ctx: CanvasRenderingContext2D, edit: Edit, W: number, H: number, time: number) {
  const now = edit.captions.findLast((item) => item.at <= time + 0.001);
  if (!now?.text.trim()) return;
  const size = Math.min(W, H) * 0.062;
  const style = {
    text: now.text.trim(),
    font: "plain" as const,
    size,
    color: "#ffffff",
    backing: edit.captionStyle,
    accent: edit.accent,
    room: W * ROOM,
  };
  const { height } = words(measuring(), style, true);
  const y = { top: H * 0.1 + height / 2, middle: H / 2, bottom: H * 0.9 - height / 2 }[edit.captionPlace];
  ctx.save();
  ctx.translate(W / 2, y);
  words(ctx, style);
  ctx.restore();
}
