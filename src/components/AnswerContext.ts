"use client";

import { createContext } from "react";

/**
 * Lets a page keep track of the picked answer itself, instead of each ChoiceList remembering
 * its own. A test needs that to count answers, save them and try again if the Wi-Fi drops.
 * Without one of these around it, ChoiceList works by itself.
 *
 * The answer is a letter, or what they typed.
 */
export const AnswerContext = createContext<{
  selected: string | null;
  onSelect: (answer: string | null) => void;
} | null>(null);
