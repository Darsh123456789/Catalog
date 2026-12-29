import type { Lettering } from "@/types/database";

export const LETTERINGS = { plain: "Plain", hand: "Handwritten", type: "Typewriter", book: "Book" } as const;

/** Size and lettering for the words on a card. Handwriting runs small, so it's set bigger. */
export function lettered(lettering: Lettering | null, long: boolean) {
  if (lettering === "hand") return long ? "hand text-[21px] leading-snug" : "hand text-[34px] leading-[1.12] lg:text-[38px]";
  if (lettering === "type") return long ? "type text-[15px]" : "type text-[21px] leading-[1.35] lg:text-[23px]";
  if (lettering === "book") return long ? "book text-[17px] leading-relaxed" : "book text-[27px] leading-[1.24] tracking-[-0.01em] lg:text-[30px]";
  return long ? "text-base" : "text-[25px] font-light leading-[1.24] tracking-[-0.02em] lg:text-[28px]";
}
