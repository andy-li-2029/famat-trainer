"use client";

import { useSyncExternalStore } from "react";
import {
  THEME_OPTIONS,
  readThemeChoice,
  saveThemeChoice,
  subscribeToTheme,
} from "@/lib/theme";

// Three big buttons: Notebook, Chalkboard, Match my device.
// They're real radio buttons inside labels, so keyboards and screen readers
// work for free. The saved choice lives in this browser (localStorage).
export function ThemePicker() {
  // The server can't see localStorage, so it renders nothing selected (null).
  // Once the page loads in the browser, the saved choice gets selected.
  const choice = useSyncExternalStore(
    subscribeToTheme,
    readThemeChoice,
    () => null,
  );

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 font-semibold">Theme</legend>
      {THEME_OPTIONS.map((option) => (
        <label
          key={option.value}
          className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-line bg-surface px-4 has-checked:border-accent has-checked:bg-accent has-checked:text-on-accent has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent"
        >
          <input
            type="radio"
            name="theme"
            value={option.value}
            checked={choice === option.value}
            onChange={() => saveThemeChoice(option.value)}
            className="sr-only"
          />
          {option.label}
        </label>
      ))}
    </fieldset>
  );
}
