import type { Words } from "@/types/database";

export const LETTERINGS = { plain: "Plain", hand: "Handwritten", type: "Typewriter", book: "Book" } as const;
export const PLAIN: Words = { paper: null, lettering: null, size: null, align: null };

// Small, regular and big, for a few words. Handwriting runs small, so it's set bigger.
const short = {
  plain: ["text-[17px] leading-normal", "text-[21px] font-light leading-[1.3] tracking-[-0.015em] lg:text-[23px]", "text-[28px] font-light leading-[1.22] tracking-[-0.02em] lg:text-[32px]"],
  hand: ["hand text-[22px] leading-tight", "hand text-[28px] leading-[1.15] lg:text-[31px]", "hand text-[37px] leading-[1.1] lg:text-[42px]"],
  type: ["type text-[14.5px] leading-normal", "type text-[17.5px] leading-[1.4] lg:text-[19px]", "type text-[23px] leading-[1.35] lg:text-[26px]"],
  book: ["book text-[17px] leading-normal", "book text-[22px] leading-[1.32] tracking-[-0.005em] lg:text-[24px]", "book text-[29px] leading-[1.24] tracking-[-0.01em] lg:text-[33px]"],
};
// More than a few lines, which need to be easy to read first.
const long = {
  plain: ["text-[15px] leading-normal", "text-base", "text-[19px] leading-normal"],
  hand: ["hand text-[19px] leading-snug", "hand text-[21px] leading-snug", "hand text-[26px] leading-snug"],
  type: ["type text-[13.5px]", "type text-[15px]", "type text-[17.5px]"],
  book: ["book text-[15.5px] leading-relaxed", "book text-[17px] leading-relaxed", "book text-[20px] leading-relaxed"],
};

/** Size, lettering and side for the words on a card. */
export function lettered({ lettering, size, align }: Words, isLong: boolean) {
  const step = size === "small" ? 0 : size === "big" ? 2 : 1;
  return `${(isLong ? long : short)[lettering ?? "plain"][step]} ${align === "center" ? "text-center" : align === "left" ? "text-left" : ""}`;
}
