import { Logo } from "@/app/components/Logo";
import { LOGO_SIZE } from "@/lib/arrival";

/**
 * The last picture of the login animation, held while the first page opens and then
 * faded away. Pure CSS, shown only when lib/look.ts finds someone has just logged in.
 */
export function Splash() {
  return (
    <div aria-hidden="true" className="splash">
      <ArrivalLogo />
      <p className="title absolute inset-x-0 text-center" style={{ top: `calc(50% - 34px + ${LOGO_SIZE / 2 + 28}px)` }}>
        Keep your friends in the loop.
      </p>
    </div>
  );
}

/** The logo, dead center and a little up. Both ends of the animation use this one. */
export function ArrivalLogo({ waiting = false }: { waiting?: boolean }) {
  return (
    <span className="absolute left-1/2 top-[calc(50%-34px)] -translate-x-1/2 -translate-y-1/2">
      <Logo data-arrive="logo" className={`block size-[132px] ${waiting ? "invisible" : ""}`} />
    </span>
  );
}
