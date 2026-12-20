// Theme logic shared by the theme picker, the theme watcher and the
// startup script in the root layout.
//
// A student *chooses* "notebook", "chalkboard" or "system" (match my device).
// The page always *shows* one real theme: "notebook" or "chalkboard".
// The shown theme is set as data-theme on <html>, and globals.css picks
// the colors from it.

export type ThemeChoice = "notebook" | "chalkboard" | "system";
export type ThemeName = "notebook" | "chalkboard";

// Saved in this browser only (localStorage), not in the database.
const STORAGE_KEY = "famat-theme";
const DARK_QUERY = "(prefers-color-scheme: dark)";
// Fired after the student picks a theme, so other components can update.
const CHANGE_EVENT = "famat-theme-change";

export const THEME_OPTIONS: { value: ThemeChoice; label: string }[] = [
  { value: "notebook", label: "Notebook (light)" },
  { value: "chalkboard", label: "Chalkboard (dark)" },
  { value: "system", label: "Match my device" },
];

/** The student's saved choice. "system" if nothing is saved. */
export function readThemeChoice(): ThemeChoice {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved === "notebook" || saved === "chalkboard" ? saved : "system";
  } catch {
    // localStorage can be blocked (e.g. strict privacy settings).
    return "system";
  }
}

/** Turns a choice into the theme to show, asking the device for "system". */
function resolveTheme(choice: ThemeChoice): ThemeName {
  if (choice !== "system") return choice;
  return window.matchMedia(DARK_QUERY).matches ? "chalkboard" : "notebook";
}

/** Shows the theme for this choice by setting data-theme on <html>. */
export function applyTheme(choice: ThemeChoice) {
  document.documentElement.setAttribute("data-theme", resolveTheme(choice));
}

/** Saves a new choice, shows it, and tells the rest of the page. */
export function saveThemeChoice(choice: ThemeChoice) {
  try {
    if (choice === "system") localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, choice);
  } catch {
    // Can't save: the theme still changes for this visit.
  }
  applyTheme(choice);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/**
 * Calls onChange when the theme might have changed: the student picked one,
 * another tab saved one, or the device switched light/dark.
 * Returns a function that stops listening.
 */
export function subscribeToTheme(onChange: () => void) {
  const media = window.matchMedia(DARK_QUERY);
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  media.addEventListener("change", onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
    media.removeEventListener("change", onChange);
  };
}

// Runs in <head> before the page is drawn, so there's no flash of the wrong
// theme. It must be plain, self-contained JavaScript (it can't import code),
// so it repeats the logic of readThemeChoice + resolveTheme above.
export const THEME_STARTUP_SCRIPT = `(function(){try{var c=localStorage.getItem("${STORAGE_KEY}");var t=c==="notebook"||c==="chalkboard"?c:(window.matchMedia("${DARK_QUERY}").matches?"chalkboard":"notebook");document.documentElement.setAttribute("data-theme",t)}catch(e){}})()`;
