// Reads a typed answer, such as "sqrt(3)/2", "2pi", "(3, 4)" or "3 or 5", and turns it into a
// tree the app can draw (TypedMath.tsx) and compare (typed-answer.ts). It also understands the
// LaTeX that answer keys use, such as \frac{1}{2}. Nothing here says if an answer is right.

export type Node =
  | { t: "num"; v: string } // digits, maybe with a decimal point
  | { t: "mixed"; whole: number; top: number; bottom: number }
  // A letter, "pi" or "inf". "e" and "i" are the numbers. Capitals only matter for drawing it.
  | { t: "sym"; name: string; shown?: string }
  | { t: "neg"; a: Node }
  | { t: "pm"; a: Node } // plus or minus
  | { t: "add"; items: Node[] } // subtracting is adding a "neg"
  | { t: "mul"; items: Node[] }
  | { t: "div"; a: Node; b: Node; ratio?: true } // 3:2 is a ratio, but worth the same as 3/2
  | { t: "pow"; a: Node; b: Node }
  | { t: "root"; a: Node; index: number }
  | { t: "fact"; a: Node }
  | { t: "fn"; name: string; a: Node; base?: Node };

/** One part of an answer: a value, a point or interval, or something like "x > 3". */
export type Item =
  /** The label is the "f(x)" in "f(x) = 2x". It isn't part of the answer. */
  | { kind: "value"; node: Node; label?: string }
  /** A "set" is the {0} in "(-∞, -1] ∪ {0}". It's kept as [0, 0], which means the same. */
  | { kind: "group"; open: "(" | "[" | "<"; close: ")" | "]" | ">"; nodes: Node[]; set?: true; label?: string }
  | { kind: "matrix"; rows: Node[][]; label?: string }
  | { kind: "relation"; sides: Node[]; signs: Sign[] };

export type Sign = "=" | "<" | ">" | "≤" | "≥" | "≠";

export type Typed =
  | { kind: "words"; words: string } // "no solution"
  | { kind: "time"; hour: number; minute: number; half: "am" | "pm" } // 6:00 PM
  /** More than one item means "or", so their order doesn't matter. "∪" joins intervals. */
  | { kind: "items"; items: Item[]; union: boolean };

export const MAX_TYPED = 120;

/** Something the person can fix. The message is shown under the box. */
export class TypingError extends Error {}
const stop = (message: string): never => {
  throw new TypingError(message);
};

const TRIG = ["sin", "cos", "tan", "sec", "csc", "cot"];
const HYPERBOLIC = ["sinh", "cosh", "tanh"];
const INVERSE = ["arcsin", "arccos", "arctan"];
const SHORT: Record<string, string> = { asin: "arcsin", acos: "arccos", atan: "arctan" };
const FUNCTIONS = [...TRIG, ...HYPERBOLIC, ...INVERSE, "ln", "log", "abs"];
// Longest first, so "arcsin" isn't read as a, r, c, sin.
const NAMES = [...FUNCTIONS, ...Object.keys(SHORT), "sqrt", "cbrt", "pi", "infinity", "infty", "inf", "theta"].sort(
  (a, b) => b.length - a.length,
);
/** Whole answers in words that are too short to tell from letters multiplied together. */
const SHORT_WORDS = ["dne", "yes", "no"];

type Token = { k: "num" | "name" | "letter" | "op" | "or" | "label" | "end"; v: string; mixed?: [number, number, number] };

/** Units, after a number. "sec" and "in" could be math too, but not at the very end. */
const UNITS =
  /(?:[\d)]|pi)\s*((?:sq(?:uare)?\.?|cubic|cu\.?)?\s*(?:ft|feet|foot|cm|mm|km|kg|in|inch|inches|mi|miles?|mph|yd|yards?|units?|hours?|hrs?|minutes?|mins?|seconds?|secs?|dollars?|cents?|meters?|lbs?|pounds?))\.?(?:\^\d)?$/i;

/** What an answer can start with that isn't part of it: "f(x) =", "y' =", "dy/dx =", and
 *  "X =" in front of a matrix. */
const LABEL = /^(?:d([a-z])\/d[a-z]|([a-z]'{1,2})(?:\([a-z]\))?|([a-z]\([a-z]\))|([a-z])(?=\s*=\s*[[<]))\s*=/i;

const REPLACE: [RegExp, string][] = [
  // LaTeX matrices, before the spacing below takes their \\ apart.
  [/\\begin\{[a-z]*matrix\}/g, "["],
  [/\\end\{[a-z]*matrix\}/g, "]"],
  [/\\\\/g, ";"],
  [/&/g, ","],
  [/\$|\\[,;:! ]|\\left|\\right/g, " "],
  [/\\(?:text|mathrm)\s*\{([^{}]*)\}/g, " $1 "],
  [/\\[dt]frac/g, "\\frac"],
  [/\\cdot|\\times|[×·⋅∙]/g, "*"],
  [/÷/g, "/"],
  [/[−–—]/g, "-"],
  [/\\pm|\+\/-|\+-/g, "±"],
  [/\\leq?(?![a-z])|<=/g, "≤"],
  [/\\geq?(?![a-z])|>=/g, "≥"],
  [/\\neq?(?![a-z])|!=/g, "≠"],
  [/∞/g, " inf "],
  [/π/g, " pi "],
  [/²/g, "^2"],
  [/³/g, "^3"],
  [/[’‘′]/g, "'"],
  [/\^?\\circ|\^\{\\circ\}|°|(?<![a-z])deg(?:rees?)?\b/gi, " "], // 20° is worth 20
  [/\\?hat\{y\}|ŷ|y\u0302/g, "y"], // statistics writes ŷ, and FAMAT takes y
  [/⟨|\\langle/g, "<"],
  [/⟩|\\rangle/g, ">"],
  [/\\cup|\bunion\b(?=\s*[[({])/gi, "∪"],
  // log2(7) is log base 2, and so is "log2 7". "log 2" is still the ordinary log.
  [/log(\d+)(?=\(|\s+\d+(?![\d\s]*\/))/gi, "log_$1 "],
];

function tokenize(text: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < text.length) {
    const rest = text.slice(i);
    const last = tokens.at(-1);
    const label = !last || last.k === "or" || last.v === "," ? LABEL.exec(rest) : null;
    if (label) {
      tokens.push({ k: "label", v: (label[1] ? `${label[1]}'` : (label[2] ?? label[3] ?? label[4])).toLowerCase() });
      i += label[0].length;
      continue;
    }
    const space = /^\s+/.exec(rest);
    if (space) {
      i += space[0].length;
      continue;
    }
    // "2 1/2" is a mixed number. The space is what makes it one.
    const mixed = /^(\d+)\s+(\d+)\s*\/\s*(\d+)(?![\d.])/.exec(rest);
    if (mixed) {
      tokens.push({ k: "num", v: mixed[0], mixed: [+mixed[1], +mixed[2], +mixed[3]] });
      i += mixed[0].length;
      continue;
    }
    const number = /^(\d+(\.\d*)?|\.\d+)/.exec(rest);
    if (number) {
      tokens.push({ k: "num", v: number[0] });
      i += number[0].length;
      continue;
    }
    const word = /^\\?[a-z]+/i.exec(rest)?.[0];
    if (word) {
      const plain = word.replace("\\", "").toLowerCase();
      if (plain === "or" || plain === "and") {
        tokens.push({ k: "or", v: plain });
        i += word.length;
        continue;
      }
      if (word === "\\frac") {
        tokens.push({ k: "name", v: "frac" });
        i += word.length;
        continue;
      }
      const name = NAMES.find((known) => plain.startsWith(known));
      if (name === "theta") {
        tokens.push({ k: "letter", v: "θ" });
        i += name.length + (word.length - plain.length);
        continue;
      }
      if (name) {
        tokens.push({ k: "name", v: SHORT[name] ?? (name.startsWith("inf") ? "inf" : name) });
        i += name.length + (word.length - plain.length);
        continue;
      }
      if (word.startsWith("\\")) stop(`The app doesn't know ${word}.`);
      tokens.push({ k: "letter", v: word[0] });
      i += 1;
      continue;
    }
    if (/^[αβγθφλ]/i.test(rest)) {
      tokens.push({ k: "letter", v: rest[0] });
      i += 1;
      continue;
    }
    const op = /^(\\[{}]|[-+±*/^!()[\]{}|,;:=<>≤≥≠√∛_∪])/.exec(rest)?.[0];
    if (!op) return stop(/^[%$¢"']/.test(rest) ? "Leave out units and signs like %." : `The app doesn't know “${rest[0]}”.`);
    if (op === "√" || op === "∛") tokens.push({ k: "name", v: op === "√" ? "sqrt" : "cbrt" });
    else tokens.push({ k: "op", v: op });
    i += op.length;
  }
  tokens.push({ k: "end", v: "" });
  return tokens;
}

/** Turns typed text into a tree, or throws a TypingError that says what to fix. */
export function readTyped(input: string): Typed {
  let text = input.trim();
  if (text === "") stop("Type an answer.");
  if (text.length > MAX_TYPED) stop("That's too long.");
  for (const [from, to] of REPLACE) text = text.replace(from, to);
  const time = /^(\d{1,2})(?::(\d{2}))?\s*([ap])\.?\s*m\.?$/i.exec(text.trim());
  if (time) {
    const [hour, minute] = [Number(time[1]), Number(time[2] ?? 0)];
    if (hour < 1 || hour > 12 || minute > 59) stop("That isn't a time.");
    return { kind: "time", hour, minute, half: time[3].toLowerCase() === "a" ? "am" : "pm" };
  }
  text = text.trim().replace(/\.$/, "");
  const unit = UNITS.exec(text);
  if (unit) stop(`Leave out units, like “${unit[1].trim()}”.`);

  const words = text.replace(/'(?=s\b)/gi, "").replace(/\s+/g, " ").toLowerCase();
  if (/^[a-z ]+$/.test(words) && !/^(or|and)\b|\b(or|and)$/.test(words)) {
    const known = NAMES.some((name) => words.split(" ").includes(name)) || /\b(or|and)\b/.test(words);
    if (SHORT_WORDS.includes(words) || (!known && /[a-z]{4}/.test(words) && !startsWithName(words))) {
      return { kind: "words", words };
    }
  }
  // 1,024 is one number. A list needs a space after the comma, or numbers of another length.
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(text)) text = text.replace(/,/g, "");
  return new Parser(tokenize(text)).answer();
}

const startsWithName = (words: string) => NAMES.some((name) => words.startsWith(name));

class Parser {
  private at = 0;
  /** How many | | we're inside, so the second | closes instead of opening. */
  private bars = 0;
  private tokens: Token[];
  constructor(tokens: Token[]) {
    this.tokens = tokens;
  }

  private get next() {
    return this.tokens[Math.min(this.at, this.tokens.length - 1)]; // never past the end
  }
  private is(...ops: string[]) {
    return this.next.k === "op" && ops.includes(this.next.v);
  }
  private take(...ops: string[]) {
    if (!this.is(...ops)) return false;
    this.at++;
    return true;
  }
  private need(op: string) {
    if (!this.take(op)) stop(`Something is missing. Did you close every “(”?`);
  }

  answer(): Typed {
    let union = false;
    let items = this.term();
    while (this.next.k === "or" || this.is(",", ";", "∪") || this.isU()) {
      if (this.is("∪") || this.isU()) union = true;
      this.at++;
      if (this.next.k === "or") this.at++; // "3, 4, or 5"
      items.push(...this.term());
    }
    if (union) {
      items = items.map((item) =>
        item.kind === "value" ? { kind: "group", open: "[", close: "]", nodes: [item.node, item.node], set: true } : item,
      );
      if (items.some((item) => item.kind !== "group")) stop("∪ goes between intervals, like (1, 2) ∪ (3, 4).");
    }
    if (this.next.k !== "end") {
      stop(this.next.k === "num" ? "Put a symbol between those numbers." : `“${this.next.v}” doesn't fit there.`);
    }
    return { kind: "items", items: items.flatMap(splitPlusMinus), union };
  }

  /** On a keyboard, a capital U is the closest thing to ∪. */
  private isU() {
    const before = this.tokens[this.at - 1]?.v;
    return [")", "]", "}", "\\}"].includes(before) && this.next.k === "letter" && this.next.v.toLowerCase() === "u";
  }

  /** One item, or a list in braces such as {3, 5}. */
  private term(): Item[] {
    if (!this.take("{", "\\{")) return [this.item()];
    const items = [this.item()];
    while (this.take(",")) items.push(this.item());
    if (!this.take("}", "\\}")) stop("Close the “{”.");
    return items;
  }

  private item(): Item {
    if (this.next.k !== "label") return this.matrix() ?? this.group() ?? this.relation();
    const label = this.next.v;
    this.at++;
    const item = this.matrix() ?? this.group() ?? this.relation();
    return item.kind === "relation" ? stop("There's an extra “=” in it.") : { ...item, label };
  }

  /** [1, 2; 3, 4] or [[1, 2], [3, 4]]. Null if it's something else, such as an interval. */
  private matrix(): Item | null {
    if (!this.is("[")) return null;
    const start = this.at;
    this.at++;
    const cell = () => (this.is(",", ";", "]") ? stop("Fill in every spot in the matrix.") : this.sum());
    const row = () => {
      const nodes = [cell()];
      while (this.take(",")) nodes.push(cell());
      return nodes;
    };
    const rows: Node[][] = [];
    if (this.is("[")) {
      do {
        this.need("[");
        rows.push(row());
        if (!this.take("]")) stop("Close every row with a “]”.");
      } while (this.take(","));
    } else {
      rows.push(row());
      if (!this.is(";")) {
        if (this.next.k === "num") stop("Put a comma between the numbers in a row.");
        this.at = start;
        return null;
      }
      while (this.take(";")) rows.push(row());
    }
    if (this.next.k === "num") stop("Put a comma between the numbers in a row.");
    if (!this.take("]")) stop("Close the “[”.");
    if (rows.some((nodes) => nodes.length !== rows[0].length)) stop("Every row needs the same amount of numbers.");
    if (rows.flat().some(hasPlusMinus)) stop("Leave ± out of a matrix.");
    return { kind: "matrix", rows };
  }

  /** (3, 4), [0, 2) or <1, 2>. Null if it's just an ordinary value in parentheses. */
  private group(): Item | null {
    if (!this.is("(", "[", "<")) return null;
    const start = this.at;
    const open = this.next.v as "(" | "[" | "<";
    this.at++;
    const nodes = [this.sum()];
    while (this.take(",")) nodes.push(this.sum());
    if (open === "<") {
      if (nodes.length < 2 || !this.take(">")) stop("Close the “<”.");
      return { kind: "group", open, close: ">", nodes };
    }
    const close = this.next.v as ")" | "]";
    if (nodes.length > 1 && this.take(")", "]")) return { kind: "group", open, close, nodes };
    if (nodes.length > 1) stop("Close the “(”.");
    this.at = start;
    return null;
  }

  private relation(): Item {
    const sides = [this.sum()];
    if (this.take(":")) return { kind: "value", node: { t: "div", a: sides[0], b: this.sum(), ratio: true } };
    const signs: Sign[] = [];
    while (this.is("=", "<", ">", "≤", "≥", "≠")) {
      signs.push(this.next.v as Sign);
      this.at++;
      sides.push(this.sum());
    }
    return signs.length ? { kind: "relation", sides, signs } : { kind: "value", node: sides[0] };
  }

  private sum(): Node {
    const items: Node[] = [];
    do {
      if (this.take("-")) items.push({ t: "neg", a: this.product() });
      else if (this.take("±")) items.push({ t: "pm", a: this.product() });
      else {
        this.take("+");
        items.push(this.product());
      }
    } while (this.is("+", "-", "±"));
    return items.length === 1 ? items[0] : { t: "add", items };
  }

  /** Left to right, so 1/2pi is half of pi. The preview shows which one it is. */
  private product(): Node {
    let left = this.power();
    for (;;) {
      if (this.take("/")) left = { t: "div", a: left, b: this.signed() };
      else if (this.take("*")) left = multiply(left, this.signed());
      else if (this.startsFactor()) left = multiply(left, this.power());
      else return left;
    }
  }

  private signed(): Node {
    return this.take("-") ? { t: "neg", a: this.power() } : this.power();
  }

  /** Can the next piece be multiplied without a symbol, like the pi in 2pi? */
  private startsFactor() {
    const { k } = this.next;
    return k === "name" || k === "letter" || this.is("(") || (this.is("|") && this.bars === 0);
  }

  private power(): Node {
    let base = this.atom();
    while (this.take("!")) base = { t: "fact", a: base };
    return this.take("^") ? { t: "pow", a: base, b: this.exponent() } : base;
  }

  private exponent(): Node {
    if (this.take("-")) return { t: "neg", a: this.exponent() };
    if (this.is("{")) return this.braced();
    return this.power(); // so 2^3^2 is 2^(3^2)
  }

  /** LaTeX's {...}, which works like parentheses. */
  private braced(): Node {
    this.need("{");
    const inside = this.sum();
    this.need("}");
    return inside;
  }

  private atom(): Node {
    const token = this.next;
    if (token.k === "end") stop("It looks unfinished.");
    if (this.take("(")) {
      const inside = this.sum();
      this.need(")");
      return inside;
    }
    if (this.is("|") && this.bars === 0) {
      this.at++;
      this.bars++;
      const inside = this.sum();
      this.need("|");
      this.bars--;
      return { t: "fn", name: "abs", a: inside };
    }
    this.at++;
    if (token.mixed) {
      const [whole, top, bottom] = token.mixed;
      return { t: "mixed", whole, top, bottom };
    }
    if (token.k === "num") return { t: "num", v: token.v };
    if (token.k === "letter") return letter(token.v);
    if (token.k !== "name") return stop(`“${token.v}” doesn't fit there.`);
    if (token.v === "pi" || token.v === "inf") return { t: "sym", name: token.v };
    if (token.v === "frac") return { t: "div", a: this.braced(), b: this.braced() };
    if (token.v === "sqrt" || token.v === "cbrt") return this.root(token.v === "cbrt" ? 3 : 2);
    return this.call(token.v);
  }

  private root(index: number): Node {
    if (this.take("[")) {
      index = Number(this.next.v);
      this.at++;
      this.need("]");
      if (!Number.isInteger(index) || index < 2) stop("That root isn't one the app knows.");
    }
    if (this.is("{")) return { t: "root", a: this.braced(), index };
    return { t: "root", a: this.atom(), index };
  }

  /** sin(x), sin x, sin 2x, sin^2 x, log_2(8). */
  private call(name: string): Node {
    let power: Node | null = null;
    let base: Node | undefined;
    if (name === "log" && this.take("_")) base = this.is("{") ? this.braced() : this.atom();
    if (this.take("^")) power = this.exponent();
    let a: Node;
    if (this.is("(", "|", "{")) a = this.is("{") ? this.braced() : this.atom();
    else {
      a = this.power();
      // Without parentheses it takes everything multiplied right after it, up to another name.
      while (this.next.k === "letter" || (this.next.k === "name" && this.next.v === "pi")) {
        a = multiply(a, this.power());
      }
    }
    if (power?.t === "neg" && power.a.t === "num" && power.a.v === "1" && TRIG.includes(name)) {
      if (!INVERSE.includes(`arc${name}`)) stop(`The app doesn't know ${name}⁻¹.`);
      return { t: "fn", name: `arc${name}`, a };
    }
    const call: Node = { t: "fn", name, a, base };
    return power ? { t: "pow", a: call, b: power } : call;
  }
}

/** Nobody writes the numbers e and i as capitals, but phones do. */
function letter(shown: string): Node {
  const name = shown.toLowerCase();
  return { t: "sym", name, shown: name === "e" || name === "i" ? name : shown };
}

const multiply = (a: Node, b: Node): Node => ({ t: "mul", items: [...(a.t === "mul" ? a.items : [a]), b] });

/** "2 ± 3" means two answers. */
function splitPlusMinus(item: Item): Item[] {
  if (item.kind === "matrix") return [item];
  const all = item.kind === "value" ? [item.node] : item.kind === "group" ? item.nodes : item.sides;
  if (!all.some(hasPlusMinus)) return [item];
  const pick = (minus: boolean): Item => {
    const nodes = all.map((node) => choose(node, minus));
    if (item.kind === "value") return { ...item, node: nodes[0] };
    return item.kind === "group" ? { ...item, nodes } : { ...item, sides: nodes };
  };
  return [pick(false), pick(true)];
}

export function children(node: Node): Node[] {
  if (node.t === "num" || node.t === "mixed" || node.t === "sym") return [];
  if (node.t === "add" || node.t === "mul") return node.items;
  if (node.t === "div" || node.t === "pow") return [node.a, node.b];
  return node.t === "fn" && node.base ? [node.a, node.base] : [node.a];
}

const hasPlusMinus = (node: Node): boolean => node.t === "pm" || children(node).some(hasPlusMinus);

function choose(node: Node, minus: boolean): Node {
  const go = (inner: Node) => choose(inner, minus);
  switch (node.t) {
    case "num":
    case "mixed":
    case "sym":
      return node;
    case "pm":
      return minus ? { t: "neg", a: go(node.a) } : go(node.a);
    case "add":
    case "mul":
      return { ...node, items: node.items.map(go) };
    case "div":
    case "pow":
      return { ...node, a: go(node.a), b: go(node.b) };
    default:
      return { ...node, a: go(node.a) };
  }
}
