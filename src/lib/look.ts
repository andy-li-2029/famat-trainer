// How the app looks: theme (colors), font and text size. Shared by the pickers on the Me page,
// the watcher and the startup script in the root layout.
//
// Each choice is saved in this browser only (localStorage), not in the database. The page shows
// it as an attribute on <html>, like data-theme="sage", and globals.css does the rest.
//
// To add a theme or font: add it to the list here, then add its block in globals.css.

export const THEMES = [
  { value: "notebook", label: "Notebook", dark: false },
  { value: "paper", label: "Paper", dark: false },
  { value: "newsprint", label: "Newsprint", dark: false },
  { value: "sage", label: "Sage", dark: false },
  { value: "lagoon", label: "Lagoon", dark: false },
  { value: "chalkboard", label: "Chalkboard", dark: true },
  { value: "graphite", label: "Graphite", dark: true },
  { value: "blackout", label: "Blackout", dark: true },
  { value: "forest", label: "Forest", dark: true },
  { value: "terminal", label: "Terminal", dark: true },
];

export const FONTS = [
  { value: "standard", label: "Standard" },
  { value: "book", label: "Book" },
  { value: "times", label: "Times" },
  { value: "wide", label: "Wide" },
  { value: "handwritten", label: "Handwritten" },
  { value: "comic", label: "Comic" },
];

export const SIZES = [
  { value: "normal", label: "Normal" },
  { value: "large", label: "Large" },
  { value: "extra-large", label: "Extra large" },
];

export const LIGHT_THEMES = THEMES.filter(({ dark }) => !dark);
export const DARK_THEMES = THEMES.filter(({ dark }) => dark);

/** Follow the device: the student's "light" theme when it's in light mode, "dark" in dark mode. */
export const MATCH_DEVICE = "system";

/** "light" and "dark" are the two themes MATCH_DEVICE switches between. */
export type LookSetting = "theme" | "light" | "dark" | "font" | "size";

const values = (options: { value: string }[]) => options.map(({ value }) => value);

/** What can be saved for each setting. Anything else counts as nothing saved. */
const ALLOWED: Record<LookSetting, string[]> = {
  theme: values(THEMES),
  light: values(LIGHT_THEMES),
  dark: values(DARK_THEMES),
  font: values(FONTS),
  size: values(SIZES),
};

/** What someone gets if they never picked. */
const DEFAULTS: Record<LookSetting, string> = {
  theme: MATCH_DEVICE,
  light: "notebook",
  dark: "chalkboard",
  font: "standard",
  size: "normal",
};

const storageKey = (setting: LookSetting) => `famat-${setting}`;
const DARK_QUERY = "(prefers-color-scheme: dark)";
// Fired after the student picks something, so other components can update.
const CHANGE_EVENT = "famat-look-change";

/** The student's saved choice, or the default if nothing is saved. */
export function readChoice(setting: LookSetting): string {
  try {
    const saved = localStorage.getItem(storageKey(setting));
    if (saved && ALLOWED[setting].includes(saved)) return saved;
  } catch {
    // localStorage can be blocked (e.g. strict privacy settings).
  }
  return DEFAULTS[setting];
}

/** Shows the saved choices by setting data-theme, data-font and data-size on <html>. */
export function applyLook() {
  show("theme", readChoice("theme"));
  show("font", readChoice("font"));
  show("size", readChoice("size"));
}

function show(setting: "theme" | "font" | "size", choice: string) {
  const device = () => readChoice(window.matchMedia(DARK_QUERY).matches ? "dark" : "light");
  document.documentElement.setAttribute(
    `data-${setting}`,
    choice === MATCH_DEVICE ? device() : choice,
  );
}

/** Saves a new choice, shows it, and tells the rest of the page. */
export function saveChoice(setting: LookSetting, choice: string) {
  try {
    if (choice === DEFAULTS[setting]) localStorage.removeItem(storageKey(setting));
    else localStorage.setItem(storageKey(setting), choice);
  } catch {
    // Can't save: it still changes for this visit.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
  // After the event, because LookWatcher shows what's saved, and maybe nothing could be.
  if (setting !== "light" && setting !== "dark") show(setting, choice);
}

/**
 * Calls onChange when the look might have changed: the student picked something, another tab
 * saved something, or the device switched light/dark.
 * Returns a function that stops listening.
 */
export function subscribeToLook(onChange: () => void) {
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

// Runs in <head> before the page is drawn, so there's no flash of the wrong look. It must be
// plain, self-contained JavaScript (it can't import code), so it repeats what applyLook does.
export const LOOK_STARTUP_SCRIPT = `(function(){try{var a=${JSON.stringify(ALLOWED)},v=${JSON.stringify(DEFAULTS)},s;for(s in a){var c=localStorage.getItem("famat-"+s);if(a[s].indexOf(c)>=0)v[s]=c}if(v.theme==="${MATCH_DEVICE}")v.theme=window.matchMedia("${DARK_QUERY}").matches?v.dark:v.light;["theme","font","size"].forEach(function(s){document.documentElement.setAttribute("data-"+s,v[s])})}catch(e){}})()`;
