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
      {/* 2 across, or 1 when large text needs the room. */}
      <div className="grid grid-cols-[repeat(auto-fill,minmax(max(8rem,calc((100%-0.5rem)/2)),1fr))] gap-2">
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
