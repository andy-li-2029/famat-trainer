import { MathText } from "@/components/MathText";
import { QuestionView } from "@/components/QuestionView";
import { readLessonBody, type LessonBlock } from "@/lib/lesson-body";
import type { Drawing } from "@/lib/lesson-file";
import type { Lesson, WorkedQuestion } from "@/lib/lessons";

// Draws a lesson, and a question worked step by step. Both are server components, so the math
// is drawn on the server. Only pass them to someone who may see the answer.

const PARTS = [
  ["why_it_works", "Why it works"],
  ["how_to_use_it", "How to use it"],
  ["worked_example", "Worked example"],
  ["watch_out_for", "Watch out for"],
] as const;

/** The parts of a lesson, without its title. */
export function LessonView({ lesson }: { lesson: Lesson }) {
  if (lesson.body) {
    return (
      <div className="flex flex-col gap-5">
        <Blocks blocks={readLessonBody(lesson.body)} drawings={lesson.drawings} />
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-6 rounded-lg border border-line bg-surface p-4">
      {lesson.big_idea && <Part title="The big idea" text={lesson.big_idea} />}
      {lesson.drawings.map((drawing, i) => (
        <LessonDrawing key={i} drawing={drawing} />
      ))}
      {PARTS.map(([part, title]) => {
        const text = lesson[part];
        return text && <Part key={part} title={title} text={text} />;
      })}
      {lesson.try_one && (
        <div className="flex flex-col gap-2">
          <Part title="Try one" text={lesson.try_one} />
          {lesson.try_one_answer && (
            <details className="group/try">
              <summary className="flex min-h-11 cursor-pointer items-center font-semibold text-accent">
                <span className="group-open/try:hidden">Show the answer</span>
                <span className="hidden group-open/try:inline">Hide the answer</span>
              </summary>
              <Scrolls>
                <MathText text={lesson.try_one_answer} />
              </Scrolls>
            </details>
          )}
        </div>
      )}
    </div>
  );
}

/** The pieces of a long lesson, in order. */
function Blocks({ blocks, drawings }: { blocks: LessonBlock[]; drawings: Drawing[] }) {
  return blocks.map((block, i) => {
    switch (block.kind) {
      case "text":
        return (
          <Scrolls key={i}>
            <MathText text={block.text} />
          </Scrolls>
        );
      case "figure":
        return <Figure key={i} drawings={block.drawings.flatMap((n) => drawings[n] ?? [])} />;
      case "example":
        return (
          <section
            key={i}
            className="flex flex-col gap-4 rounded-lg border border-l-4 border-line border-l-accent bg-surface p-4"
          >
            <h3 className="font-semibold text-accent">{block.title}</h3>
            <Blocks blocks={block.blocks} drawings={drawings} />
          </section>
        );
      case "try":
        return (
          <section key={i} className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-4">
            <h3 className="font-semibold">Problem {block.number}</h3>
            <Blocks blocks={block.blocks} drawings={drawings} />
            {block.answer.length > 0 && (
              <details className="group/try">
                <summary className="flex min-h-11 cursor-pointer items-center font-semibold text-accent">
                  <span className="group-open/try:hidden">Show the answer</span>
                  <span className="hidden group-open/try:inline">Hide the answer</span>
                </summary>
                <div className="flex flex-col gap-4">
                  <Blocks blocks={block.answer} drawings={drawings} />
                </div>
              </details>
            )}
          </section>
        );
    }
  });
}

/** One drawing, or a few side by side that wrap on a phone. They share the last one's caption. */
function Figure({ drawings }: { drawings: Drawing[] }) {
  if (drawings.length < 2) return drawings[0] && <LessonDrawing drawing={drawings[0]} />;
  const caption = drawings.at(-1)?.caption;
  return (
    <figure className="flex flex-col items-center gap-2">
      <div className="flex flex-wrap justify-center gap-3">
        {drawings.map((drawing, i) => (
          <div key={i} className="flex min-w-0 flex-col items-center gap-1">
            {drawing.title && <p className="text-center text-sm font-semibold">{drawing.title}</p>}
            <Picture drawing={drawing} />
          </div>
        ))}
      </div>
      {caption && <figcaption className="text-center text-sm text-muted">{caption}</figcaption>}
    </figure>
  );
}

function Part({ title, text }: { title: string; text: string }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="font-semibold text-accent">{title}</h3>
      <Scrolls>
        <MathText text={text} />
      </Scrolls>
    </section>
  );
}

/** Wide tables and long math scroll sideways in here, instead of stretching a phone screen. */
function Scrolls({ children }: { children: React.ReactNode }) {
  return <div className="overflow-x-auto overflow-y-hidden">{children}</div>;
}

function LessonDrawing({ drawing }: { drawing: Drawing }) {
  return (
    <figure className="flex flex-col items-center gap-2">
      <Picture drawing={drawing} />
      {drawing.caption && (
        <figcaption className="text-center text-sm text-muted">{drawing.caption}</figcaption>
      )}
    </figure>
  );
}

// Inside an <img>, a drawing can't run scripts or load anything. Never put the SVG straight into
// the page.
function Picture({ drawing }: { drawing: Drawing }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`data:image/svg+xml,${encodeURIComponent(drawing.svg)}`}
      alt={drawing.alt}
      className="h-auto max-w-full rounded-lg border border-line bg-figure p-2"
    />
  );
}

/** The question, its answer, the steps, and the easy mistake. */
export function WorkedQuestionView({ worked }: { worked: WorkedQuestion }) {
  const { question, correct, steps, easyMistake } = worked;
  return (
    <div className="flex flex-col gap-4">
      <QuestionView question={question} answer={correct ? { correct } : undefined} />
      <div className="flex flex-col gap-4 rounded-lg border-2 border-accent bg-surface p-4">
        <Part title="Step by step" text={steps} />
        {easyMistake && (
          <div className="border-t border-line pt-4">
            <Part title="Easy mistake" text={easyMistake} />
          </div>
        )}
      </div>
    </div>
  );
}
