"use client";

import type { TestDetails } from "@/lib/csv-file";
import type { SOURCE_LEVELS } from "@/lib/source-levels";

const CONTEST_NAMES: Record<(typeof SOURCE_LEVELS)[number], string> = {
  regional: "Regional",
  statewide: "Statewide",
  state_convention: "State Convention",
  nationals: "Nationals",
  invitational: "Invitational",
  amc: "AMC",
  prep: "Prep test",
};

// text-base (16px): iPhones zoom the page in if a box is any smaller.
const BOX = "min-h-11 w-full min-w-0 rounded-lg border border-muted bg-surface px-3 text-base";

// What a spreadsheet of questions can't say about itself. JSON files don't need this.
export function DetailsForm({
  details,
  divisions,
  onChange,
  onSubmit,
  showButton,
  busy,
}: {
  details: TestDetails;
  /** Their names. */
  divisions: string[];
  onChange: (details: TestDetails) => void;
  onSubmit: () => void;
  showButton: boolean;
  busy: boolean;
}) {
  const set = (change: Partial<TestDetails>) => onChange({ ...details, ...change });

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
      className="flex flex-col gap-4 rounded-lg border border-line bg-surface p-4"
    >
      <h2 className="text-lg font-semibold">About these questions</h2>
      {/* Nothing changes while the server is busy, or it could save under the old details. */}
      <fieldset disabled={busy} className="flex min-w-0 flex-col gap-4">
        <label className="flex flex-col gap-1">
          <span className="font-semibold">Name</span>
          <span className="text-sm text-muted">
            Such as “Trig quiz 1”. Use the same name again later to update these questions.
          </span>
          <input
            required
            maxLength={100}
            value={details.name}
            onChange={(event) => set({ name: event.target.value })}
            className={BOX}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-semibold">Division</span>
          <select
            required
            value={details.division}
            onChange={(event) => set({ division: event.target.value })}
            className={BOX}
          >
            <option value="">Pick a division</option>
            {divisions.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="flex min-w-0 flex-col gap-1">
            <span className="font-semibold">Contest</span>
            <select
              value={details.level}
              onChange={(event) => set({ level: event.target.value })}
              className={BOX}
            >
              <option value="">None</option>
              {Object.entries(CONTEST_NAMES).map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex min-w-0 flex-col gap-1">
            <span className="font-semibold">Year (optional)</span>
            <input
              inputMode="numeric"
              maxLength={4}
              value={details.year}
              onChange={(event) => set({ year: event.target.value })}
              className={BOX}
            />
          </label>
        </div>
        {(details.level === "regional" || details.level === "statewide") && (
          <p className="text-sm text-muted">
            Put the month in the name, such as “January”, so students can find it by month.
          </p>
        )}
        {showButton && (
          <button
            type="submit"
            className="min-h-11 rounded-lg bg-accent px-4 font-semibold text-on-accent disabled:opacity-60"
          >
            {busy ? "One moment…" : "Preview questions"}
          </button>
        )}
      </fieldset>
    </form>
  );
}
