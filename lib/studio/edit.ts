import type { LensName } from "@/lib/lens";
import type { ReactionKind } from "@/lib/reactions";

/** Everything someone has done to a photo or video. The original is never touched. */
export type Edit = {
  filter: LensName;
  /** 0 to 1. */
  strength: number;
  adjust: Adjust;
  shape: Shape;
  zoom: number;
  /** Where the picture sits in its shape, from -1 to 1. */
  x: number;
  y: number;
  /** Quarter turns. */
  turns: number;
  mirror: boolean;
  frame: Frame;
  /** What a "Card" frame says on its tab. */
  frameText: string;
  /** The accent color when it was made, so it still looks the same if that changes. */
  accent: string;
  items: Item[];
  strokes: Stroke[];
  captions: Caption[];
  captionStyle: Backing;
  captionPlace: "top" | "middle" | "bottom";
  /** The rest is for videos, in seconds of the original. */
  from: number;
  to: number;
  speed: number;
  volume: number;
  cover: number;
};

export const ADJUSTMENTS = {
  light: "Brightness",
  contrast: "Contrast",
  color: "Color",
  warmth: "Warmth",
  fade: "Fade",
  sharp: "Sharpness",
  grain: "Grain",
  edges: "Dark edges",
} as const;
/** Each from -1 to 1, or 0 to 1 where less than none makes no sense. */
export type Adjust = Record<keyof typeof ADJUSTMENTS, number>;
export const ONE_WAY: (keyof Adjust)[] = ["fade", "sharp", "grain", "edges"];

export const SHAPES = {
  whole: ["Original", null],
  tall: ["Tall", 9 / 16],
  card: ["Card", 4 / 5],
  square: ["Square", 1],
  wide: ["Wide", 16 / 9],
} as const;
export type Shape = keyof typeof SHAPES;

export const FRAMES = { none: "None", print: "Print", card: "Card", film: "Film", line: "Line" } as const;
export type Frame = keyof typeof FRAMES;

export const FONTS = {
  plain: ["Plain", '400 100px "Atkinson Hyperlegible Next Variable"'],
  hand: ["Handwritten", '600 100px "Caveat Variable"'],
  type: ["Typewriter", '400 100px "Courier Prime"'],
  book: ["Book", '400 100px "Newsreader Variable"'],
} as const;
export type Font = keyof typeof FONTS;
export const fontAt = (font: Font, size: number) => FONTS[font][1].replace("100px", `${size}px`);

export const BACKINGS = { none: "Just words", strip: "Paper strip", tab: "Tab" } as const;
export type Backing = keyof typeof BACKINGS;

/** How words and stickers arrive in a video. */
export const MOVES = { still: "Just there", pop: "Pop in", rise: "Slide up", type: "Type out" } as const;
export type Move = keyof typeof MOVES;

export const INKS = ["#ffffff", "#1b2420", "#cfdd8b", "#ffcf24", "#a9d3ee", "#f3b8c4", "#cdbdf0", "#f0713f", "#c8322b", "#2f6d55"];

export type Item = {
  id: string;
  /** Middle of it, as a share of the picture. */
  x: number;
  y: number;
  /** Height of one line, as a share of the picture's shorter side. */
  size: number;
  /** Degrees. */
  angle: number;
  color: string;
  move: Move;
  /** When it's on screen in a video. No `to` means until the end. */
  from: number;
  to: number | null;
} & ({ kind: "words"; text: string; font: Font; backing: Backing } | { kind: "sticker"; sticker: ReactionKind });

export type Stroke = { color: string; size: number; points: [number, number][] };
export type Caption = { id: string; text: string; at: number };

export const newEdit = (accent: string): Edit => ({
  filter: "none",
  strength: 1,
  adjust: { light: 0, contrast: 0, color: 0, warmth: 0, fade: 0, sharp: 0, grain: 0, edges: 0 },
  shape: "whole",
  zoom: 1,
  x: 0,
  y: 0,
  turns: 0,
  mirror: false,
  frame: "none",
  frameText: "",
  accent,
  items: [],
  strokes: [],
  captions: [],
  captionStyle: "strip",
  captionPlace: "bottom",
  from: 0,
  to: 0,
  speed: 1,
  volume: 1,
  cover: 0,
});

/** One stretch of filming. A video from the camera can be several, played one after another. */
export type Clip = { blob: Blob; seconds: number; zoom: number; mirror: boolean };
export type Source = { kind: "photo"; blob: Blob } | { kind: "video"; clips: Clip[] };
/** What an edited photo or video was made from, so it can be opened again. */
export type Made = { source: Source; edit: Edit };

export const lengthOf = (clips: Clip[]) => clips.reduce((sum, clip) => sum + clip.seconds, 0);

/** Spreads captions over a stretch of video, giving longer ones more time. */
export function spread(lines: string[], from: number, to: number): Caption[] {
  const weights = lines.map((line) => line.length + 12);
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let at = from;
  return lines.map((text, i) => {
    const caption = { id: crypto.randomUUID(), text, at: Math.round(at * 10) / 10 };
    at += ((to - from) * weights[i]) / total;
    return caption;
  });
}
