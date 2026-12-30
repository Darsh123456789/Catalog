"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef } from "react";
import { Icon } from "@/app/components/Icon";
import { Confirm } from "@/app/components/MenuParts";
import { Sheet } from "@/app/components/Sheet";
import type { Trail } from "@/lib/look";

/** Pages you fill in and leave. Going back shouldn't land on one you've finished with. */
const FORM = /\/(new|edit|manage)$|^\/(create|sticky|import|welcome)$/;

/** How many pages back the last different place is, or 0 when you came from outside. */
function stepsBack() {
  const { at, paths } = (window as { catalogsTrail?: Trail }).catalogsTrail ?? { at: 0, paths: [] };
  for (let i = at - 1; i >= 0; i--) {
    // Another part of the same page, like the tabs on a profile, isn't somewhere else.
    if (paths[i] && paths[i] !== location.pathname && !FORM.test(paths[i])) return at - i;
  }
  return 0;
}

/** Goes back to where you were, at the same spot on the page. Without one, goes to `home`. */
function useGoBack() {
  const router = useRouter();
  return (home = "/") => {
    const steps = stepsBack();
    if (steps) history.go(-steps);
    else router.push(home);
  };
}

/** The small arrow on a card, a catalog, a profile or a booth. `over` is for on top of a photo. */
export function BackLink({ home = "/", over = false, className = "" }: { home?: string; over?: boolean; className?: string }) {
  const goBack = useGoBack();
  return (
    <Link
      href={home}
      aria-label="Back"
      onClick={(event) => {
        // Opening it in a new tab is still a plain link.
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        goBack(home);
      }}
      className={`grid size-11 shrink-0 place-items-center hover:bg-wash ${over ? "absolute left-0 top-0 z-10 bg-paper" : ""} ${className}`}
    >
      <Icon name="left" className="size-[22px]" />
    </Link>
  );
}

/** Closes a page you were filling in. Asks first when `unsaved`, and then `onDrop` clears it. */
export function CloseButton({ unsaved, question, onDrop }: { unsaved: boolean; question: string; onDrop: () => void }) {
  const goBack = useGoBack();
  const sheet = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        type="button"
        aria-label="Close"
        onClick={() => (unsaved ? sheet.current?.showModal() : goBack())}
        className="grid size-11 place-items-center hover:bg-wash"
      >
        <Icon name="close" className="size-[22px]" />
      </button>
      <Sheet label="Close" sheet={sheet}>
        <Confirm
          question={question}
          yes="Throw it away"
          pending={false}
          onYes={() => {
            sheet.current?.close();
            onDrop();
            goBack();
          }}
          onNo={() => sheet.current?.close()}
        />
      </Sheet>
    </>
  );
}
