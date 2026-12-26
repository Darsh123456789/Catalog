import { startTransition, type FormEvent } from "react";

/**
 * Submits to an action without React's automatic form reset, so a mistake
 * doesn't wipe what the person typed. Use with `action` on the same form.
 */
export const keepValues = (action: (form: FormData) => void) => (event: FormEvent<HTMLFormElement>) => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  startTransition(() => action(form));
};
