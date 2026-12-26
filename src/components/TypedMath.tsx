import { createElement as el, type ReactNode } from "react";
import { readTyped, type Item, type Node } from "@/lib/typed-math.ts";

// Draws a typed answer as math, so "sqrt(3)/2" looks the way you'd write it.
//
// This isn't KaTeX on purpose. The preview redraws on every key, so it has to run in the
// browser, and KaTeX would add about 300 KB to the page. Browsers can draw math by themselves
// when it's written as MathML tags (mfrac is a fraction, msqrt a square root), which is all a
// typed answer needs.

/** If the text can't be read, it's shown as it is. */
export function TypedMath({ text }: { text: string }) {
  let typed;
  try {
    typed = readTyped(text);
  } catch {
    return <span className="break-words">{text}</span>;
  }
  if (typed.kind === "words") return <span>{typed.words}</span>;
  if (typed.kind === "time") {
    return <span>{`${typed.hour}:${String(typed.minute).padStart(2, "0")} ${typed.half.toUpperCase()}`}</span>;
  }
  const { items, union } = typed;
  return (
    <span className="inline-flex max-w-full flex-wrap items-center gap-x-2 text-[1.15em]">
      {items.map((item, i) => (
        <span key={i} className="inline-flex items-center gap-x-2">
          {i > 0 && (union || items.length === 2) && <span className="text-[0.85em]">{union ? "∪" : "or"}</span>}
          {/* "displaystyle" draws fractions full size, like on their own line. */}
          {item.kind === "matrix" ? (
            <Matrix rows={item.rows} label={item.label} />
          ) : (
            el("math", { displaystyle: "true" }, drawItem(item), !union && i < items.length - 1 && items.length > 2 && op(","))
          )}
        </span>
      ))}
    </span>
  );
}

const op = (sign: string) => el("mo", null, sign);
const row = (...parts: ReactNode[]) => el("mrow", null, ...parts);
const inParens = (node: Node) => row(op("("), draw(node), op(")"));

/** Drawn with ordinary boxes, because many phones have no font that stretches a "[". */
function Matrix({ rows, label }: { rows: Node[][]; label?: string }) {
  return (
    <span className="inline-flex items-center gap-x-1">
      {label && el("math", null, el("mi", null, label), op("="))}
      <span className="w-1.5 self-stretch border-y-2 border-l-2 border-current" />
      <span
        className="inline-grid items-center justify-items-center gap-x-4 gap-y-1 px-1 py-1"
        style={{ gridTemplateColumns: `repeat(${rows[0].length}, auto)` }}
      >
        {rows.flat().map((node, i) => (
          <span key={i}>{el("math", { displaystyle: "true" }, draw(node))}</span>
        ))}
      </span>
      <span className="w-1.5 self-stretch border-y-2 border-r-2 border-current" />
    </span>
  );
}

function drawItem(item: Exclude<Item, { kind: "matrix" }>): ReactNode {
  if (item.kind !== "relation" && item.label) {
    return row(el("mi", null, item.label), op("="), drawItem({ ...item, label: undefined }));
  }
  if (item.kind === "value") return draw(item.node);
  if (item.kind === "group") {
    if (item.set) return row(op("{"), draw(item.nodes[0]), op("}"));
    if (item.open === "<") item = { ...item, open: "⟨", close: "⟩" } as unknown as typeof item;
    return row(
      op(item.open),
      ...item.nodes.flatMap((node, i) => (i > 0 ? [op(","), draw(node)] : [draw(node)])),
      op(item.close),
    );
  }
  return row(...item.sides.flatMap((side, i) => [draw(side), item.signs[i] && op(item.signs[i])]));
}

/** Two numbers in a row would look like one, so 2 · 3 needs its dot. */
function startsWithNumber(node: Node): boolean {
  if (node.t === "num" || node.t === "mixed" || node.t === "div") return true;
  return (node.t === "pow" || node.t === "fact") && startsWithNumber(node.a);
}

function draw(node: Node): ReactNode {
  switch (node.t) {
    case "num":
      return el("mn", null, node.v);
    case "mixed":
      return row(el("mn", null, node.whole), el("mfrac", null, el("mn", null, node.top), el("mn", null, node.bottom)));
    case "sym":
      return el("mi", null, { pi: "π", inf: "∞" }[node.name] ?? node.shown ?? node.name);
    case "neg":
    case "pm":
      return row(op(node.t === "neg" ? "−" : "±"), ["add", "neg"].includes(node.a.t) ? inParens(node.a) : draw(node.a));
    case "add":
      return row(
        ...node.items.flatMap((item, i) => {
          // Browsers leave room around a sign only when it's in the same row as both sides.
          const sign = item.t === "neg" ? "−" : item.t === "pm" ? "±" : i > 0 && "+";
          const term = item.t === "neg" || item.t === "pm" ? item.a : item;
          return [sign && op(sign), ["add", "neg"].includes(term.t) ? inParens(term) : draw(term)];
        }),
      );
    case "mul":
      return row(
        ...node.items.flatMap((item, i) => [
          i > 0 && startsWithNumber(item) && op("·"),
          item.t === "add" || (item.t === "neg" && i > 0) ? inParens(item) : draw(item),
        ]),
      );
    case "div":
      if (node.ratio) return row(draw(node.a), op(":"), draw(node.b));
      return el("mfrac", null, draw(node.a), draw(node.b));
    case "pow":
      return el("msup", null, isShort(node.a) ? draw(node.a) : inParens(node.a), draw(node.b));
    case "root":
      return node.index === 2
        ? el("msqrt", null, draw(node.a))
        : el("mroot", null, draw(node.a), el("mn", null, node.index));
    case "fact":
      return row(isShort(node.a) ? draw(node.a) : inParens(node.a), op("!"));
    case "fn": {
      if (node.name === "abs") return row(op("|"), draw(node.a), op("|"));
      const name = el("mi", null, node.name);
      return row(node.base ? el("msub", null, name, draw(node.base)) : name, inParens(node.a));
    }
  }
}

const isShort = (node: Node) => node.t === "num" || node.t === "sym";
