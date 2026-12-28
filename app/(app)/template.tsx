import { ViewTransition } from "react";

const ways = { "to-right": "to-right", "to-left": "to-left", deeper: "deeper", default: "settle" };

/**
 * Remounts on every navigation, so pages move the way you did: sideways between the main
 * tabs, up into a card, and a soft fade for everything else.
 */
export default function Template({ children }: { children: React.ReactNode }) {
  return (
    <ViewTransition enter={ways} exit={ways} default="none">
      <div>{children}</div>
    </ViewTransition>
  );
}
