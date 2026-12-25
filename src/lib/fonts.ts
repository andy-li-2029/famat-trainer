import { Comic_Neue, Lexend, Patrick_Hand, Tinos } from "next/font/google";

// Fonts students can pick on the Me page. Next.js downloads these when the app is *built* and
// serves them from our own site, so students' devices never contact Google.
//
// preload: false means a device only downloads a font once something on screen uses it. The
// other choices (Standard, Book, Times on most devices) are already built into the device.
//
// Each one sets a CSS variable, which globals.css uses.

const lexend = Lexend({ subsets: ["latin"], preload: false, variable: "--font-lexend" });

const patrickHand = Patrick_Hand({
  weight: "400",
  subsets: ["latin"],
  preload: false,
  variable: "--font-patrick-hand",
});

const comicNeue = Comic_Neue({
  weight: ["400", "700"],
  subsets: ["latin"],
  preload: false,
  variable: "--font-comic-neue",
});

// A free lookalike with the same letter widths, for devices without Times New Roman.
const tinos = Tinos({
  weight: ["400", "700"],
  subsets: ["latin"],
  preload: false,
  variable: "--font-tinos",
});

/** Goes on <html>, so every page can use the variables. */
export const FONT_VARIABLES = [lexend, patrickHand, comicNeue, tinos]
  .map((font) => font.variable)
  .join(" ");
