import { COLORS, type Color } from "@/lib/look";

/** Pick a color. Works in a plain form, or with `onChange`. */
export function Swatches({
  label,
  name,
  value,
  start,
  none,
  onChange,
}: {
  label: string;
  name: string;
  /** Set when something else keeps track of it. */
  value?: Color | "";
  start?: Color | "";
  /** What it's called when none is picked. Leave it out if one always is. */
  none?: string;
  onChange?: (color: Color | "") => void;
}) {
  const options = [...(none ? [["", none, null] as const] : []), ...(Object.keys(COLORS) as Color[]).map((id) => [id, ...COLORS[id]] as const)];
  return (
    <fieldset>
      <legend className="mb-1.5 font-medium">{label}</legend>
      <div className="-ml-2 flex flex-wrap">
        {options.map(([id, title, swatch]) => (
          <label key={id} title={title} className="grid h-12 min-w-12 cursor-pointer place-items-center has-focus-visible:outline-2 has-focus-visible:outline-ink">
            <input
              type="radio"
              name={name}
              value={id}
              {...(onChange ? { checked: value === id, onChange: () => onChange(id) } : { defaultChecked: (start ?? "") === id })}
              className="peer sr-only"
            />
            {swatch ? (
              <>
                <span className="sr-only">{title}</span>
                <span className="size-8 rounded-full border border-muted outline-offset-2 outline-ink peer-checked:border-transparent peer-checked:outline-2" style={{ backgroundColor: swatch }} />
              </>
            ) : (
              <span className="mx-2 grid h-8 place-items-center border border-muted px-2.5 text-[13px] peer-checked:border-ink peer-checked:font-medium peer-checked:outline-1 peer-checked:outline-ink">{title}</span>
            )}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** One of a few. Big enough to tap, and it says what it is. */
export function Choice<T extends string>({
  legend,
  name,
  options,
  value,
  start,
  onChange,
}: {
  legend: string;
  name: string;
  options: readonly (readonly [T, string])[];
  value?: T;
  start?: T;
  onChange?: (value: T) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-1.5 font-medium">{legend}</legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map(([id, label]) => (
          <label
            key={id}
            className="grid min-h-11 cursor-pointer place-items-center bg-track px-3.5 hover:bg-line has-checked:bg-tab has-checked:font-medium has-checked:text-on-tab has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink"
          >
            <input
              type="radio"
              name={name}
              value={id}
              {...(onChange ? { checked: value === id, onChange: () => onChange(id) } : { defaultChecked: start === id })}
              className="sr-only"
            />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
