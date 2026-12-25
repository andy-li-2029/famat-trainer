// The shape of a question as the display components see it.
// (The database tables come in task 1.3; this is only what gets shown.)

export const CHOICE_LETTERS = ["A", "B", "C", "D", "E"] as const;
export type ChoiceLetter = (typeof CHOICE_LETTERS)[number];

/**
 * Everything a student may see BEFORE answering.
 * On purpose, it has no correct answer and no solution: those are a separate
 * type (QuestionAnswer) that is only sent after the student submits, so a
 * student can't find the answer by inspecting the page.
 */
export type QuestionForDisplay = {
  id: string;
  /** Text a group of questions shares ("Use this for #21-22"). Markdown + LaTeX. */
  sharedStem?: string | null;
  /** Markdown + LaTeX, e.g. "Find $x$ if $2x + 3 = 11$." */
  prompt: string;
  /** Up to five choices, A–E. Each text is Markdown + LaTeX. */
  choices: { letter: ChoiceLetter; text: string }[];
  /** Diagrams shown under the prompt (see question-images.ts). */
  images: { src: string; alt?: string }[];
};

/** Sent only AFTER the student submits (or to coaches/admins). */
export type QuestionAnswer = {
  correct: ChoiceLetter;
  /** Markdown + LaTeX. Optional: not every question has a written solution. */
  solution?: string | null;
};
