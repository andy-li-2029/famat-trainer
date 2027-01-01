// Checks how a long lesson's text is split up. The lesson here is made up.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readLessonBody } from "./lesson-body.ts";

const text = (words: string) => ({ kind: "text", text: words });

test("text, drawings, examples and problems come back in order", () => {
  const blocks = readLessonBody(
    ["Count.", "", "## Fingers", "@fig 1", "@example Example 1: two", "Hold up $2$.", "@fig 2 3", "@end",
      "Now you.", "@try", "Count to 3.", "@ans", "$1, 2, 3$", "@try", "Count to 4.", "@ans", "Easy.", "@done", "Bye."].join("\n"),
  );
  assert.deepEqual(blocks, [
    text("Count.\n\n## Fingers"),
    { kind: "figure", drawings: [0] },
    { kind: "example", title: "Example 1: two", blocks: [text("Hold up $2$."), { kind: "figure", drawings: [1, 2] }] },
    text("Now you."),
    { kind: "try", number: 1, blocks: [text("Count to 3.")], answer: [text("$1, 2, 3$")] },
    { kind: "try", number: 2, blocks: [text("Count to 4.")], answer: [text("Easy.")] },
    text("Bye."),
  ]);
});

test("mistakes are left out instead of crashing", () => {
  assert.deepEqual(readLessonBody("@fig\n@fig x\n@nope\n@ans\nHi."), [text("Hi.")]);
  assert.deepEqual(readLessonBody(""), []);
});
