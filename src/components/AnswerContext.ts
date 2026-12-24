"use client";

import { createContext } from "react";
import type { ChoiceLetter } from "@/lib/question";

/**
 * Lets a page keep track of the picked answer itself, instead of each ChoiceList remembering
 * its own. A test needs that to count answers, save them and try again if the Wi-Fi drops.
 * Without one of these around it, ChoiceList works by itself.
 */
export const AnswerContext = createContext<{
  selected: ChoiceLetter | null;
  onSelect: (letter: ChoiceLetter | null) => void;
} | null>(null);
