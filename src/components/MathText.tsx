import type { ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import "katex/dist/katex.min.css";

// Turns Markdown + LaTeX text into HTML: $x^2$ for inline math, $$...$$ on
// its own lines for display math, plus **bold**, lists and tables.
//
// This is a server component (no "use client"), so KaTeX runs on the server
// and students' browsers only download the finished HTML, plus KaTeX's CSS
// and fonts. Keep it that way: importing it into a "use client" file would
// send about 300 KB of extra JavaScript to every phone.
//
// Safety: raw HTML in the text is shown as plain text, never run, and
// KaTeX's "trust" option stays off (no links or scripts from LaTeX).
// Inline images are dropped on purpose: question images go in the
// question's image list and show under the prompt.

type Props = {
  text: string;
  /** For short text inside a line (like a choice): no paragraph blocks. */
  inline?: boolean;
};

/**
 * The math plugin only shows $$...$$ as a centered display equation when each
 * $$ is on its own line, but people usually type "$$x^2$$" on one line.
 * This moves any $$...$$ onto its own lines so both ways work.
 */
function separateDisplayMath(text: string) {
  return text.replace(
    /\$\$([\s\S]+?)\$\$/g,
    (_match, math: string) => `\n\n$$\n${math.trim()}\n$$\n\n`,
  );
}

/** Wide tables scroll sideways in their own box instead of stretching a phone screen. */
function ScrollingTable({ children }: { children?: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table>{children}</table>
    </div>
  );
}

export function MathText({ text, inline = false }: Props) {
  const markdown = (
    <ReactMarkdown
      remarkPlugins={[remarkMath, remarkGfm]}
      rehypePlugins={[
        [
          rehypeKatex,
          {
            // Bad LaTeX shows as red-ish source text instead of crashing the
            // page, so a coach previewing an upload can spot the mistake.
            throwOnError: false,
            errorColor: "var(--wrong)",
          },
        ],
      ]}
      disallowedElements={["img"]}
      components={
        inline
          ? { p: ({ children }) => <span className="block">{children}</span> }
          : { table: ScrollingTable }
      }
    >
      {separateDisplayMath(text)}
    </ReactMarkdown>
  );

  return inline ? (
    <span className="math-text block">{markdown}</span>
  ) : (
    <div className="math-text">{markdown}</div>
  );
}
