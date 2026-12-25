"use client";

import { Fragment, useSyncExternalStore, type ReactNode } from "react";
import {
  DARK_THEMES,
  FONTS,
  LIGHT_THEMES,
  MATCH_DEVICE,
  SIZES,
  THEMES,
  readChoice,
  saveChoice,
  subscribeToLook,
  type LookSetting,
} from "@/lib/look";

type Option = { value: string; label: string; note?: string };

const THEME_OPTIONS: Option[] = [
  { value: MATCH_DEVICE, label: "Match my device", note: "One theme for light mode, one for dark" },
  ...THEMES.map(({ value, label, dark }) => ({ value, label, note: dark ? "Dark" : "Light" })),
];

/** Theme, font and text size. A choice shows right away and is saved in this browser. */
export function LookPicker() {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-lg font-semibold">Look</h2>
      <Picker setting="theme" title="Theme" options={THEME_OPTIONS} />
      <Picker setting="font" title="Font" options={FONTS}>
        <p className="text-sm text-muted">Math always keeps its own font.</p>
      </Picker>
      <Picker setting="size" title="Text size" options={SIZES} />
      <p className="text-sm text-muted">Saved on this device only.</p>
    </section>
  );
}

/** The saved choice, kept up to date. */
function useChoice(setting: LookSetting) {
  // The server can't see localStorage, so it renders nothing selected (null).
  // Once the page loads in the browser, the saved choice gets selected.
  return useSyncExternalStore(
    subscribeToLook,
    () => readChoice(setting),
    () => null,
  );
}

/** Which two themes "Match my device" switches between. */
function DeviceThemes() {
  return (
    <div className="col-span-full flex flex-wrap gap-3">
      <DeviceTheme setting="light" label="In light mode" themes={LIGHT_THEMES} />
      <DeviceTheme setting="dark" label="In dark mode" themes={DARK_THEMES} />
    </div>
  );
}

function DeviceTheme({
  setting,
  label,
  themes,
}: {
  setting: "light" | "dark";
  label: string;
  themes: Option[];
}) {
  return (
    <label className="flex min-w-32 flex-1 flex-col gap-1 text-sm font-semibold">
      {label}
      <select
        value={useChoice(setting) ?? undefined}
        onChange={(event) => saveChoice(setting, event.target.value)}
        className="min-h-11 rounded-lg border border-muted bg-surface px-3 text-base font-normal"
      >
        {themes.map((theme) => (
          <option key={theme.value} value={theme.value}>
            {theme.label}
          </option>
        ))}
      </select>
    </label>
  );
}

/**
 * One setting, closed until it's tapped. Closed also saves data: a font is only downloaded once
 * its card is on screen. Inside are real radio buttons in labels, so keyboards and screen
 * readers work for free.
 */
function Picker({
  setting,
  title,
  options,
  children,
}: {
  setting: LookSetting;
  title: string;
  options: Option[];
  children?: ReactNode;
}) {
  const choice = useChoice(setting);

  return (
    <details className="rounded-lg border border-line bg-surface">
      <summary className="min-h-11 cursor-pointer px-4 py-2.5">
        <span className="font-semibold">{title}</span>
        <span className="text-muted"> · {options.find(({ value }) => value === choice)?.label}</span>
      </summary>
      <fieldset className="flex flex-col gap-2 px-4 pb-4">
        <legend className="sr-only">{title}</legend>
        {children}
        {/* Up to 3 across, or fewer when the text needs more room than that. */}
        <div className="grid grid-cols-[repeat(auto-fill,minmax(max(8.5rem,calc((100%-1rem)/3)),1fr))] gap-2">
          {options.map(({ value, label, note }) => (
            <Fragment key={value}>
              <label
                // Each card wears its own theme or font, so it's also the preview.
                {...(setting !== "size" && value !== MATCH_DEVICE && { [`data-${setting}`]: value })}
                className={`flex min-h-14 cursor-pointer items-center justify-between gap-2 rounded-lg border-2 border-line bg-page px-3 py-2 font-sans text-ink has-checked:border-accent has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent ${
                  value === MATCH_DEVICE ? "col-span-full" : ""
                }`}
              >
                <input
                  type="radio"
                  name={setting}
                  value={value}
                  checked={choice === value}
                  onChange={() => saveChoice(setting, value)}
                  className="peer sr-only"
                />
                <span>
                  <span className="block font-semibold">{label}</span>
                  {note && <span className="block text-sm text-muted">{note}</span>}
                </span>
                {/* A check once it's picked. Theme cards always show the dot, because it's also
                    a sample of the theme's highlight color. */}
                <span
                  aria-hidden
                  className={`flex size-6 shrink-0 items-center justify-center rounded-full bg-accent text-sm text-transparent peer-checked:visible peer-checked:text-on-accent ${
                    setting === "theme" ? "" : "invisible"
                  }`}
                >
                  ✓
                </span>
              </label>
              {value === MATCH_DEVICE && choice === MATCH_DEVICE && <DeviceThemes />}
            </Fragment>
          ))}
        </div>
      </fieldset>
    </details>
  );
}
