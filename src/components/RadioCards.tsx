export type RadioCard = { value: string; label: string; note: string; disabled?: boolean };

/** Pick one: a grid of big boxes. Real radio buttons inside labels, so keyboards and screen
 *  readers just work. */
export function RadioCards({
  legend,
  name,
  cards,
  selected,
}: {
  legend: string;
  name: string;
  cards: RadioCard[];
  selected?: string;
}) {
  return (
    <fieldset>
      <legend className="mb-2 font-semibold">{legend}</legend>
      <div className="grid grid-cols-2 gap-2">
        {cards.map(({ value, label, note, disabled = false }) => (
          <label
            key={value}
            className={`flex min-h-14 flex-col justify-center rounded-lg border border-line bg-surface px-3 py-2 has-checked:border-accent has-checked:bg-accent has-checked:text-on-accent has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent ${
              disabled ? "border-dashed text-muted" : "cursor-pointer"
            }`}
          >
            <input
              type="radio"
              name={name}
              value={value}
              required
              disabled={disabled}
              defaultChecked={value === selected}
              className="sr-only"
            />
            <span className="font-semibold">{label}</span>
            <span className="text-sm">{note}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
