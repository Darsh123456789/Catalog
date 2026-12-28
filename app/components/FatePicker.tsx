"use client";

import { useState, useTransition } from "react";
import { takeApart, type Fate } from "@/app/actions/catalogs";
import { decide } from "@/app/actions/posts";
import { Icon } from "@/app/components/Icon";
import type { FormState } from "@/types/database";

export type SortCard = { id: string; caption: string | null; photo: string | null; video: boolean };

const fates: { value: Fate; label: string; all: string }[] = [
  { value: "everyone", label: "Show", all: "Show all" },
  { value: "me", label: "Only me", all: "Keep all to me" },
  { value: "delete", label: "Delete", all: "Delete all" },
];

/** What happens to each card, one by one or all at once. */
function FatePicker({
  cards,
  chosen,
  onChange,
}: {
  cards: SortCard[];
  chosen: Record<string, Fate>;
  onChange: (chosen: Record<string, Fate>) => void;
}) {
  return (
    <div>
      {cards.length > 1 ? (
        <div className="mb-3 flex flex-wrap gap-2">
          {fates.map(({ value, all }) => (
            <button
              key={value}
              type="button"
              className="btn btn-quiet"
              onClick={() => onChange(Object.fromEntries(cards.map((card) => [card.id, value])))}
            >
              {all}
            </button>
          ))}
        </div>
      ) : null}
      <ul className="border-t border-line">
        {cards.map((card) => (
          <li key={card.id} className="flex items-center gap-3 border-b border-line py-2">
            <span className="relative block h-16 w-[52px] shrink-0 overflow-hidden bg-wash">
              {card.photo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={card.photo} alt="" loading="lazy" className="size-full object-cover" />
              ) : (
                <span className="line-clamp-4 break-words p-1 text-[9px] leading-tight">{card.caption}</span>
              )}
              {card.video ? <Icon name="play" className="absolute bottom-0 left-0 size-5 bg-paper p-1" /> : null}
            </span>
            <fieldset className="min-w-0 flex-1">
              <legend className="mb-1 w-full truncate">{card.caption || (card.video ? "A video" : "A photo")}</legend>
              <div className="grid max-w-sm grid-cols-3 gap-0.5">
                {fates.map(({ value, label }) => (
                  <label
                    key={value}
                    className="grid min-h-11 cursor-pointer place-items-center bg-track px-1 text-center transition-colors duration-150 has-checked:bg-tab has-checked:font-medium has-checked:text-on-tab has-focus-visible:outline-2 has-focus-visible:outline-ink"
                  >
                    <input
                      type="radio"
                      name={`fate-${card.id}`}
                      checked={chosen[card.id] === value}
                      onChange={() => onChange({ ...chosen, [card.id]: value })}
                      className="sr-only"
                    />
                    {label}
                  </label>
                ))}
              </div>
            </fieldset>
          </li>
        ))}
      </ul>
    </div>
  );
}

const count = (n: number) => `${n} ${n === 1 ? "card" : "cards"}`;
const summary = (chosen: Record<string, Fate>) => {
  const of = (fate: Fate) => Object.values(chosen).filter((value) => value === fate).length;
  return [
    of("everyone") ? `${count(of("everyone"))} shown to your regulars` : "",
    of("me") ? `${count(of("me"))} only for you` : "",
    of("delete") ? `${count(of("delete"))} deleted for good` : "",
  ]
    .filter(Boolean)
    .join(", ");
};

/** Deleting a catalog: first what happens to your cards in it, then the catalog goes. */
export function TakeApart({
  catalogId,
  cards,
  others,
  hidden,
}: {
  catalogId: string;
  cards: SortCard[];
  /** Whether anyone else could have cards inside. */
  others: boolean;
  /** Private or sealed, so its cards weren't out in the open. */
  hidden: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<Record<string, Fate>>(() =>
    Object.fromEntries(cards.map((card) => [card.id, hidden ? "me" : "everyone"])),
  );
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  if (!open) {
    return (
      <button type="button" className="btn btn-quiet text-alert" onClick={() => setOpen(true)}>
        Delete catalog
      </button>
    );
  }
  const deleting = Object.values(chosen).includes("delete");
  return (
    <section className="mt-3 w-full">
      <h2 className="subtitle">Delete this catalog</h2>
      <p className="mb-4 mt-1 text-muted">
        {cards.length
          ? hidden
            ? "The cards in here have been hidden. Decide what happens to each of yours."
            : "Decide what happens to each of your cards."
          : "None of your cards are in here."}
        {others ? " Cards from other people go back to them, and they decide about their own." : ""}
      </p>
      {cards.length ? <FatePicker cards={cards} chosen={chosen} onChange={setChosen} /> : null}
      {cards.length ? (
        <p role="status" className="mt-3">
          {summary(chosen)}.
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="mt-2 text-alert">
          {error}
        </p>
      ) : null}
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={pending}
          className="btn bg-alert text-paper"
          onClick={() => start(async () => setError((await takeApart(catalogId, chosen))?.error))}
        >
          {pending ? "Deleting…" : deleting ? "Delete catalog and those cards" : "Delete catalog"}
        </button>
        <button type="button" className="btn btn-quiet" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </section>
  );
}

/** Your cards that came back from someone else's catalog. */
export function DecideReturned({ cards }: { cards: SortCard[] }) {
  const [chosen, setChosen] = useState<Record<string, Fate>>(() =>
    Object.fromEntries(cards.map((card) => [card.id, "me"])),
  );
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  async function save(): Promise<FormState> {
    for (const { value } of fates) {
      const ids = cards.filter((card) => chosen[card.id] === value).map((card) => card.id);
      const result = ids.length ? await decide(ids, value) : {};
      if (result.error) return result;
    }
    return {};
  }
  return (
    <div className="px-3 md:px-0">
      <FatePicker cards={cards} chosen={chosen} onChange={setChosen} />
      <p role="status" className="mt-3">
        {summary(chosen)}.
      </p>
      {error ? (
        <p role="alert" className="mt-2 text-alert">
          {error}
        </p>
      ) : null}
      <button
        type="button"
        disabled={pending}
        className="btn btn-main mt-4"
        onClick={() => start(async () => setError((await save()).error))}
      >
        {pending ? "Saving…" : "Save"}
      </button>
    </div>
  );
}
