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
  /** Up to five choices, A–E. Each text is Markdown + LaTeX. Null means they type the answer. */
  choices: { letter: ChoiceLetter; text: string }[] | null;
  /** Diagrams shown under the prompt (see question-images.ts). */
  images: { src: string; alt?: string }[];
};

/** The right answer to a question where students type it. */
export type TypedAnswer = {
  /** Usually just one, written the way a student would type it. */
  accepted: string[];
  /** The question asks for a certain form, so other forms of the same value are wrong. */
  exactForm: boolean;
};

/** Sent only AFTER the student submits (or to coaches/admins). */
export type QuestionAnswer = {
  correct: ChoiceLetter | TypedAnswer;
  /** Markdown + LaTeX. Optional: not every question has a written solution. */
  solution?: string | null;
};

/** The choices in the database are a plain list: the first is A, the second is B, and so on. */
export const withLetters = (choices: string[] | null) =>
  choices && choices.map((text, i) => ({ letter: CHOICE_LETTERS[i], text }));

/** A row of the question_answers table. */
export type AnswerRow = {
  correct_choice: ChoiceLetter | null;
  accepted_answers: string[] | null;
  exact_form: boolean;
};
export const ANSWER_COLUMNS = "correct_choice, accepted_answers, exact_form";

/** Every row has a letter or a list of typed answers. The database makes sure. */
export const toCorrect = (row: AnswerRow): QuestionAnswer["correct"] =>
  row.correct_choice ?? { accepted: row.accepted_answers ?? [], exactForm: row.exact_form };
