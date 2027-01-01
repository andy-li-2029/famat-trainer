// Reads the text of a long lesson. It's Markdown + LaTeX, plus lines that start with "@":
//
//   @fig 2            drawing number 2 from the lesson's list
//   @fig 3 4          two drawings side by side
//   @example Title    a worked example, until "@end"
//   @try              a problem to try. Its answer starts at "@ans".
//   @ans
//   @done             after the last problem
//
// A mistake in the text should never crash the page, so anything it can't read is left out.

export type LessonBlock =
  | { kind: "text"; text: string }
  /** Which drawings, counting from 0. */
  | { kind: "figure"; drawings: number[] }
  | { kind: "example"; title: string; blocks: LessonBlock[] }
  | { kind: "try"; number: number; blocks: LessonBlock[]; answer: LessonBlock[] };

export function readLessonBody(body: string): LessonBlock[] {
  const page: LessonBlock[] = [];
  /** Where new blocks go: the page, or the box that's open. */
  let into = page;
  let problem: Extract<LessonBlock, { kind: "try" }> | null = null;
  let problems = 0;
  let lines: string[] = [];

  const finishText = () => {
    const text = lines.join("\n").trim();
    if (text) into.push({ kind: "text", text });
    lines = [];
  };

  for (const line of body.split("\n")) {
    const [, word, rest = ""] = /^@([a-z]+)(?:\s+(.*))?$/.exec(line.trim()) ?? [];
    if (!word) {
      lines.push(line);
      continue;
    }
    finishText();
    if (word === "fig") {
      const drawings = rest.split(/\s+/).map((n) => Number(n) - 1).filter((n) => Number.isInteger(n) && n >= 0);
      if (drawings.length > 0) into.push({ kind: "figure", drawings });
    } else if (word === "example") {
      const blocks: LessonBlock[] = [];
      page.push({ kind: "example", title: rest, blocks });
      into = blocks;
    } else if (word === "try") {
      problem = { kind: "try", number: ++problems, blocks: [], answer: [] };
      page.push(problem);
      into = problem.blocks;
    } else if (word === "ans") {
      if (problem) into = problem.answer;
    } else if (word === "end" || word === "done") {
      into = page;
      problem = null;
    }
  }
  finishText();
  return page;
}
