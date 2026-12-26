"use server";

// Server Actions for the question bank. Each one checks who's asking, because anyone can call
// a Server Action directly. The database's rules (RLS) check again when it saves.

import { requireEditor } from "@/lib/account";
import { field } from "@/lib/form-state";
import { CHOICE_LETTERS, toCorrect, type QuestionAnswer } from "@/lib/question";
import { getQuestion } from "@/lib/question-bank";
import { createClient } from "@/lib/supabase/server";
import { answerColumns, readAccepted } from "@/lib/typed-answer.ts";

/** What went wrong, or nothing if it saved. */
export type SaveResult = { error?: string };

const TRY_AGAIN = "Something went wrong. Please try again.";
const GONE = "This question isn't in the bank anymore.";

/** Changes one question in this person's team. */
async function updateQuestion(id: string, values: Record<string, unknown>): Promise<SaveResult> {
  const { team } = await requireEditor();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("questions")
    .update(values)
    .eq("id", id)
    .eq("team_id", team.id)
    .select("id");
  if (error?.message.includes("verified_question_needs_matching_answer")) {
    return { error: "It needs a correct answer first. Tap Edit to add one." };
  }
  if (error) return { error: TRY_AGAIN };
  return data.length === 0 ? { error: GONE } : {};
}

/** The database fills in who verified it and when. */
export async function setVerified(id: string, verified: boolean): Promise<SaveResult> {
  return updateQuestion(id, { verified: verified === true });
}

const isDifficulty = (value: number | null) =>
  value === null || (Number.isInteger(value) && value >= 1 && value <= 5);

/** 1 to 5, or null for "not rated". Rating a question doesn't unverify it. */
export async function setDifficulty(id: string, difficulty: number | null): Promise<SaveResult> {
  if (!isDifficulty(difficulty)) return { error: TRY_AGAIN };
  return updateQuestion(id, { difficulty });
}

/**
 * Saves the edit form. Changing anything a student reads, or the answer, also unverifies the
 * question, so a typo can't go straight to students.
 */
export async function saveQuestion(id: string, form: FormData): Promise<SaveResult> {
  const { team } = await requireEditor();
  const old = await getQuestion(team.id, id);
  if (!old) return { error: GONE };

  // Browsers send line breaks as \r\n. Without this, an unchanged question would look edited.
  const text = (name: string) => field(form, name).replace(/\r\n/g, "\n").trim();

  const prompt = text("prompt");
  if (!prompt) return { error: "The question is empty." };

  const key = old.choices ? readChoices(form, text) : readTypedAnswers(form, text);
  if ("error" in key) return key;
  const { choices, correct } = key;

  const difficulty = Number(field(form, "difficulty")) || null;
  if (!isDifficulty(difficulty)) return { error: "Difficulty goes from 1 to 5." };

  const question = { shared_stem: text("sharedStem") || null, prompt, choices };
  const solution = text("solution") || null;
  const changed =
    JSON.stringify([question, correct, solution]) !==
    JSON.stringify([
      { shared_stem: old.shared_stem, prompt: old.prompt, choices: old.choices },
      old.answer && toCorrect(old.answer),
      old.answer && old.answer.solution,
    ]);
  if (!changed) return updateQuestion(id, { difficulty });

  // Two tables, so two steps. This order is the safe one: if the second step fails, students
  // can't see the half-saved question, because the first step already unverified it.
  const saved = await updateQuestion(id, { ...question, difficulty, verified: false });
  if (saved.error) return saved;
  const supabase = await createClient();
  const { error } = await supabase
    .from("question_answers")
    .upsert({ question_id: id, ...answerColumns(correct), solution }, { onConflict: "question_id" });
  return error ? { error: "Only part of this saved. Please tap Save again." } : {};
}

type ReadKey =
  | { error: string }
  | { choices: string[] | null; correct: QuestionAnswer["correct"] };

/** The part of the form for a question where students type the answer. */
function readTypedAnswers(form: FormData, text: (name: string) => string): ReadKey {
  const accepted = readAccepted(text("accepted").split("\n").filter((line) => line.trim()));
  if (typeof accepted === "string") return { error: accepted };
  return { choices: null, correct: { accepted, exactForm: field(form, "exactForm") === "on" } };
}

/** The part of the form for a multiple choice question. */
function readChoices(form: FormData, text: (name: string) => string): ReadKey {
  const choices = CHOICE_LETTERS.map((letter) => text(`choice${letter}`));
  while (choices.at(-1) === "") choices.pop();
  if (choices.length < 2) return { error: "Add at least two choices." };
  const gap = choices.indexOf("");
  if (gap !== -1) {
    return { error: `Choice ${CHOICE_LETTERS[gap]} is empty, but there's one after it.` };
  }

  const correct = CHOICE_LETTERS.find((letter) => letter === field(form, "correct"));
  if (!correct) return { error: "Pick the correct answer." };
  if (CHOICE_LETTERS.indexOf(correct) >= choices.length) {
    return { error: `${correct} is marked correct, but it's empty.` };
  }
  return { choices, correct };
}
