// Decides whether two typed answers are the same (the rules are in docs/FAMAT_RULES.md).
//
// Each answer is boiled down to a "key": its value as numbers, its form with the order taken
// out, and whether it's simplified. The database keeps the keys of the right answers, and
// compares them with the key of what a student typed. private.typed_answer_fits does that, and
// isRight() below has to follow the same rules.

import { children, readTyped, TypingError, type Item, type Node, type Typed } from "./typed-math.ts";

export type AnswerKey = {
  /** The answer as it's written, with its parts sorted. "√2 - 1" and "-1 + √2" share one. */
  form: string;
  /** What kind of answer it is, such as one number or a pair. Has to match exactly. */
  shape: string;
  /** What it's worth. A letter like x stands for a few test numbers, so x + x equals 2x. */
  values: number[];
  simple: boolean;
  /** The "x" in "x = 5", or the "f(x)" in "f(x) = 2x". Someone can leave it out, but they can't get it wrong. */
  name: string | null;
};

/** Throws a TypingError if it can't be read. */
export function keyFor(input: string): AnswerKey {
  const key = makeKey(readTyped(input));
  // Letters such as PRQ or "P, R, Q" keep the order they were typed in. It counts when the
  // question asks for a form. If it doesn't, they still match by value in any order.
  const inOrder = letterList(input);
  return inOrder && key.shape !== "number" ? { ...key, form: inOrder } : key;
}

/** "PRQ" and "P, R and Q" both give "prq". Anything else gives null. */
function letterList(input: string) {
  const text = input.trim().toLowerCase();
  if (/^[a-z]{2,}$/.test(text)) return text;
  const separate = /^[a-z](\s*(,\s*and\b|,|\band\b)\s*[a-z])+$/.test(text);
  return separate ? text.replace(/\band\b/g, "").replace(/[^a-z]/g, "") : null;
}

/** Three or more capitals, like PRQ, are a list of letters and not P times R times Q. So their
 *  order counts, even if nobody ticked "exact form". Two could be a segment, and AB is BA. */
const isLetterList = (answer: string) => /^[A-Z]{3,}$/.test(answer.trim());

/** Checks a list of right answers from a coach. Returns the list, or a sentence saying what's
 *  wrong with it. */
export function readAccepted(answers: unknown): string[] | string {
  if (!Array.isArray(answers) || answers.length === 0) return "It has no answer.";
  for (const answer of answers) {
    if (typeof answer !== "string") return "Its answers have to be text.";
    try {
      keyFor(answer);
    } catch (error) {
      if (!(error instanceof TypingError)) throw error;
      return `The answer “${answer}” can't be read. ${error.message}`;
    }
  }
  return answers.map((answer: string) => answer.trim());
}

/** The columns of question_answers that hold the right answer: a letter, or typed ones. */
export const answerColumns = (answer: string | { accepted: string[]; exactForm: boolean }) =>
  typeof answer === "string"
    ? { correct_choice: answer, accepted_answers: null, answer_keys: null, exact_form: false }
    : {
        correct_choice: null,
        accepted_answers: answer.accepted,
        answer_keys: answer.accepted.map(keyFor),
        exact_form: answer.exactForm || answer.accepted.every(isLetterList),
      };

/** The same question private.typed_answer_fits answers. */
export function isRight(given: AnswerKey, accepted: AnswerKey[], exactForm: boolean) {
  return accepted.some(
    (key) =>
      sameName(given, key) &&
      (key.form === given.form || (!exactForm && given.simple && sameValue(given, key))),
  );
}

export type Verdict = "right" | "not simplified" | "wrong form" | "wrong";

/** How a typed answer did, for showing it next to the right one after it's graded. */
export function verdictOn(typed: string, accepted: string[], exactForm: boolean): Verdict {
  const given = keyFor(typed);
  const keys = accepted.map(keyFor);
  if (isRight(given, keys, exactForm)) return "right";
  if (!keys.some((key) => sameName(given, key) && sameValue(given, key))) return "wrong";
  if (exactForm && letterList(typed)) return "wrong"; // the right letters in the wrong order
  return exactForm ? "wrong form" : "not simplified";
}

const sameName = (a: AnswerKey, b: AnswerKey) =>
  a.name === null || b.name === null || a.name === b.name;

function sameValue(a: AnswerKey, b: AnswerKey) {
  return (
    a.shape === b.shape &&
    a.values.length === b.values.length &&
    a.values.every((value, i) => close(value, b.values[i]))
  );
}

/** Computers round a little, so √2 · √2 comes out as 2.0000000000000004. */
const close = (a: number, b: number) =>
  Math.abs(a - b) <= Math.max(1e-14, 1e-12 * Math.max(Math.abs(a), Math.abs(b)));

// ---------------------------------------------------------------------------
// Making a key
// ---------------------------------------------------------------------------

type Part = { form: string; shape: string; values: number[]; simple: boolean; name: string | null };

function makeKey(typed: Typed): AnswerKey {
  if (typed.kind === "words") {
    return { form: typed.words, shape: `words:${typed.words}`, values: [], simple: true, name: null };
  }
  if (typed.kind === "time") {
    const { hour, minute, half } = typed;
    const form = `${hour}:${String(minute).padStart(2, "0")}${half}`;
    return { form, shape: `time:${half}`, values: [hour, minute], simple: true, name: null };
  }
  const parts = typed.items.map(partKey);
  if (parts.length === 1) return parts[0];
  // Their order doesn't matter, so put them in one that depends only on what they're worth.
  const rounded = (part: Part) => part.values.map((value) => Number(value.toPrecision(9)));
  const byValue = [...parts].sort((a, b) => {
    if (a.shape !== b.shape) return a.shape < b.shape ? -1 : 1;
    const [left, right] = [rounded(a), rounded(b)];
    const i = left.findIndex((value, n) => value !== right[n]);
    return i === -1 ? 0 : left[i] - right[i];
  });
  return {
    form: parts.map(({ form }) => form).sort().join(" or "),
    shape: `any:${byValue.map(({ shape }) => shape).join(";")}`,
    values: byValue.flatMap(({ values }) => values),
    // "3 or 3" isn't finished.
    simple: parts.every(({ simple }) => simple) && new Set(parts.map(({ form }) => form)).size === parts.length,
    name: null,
  };
}

function partKey(item: Item): Part {
  if (item.kind === "value") return { ...valueKey(item.node), name: item.label ?? null };
  if (item.kind === "matrix") {
    const rows = item.rows.map((row) => row.map(valueKey));
    const inside = rows.flat();
    return {
      form: `[${rows.map((row) => row.map(({ form }) => form).join(",")).join(";")}]`,
      shape: `matrix:${rows.map((row) => row.map(({ shape }) => shape).join(",")).join(";")}`,
      values: inside.flatMap(({ values }) => values),
      simple: inside.every(({ simple }) => simple),
      name: item.label ?? null,
    };
  }
  if (item.kind === "group") {
    const inside = item.nodes.map(valueKey);
    return {
      form: `${item.open}${inside.map(({ form }) => form).join(",")}${item.close}`,
      shape: `${item.open}${inside.map(({ shape }) => shape).join(",")}${item.close}`,
      values: inside.flatMap(({ values }) => values),
      simple: inside.every(({ simple }) => simple),
      name: item.label ?? null,
    };
  }
  return relationKey(item.sides, item.signs);
}

const FLIP = { "=": "=", "≠": "≠", "<": ">", ">": "<", "≤": "≥", "≥": "≤" } as const;

function relationKey(sides: Node[], signs: (keyof typeof FLIP)[]): Part {
  if (signs.length === 1 && signs[0] === "=") {
    const [left, right] = sides;
    // "x = 5" is just 5 with a name.
    for (const [name, value] of [[left, right], [right, left]]) {
      // That goes for "e = 2" and "I = 2" too. There they're names, not the numbers e and i.
      if (name.t === "sym" && name.name.length === 1 && letters(value).length === 0) {
        return { ...valueKey(value), name: name.name };
      }
    }
    // Any other equation: 2x + y = 3 is the same line as y = 3 - 2x. Move everything to one
    // side, and divide so that doubling both sides changes nothing.
    const [a, b] = [valueKey(left), valueKey(right)];
    const all = evaluateAll({ t: "add", items: [left, { t: "neg", a: right }] });
    // Dividing by the biggest one keeps rounding small.
    const size = ([re, im]: Complex) => Math.hypot(re, im);
    const biggest = all.reduce((most, value) => (size(value) > size(most) ? value : most));
    const unit: Complex = size(biggest) > 1e-9 ? biggest : [1, 0];
    return {
      form: [a.form, b.form].sort().join("="),
      shape: "equation",
      values: all.flatMap((value) => tidy(divide(value, unit))),
      simple: a.simple && b.simple,
      name: null,
    };
  }
  // Turn "x > 3" around, so it's the same as "3 < x".
  if (signs.some((sign) => sign === ">" || sign === "≥")) {
    sides = [...sides].reverse();
    signs = [...signs].reverse().map((sign) => FLIP[sign]);
  }
  const keys = sides.map(valueKey);
  const join = (texts: string[]) => texts.map((text, i) => text + (signs[i] ?? "")).join("");
  return {
    form: join(keys.map(({ form }) => form)),
    shape: join(keys.map(({ shape }) => shape)),
    values: keys.flatMap(({ values }) => values),
    simple: keys.every(({ simple }) => simple),
    name: null,
  };
}

function valueKey(node: Node): Omit<Part, "name"> {
  const form = formOf(node);
  const infinite = node.t === "neg" ? node.a : node;
  if (infinite.t === "sym" && infinite.name === "inf") {
    return { form, shape: node.t === "neg" ? "-inf" : "inf", values: [], simple: true };
  }
  const names = letters(node);
  if (names.length === 0) {
    const value = evaluate(node, 0);
    const simple = isSimple(node) && looksFinished(node, value);
    // A computer keeps about 15 digits, so 2^100 and 2^100 + 1 look the same to it.
    // Remainders tell them apart, and they work for numbers too big to hold at all.
    const parts = Math.abs(value[0]) >= 1e9 || !value.every(Number.isFinite) ? remainders(node) : null;
    if (parts) return { form, shape: `big:${parts.join(",")}`, values: [], simple };
  }
  const all = evaluateAll(node);
  const simple = isSimple(node) && (names.length > 0 || looksFinished(node, all[0]));
  return { form, shape: names.length ? `letters:${names.join("")}` : "number", values: all.flatMap(tidy), simple };
}

const isLetter = (name: string) => name.length === 1 && name !== "e" && name !== "i";

function letters(node: Node): string[] {
  const found = new Set<string>();
  const look = (inner: Node) => {
    if (inner.t === "sym" && isLetter(inner.name)) found.add(inner.name);
    children(inner).forEach(look);
  };
  look(node);
  return [...found].sort();
}

// ---------------------------------------------------------------------------
// What it's worth. Numbers are [real, imaginary] pairs, because some answers use i.
// ---------------------------------------------------------------------------

type Complex = [number, number];

/** A letter's test numbers. They follow no pattern, so different answers don't match by luck. */
const testNumber = (letter: string, round: number) => {
  const n = letter.charCodeAt(0) - 96;
  return 0.25 + ((n * 0.6180339887 + round * 0.4142135623) % 1) * (round === 2 ? 1.7 : 0.7);
};

function evaluateAll(node: Node): Complex[] {
  const rounds = letters(node).length > 0 ? [0, 1, 2] : [0];
  return rounds.map((round) => {
    const value = evaluate(node, round);
    if (!value.every(Number.isFinite)) throw new TypingError("The app can't work out what that equals.");
    return value;
  });
}

/** The three biggest primes whose squares a computer can still hold exactly. */
const PRIMES = [67108859, 67108837, 67108819];

/** What's left after dividing by each prime, worked out exactly. Two different numbers
 *  practically never share all three. Null if it isn't made of whole numbers and fractions. */
function remainders(node: Node): number[] | null {
  const left = PRIMES.map((prime) => remainder(node, prime));
  return left.every((part) => part !== null) ? left : null;
}

function remainder(node: Node, prime: number): number | null {
  const wrap = (n: number) => ((n % prime) + prime) % prime;
  const raise = (base: number, by: number) => {
    let result = 1;
    for (let b = wrap(base), n = by; n > 0; n = Math.floor(n / 2), b = wrap(b * b)) {
      if (n % 2 === 1) result = wrap(result * b);
    }
    return result;
  };
  // Dividing by b is multiplying by b^(prime - 2). That's Fermat's little theorem.
  const over = (a: number, b: number) => (wrap(b) === 0 ? null : wrap(wrap(a) * raise(b, prime - 2)));
  const digits = (text: string) => [...text].reduce((sum, digit) => wrap(sum * 10 + Number(digit)), 0);
  const all = (nodes: Node[], join: (a: number, b: number) => number) => {
    const parts = nodes.map((inner) => remainder(inner, prime));
    return parts.every((part) => part !== null) ? parts.reduce((a, b) => wrap(join(a, b))) : null;
  };
  const wholeNumber = (inner: Node) => {
    const [value, imaginary] = letters(inner).length ? [NaN, 0] : evaluate(inner, 0);
    return imaginary === 0 && Number.isSafeInteger(value) ? value : null;
  };
  switch (node.t) {
    case "num": {
      const [whole, decimals = ""] = node.v.split(".");
      return over(digits(whole + decimals), raise(10, decimals.length));
    }
    case "mixed":
      return over(node.whole * node.bottom + node.top, node.bottom);
    case "neg": {
      const a = remainder(node.a, prime);
      return a === null ? null : wrap(-a);
    }
    case "add":
      return all(node.items, (a, b) => a + b);
    case "mul":
      return all(node.items, (a, b) => a * b);
    case "div": {
      const [a, b] = [remainder(node.a, prime), remainder(node.b, prime)];
      return a === null || b === null ? null : over(a, b);
    }
    case "pow": {
      const [base, by] = [remainder(node.a, prime), wholeNumber(node.b)];
      if (base === null || by === null) return null;
      return by < 0 ? over(1, raise(base, -by)) : raise(base, by);
    }
    case "fact": {
      const n = wholeNumber(node.a);
      if (n === null || n < 0 || n > 10_000) return null;
      let result = 1;
      for (let i = 2; i <= n; i++) result = wrap(result * i);
      return result;
    }
    default:
      return null;
  }
}

/** -0 and 0 are the same number, but not the same text. */
const tidy = (value: Complex) => value.map((part) => (Math.abs(part) < 1e-15 ? 0 : part));

const times = ([a, b]: Complex, [c, d]: Complex): Complex => [a * c - b * d, a * d + b * c];
function divide([a, b]: Complex, [c, d]: Complex): Complex {
  if (d === 0) return [a / c, b / c]; // keeps ordinary division exact
  const size = c * c + d * d;
  return [(a * c + b * d) / size, (b * c - a * d) / size];
}
const plus = ([a, b]: Complex, [c, d]: Complex): Complex => [a + c, b + d];
const exp = ([a, b]: Complex): Complex =>
  b === 0 ? [Math.exp(a), 0] : [Math.exp(a) * Math.cos(b), Math.exp(a) * Math.sin(b)];
const log = ([a, b]: Complex): Complex => [Math.log(Math.hypot(a, b)), Math.atan2(b, a)];

function power(base: Complex, by: Complex): Complex {
  if (base[1] === 0 && by[1] === 0 && (base[0] >= 0 || Number.isInteger(by[0]))) {
    return [base[0] ** by[0], 0];
  }
  if (by[1] === 0 && Number.isInteger(by[0]) && Math.abs(by[0]) <= 50) {
    let result: Complex = [1, 0];
    for (let i = 0; i < Math.abs(by[0]); i++) result = times(result, base);
    return by[0] < 0 ? divide([1, 0], result) : result;
  }
  return exp(times(by, log(base)));
}

function rootOf(value: Complex, index: number): Complex {
  const [re, im] = value;
  if (im === 0 && re >= 0) {
    return [index === 2 ? Math.sqrt(re) : index === 3 ? Math.cbrt(re) : re ** (1 / index), 0];
  }
  if (im === 0 && index === 2) return [0, Math.sqrt(-re)];
  // Students mean the real cube root: ∛(-2) is negative.
  if (im === 0 && index % 2 === 1) return [-rootOf([-re, 0], index)[0], 0];
  return power(value, [1 / index, 0]);
}

function evaluate(node: Node, round: number): Complex {
  const go = (inner: Node) => evaluate(inner, round);
  switch (node.t) {
    case "num":
      return [Number(node.v), 0];
    case "mixed":
      return [(node.whole * node.bottom + node.top) / node.bottom, 0];
    case "sym":
      if (node.name === "pi") return [Math.PI, 0];
      if (node.name === "e") return [Math.E, 0];
      if (node.name === "i") return [0, 1];
      return [node.name === "inf" ? Infinity : testNumber(node.name, round), 0];
    case "neg": {
      const [re, im] = go(node.a);
      return [-re, -im];
    }
    case "pm":
      return go(node.a); // already split in two by the reader
    case "add":
      return node.items.map(go).reduce(plus);
    case "mul":
      return node.items.map(go).reduce(times);
    case "div":
      return divide(go(node.a), go(node.b));
    case "pow":
      return power(go(node.a), go(node.b));
    case "root":
      return rootOf(go(node.a), node.index);
    case "fact": {
      const [n, im] = go(node.a);
      if (im !== 0 || !Number.isInteger(n) || n < 0) return [NaN, 0];
      if (n > 170) return [Infinity, 0];
      let result = 1;
      for (let i = 2; i <= n; i++) result *= i;
      return [result, 0];
    }
    case "fn":
      return callFunction(node.name, go(node.a), node.base && go(node.base));
  }
}

function callFunction(name: string, value: Complex, base?: Complex): Complex {
  const [x, im] = value;
  if (name === "abs") return [Math.hypot(x, im), 0];
  if (name === "ln") return log(value);
  if (name === "log") return divide(log(value), base ? log(base) : [Math.LN10, 0]);
  if (im !== 0) return [NaN, 0]; // nobody needs sin(i)
  const call: Record<string, (x: number) => number> = {
    sin: Math.sin,
    cos: Math.cos,
    tan: Math.tan,
    sec: (a) => 1 / Math.cos(a),
    csc: (a) => 1 / Math.sin(a),
    cot: (a) => 1 / Math.tan(a),
    sinh: Math.sinh,
    cosh: Math.cosh,
    tanh: Math.tanh,
    arcsin: Math.asin,
    arccos: Math.acos,
    arctan: Math.atan,
  };
  return [call[name](x), 0];
}

// ---------------------------------------------------------------------------
// Its form, with the order taken out
// ---------------------------------------------------------------------------

const isNumber = (node: Node) => node.t === "num" || node.t === "mixed";
const isInteger = (node: Node) => node.t === "num" && Number.isInteger(Number(node.v));

/** Splits a product or fraction into what's on top and what's on the bottom, and counts its
 *  minus signs. */
function factors(node: Node): { minus: number; top: Node[]; bottom: Node[] } {
  if (node.t === "neg") {
    const inside = factors(node.a);
    return { ...inside, minus: inside.minus + 1 };
  }
  if (node.t === "div") {
    const [a, b] = [factors(node.a), factors(node.b)];
    return { minus: a.minus + b.minus, top: [...a.top, ...b.bottom], bottom: [...a.bottom, ...b.top] };
  }
  if (node.t === "mul") {
    const all = node.items.map(factors);
    return {
      minus: all.reduce((sum, { minus }) => sum + minus, 0),
      top: all.flatMap(({ top }) => top),
      bottom: all.flatMap(({ bottom }) => bottom),
    };
  }
  return { minus: 0, top: [node], bottom: [] };
}

function formOf(node: Node): string {
  switch (node.t) {
    case "num":
      // 0.50 and .5 are the same way of writing it.
      return node.v.includes(".") ? String(Number(node.v)) : node.v.replace(/^0+(?=\d)/, "");
    case "mixed":
      return `${node.whole}&${node.top}/${node.bottom}`;
    case "sym":
      return node.name;
    case "add":
      return `(${node.items.map(formOf).sort().join("+")})`;
    case "neg":
    case "mul":
    case "div": {
      const { minus, top, bottom } = factors(node);
      const under = bottom.map(formOf).sort().join("*");
      // "1/2 √3" and "√3/2" are the same way of writing it, so that 1 doesn't count.
      const over = top.map(formOf).filter((form) => form !== "1" || !under).sort().join("*");
      return `${"-".repeat(minus)}${over || "1"}${under && `/${under}`}`;
    }
    case "pow":
      return `[${formOf(node.a)}^${formOf(node.b)}]`;
    case "root":
      return `root${node.index}[${formOf(node.a)}]`;
    case "fact":
      return `[${formOf(node.a)}!]`;
    case "pm":
      return `±${formOf(node.a)}`;
    case "fn":
      return `${node.name}${node.base ? `_${formOf(node.base)}` : ""}[${formOf(node.a)}]`;
  }
}

// ---------------------------------------------------------------------------
// Is it simplified?
// ---------------------------------------------------------------------------

/** 2^10 should be worked out, but nobody should have to write out 3^40. */
const TOO_BIG_TO_WRITE_OUT = 1_000_000;

const gcd = (a: number, b: number): number => (b === 0 ? Math.abs(a) : gcd(b, a % b));
const hasLetters = (node: Node) => letters(node).length > 0;

/** The biggest whole number that divides every term: 2 for "4 + 6√3". */
function commonFactor(node: Node): number {
  if (isInteger(node)) return Number((node as { v: string }).v);
  if (node.t === "neg") return commonFactor(node.a);
  if (node.t === "add") return node.items.map(commonFactor).reduce(gcd);
  if (node.t === "mul") return node.items.map(commonFactor).reduce((a, b) => a * b, 1);
  return 1;
}

/** Whether some number's square (or cube, and so on) can come out of the root. */
function canComeOut(n: number, index: number) {
  for (let k = 2; k ** index <= n; k++) if (n % k ** index === 0) return true;
  // The 4th root of 9 is √3.
  for (let k = 2; k < index; k++) {
    if (index % k === 0 && Number.isInteger(Number((n ** (1 / k)).toFixed(9)))) return true;
  }
  return false;
}

/** A root or an i that has to be cleared from the bottom of a fraction. */
function isIrrationalBelow(node: Node): boolean {
  if (hasLetters(node)) return false;
  if (node.t === "root" || (node.t === "sym" && node.name === "i")) return true;
  if (node.t === "pow" && isNumber(node.a) && !isInteger(node.b)) return true;
  return ["add", "mul", "neg"].includes(node.t) && children(node).some(isIrrationalBelow);
}

/** A fraction inside a fraction, not counting ones up in an exponent or inside ln( ). */
const hasFraction = (node: Node): boolean =>
  node.t === "div" ||
  node.t === "mixed" ||
  (node.t === "num" && node.v.includes(".")) ||
  (["add", "mul", "neg"].includes(node.t) && children(node).some(hasFraction));

const hasNestedFraction = (node: Node): boolean =>
  node.t === "div"
    ? hasFraction(node.a) || hasFraction(node.b)
    : ["mul", "neg"].includes(node.t) && children(node).some(hasNestedFraction);

/** What gets multiplied, without its power: x for both x and x². */
const baseOf = (node: Node) =>
  node.t === "pow" || node.t === "root" ? `${formOf(node.a)}` : formOf(node);

const hasRepeats = (texts: string[]) => new Set(texts).size < texts.length;

function isSimple(node: Node): boolean {
  switch (node.t) {
    case "num":
      return true;
    case "mixed":
      return node.whole > 0 && node.top > 0 && node.top < node.bottom && gcd(node.top, node.bottom) === 1;
    case "sym":
      return true;
    case "pm":
      return isSimple(node.a);
    case "neg":
      return node.a.t !== "neg" && formOf(node.a) !== "0" && isSimple(node.a);
    case "add": {
      const terms = node.items.map((item) => (item.t === "neg" ? item.a : item));
      if (terms.some((term) => term.t === "add" || term.t === "neg" || formOf(term) === "0")) return false;
      // Two terms that differ only by a number can be put together: 1 + 2, or √2 + 3√2.
      const kinds = terms.map((term) => {
        const { top, bottom } = factors(term);
        const kind = (nodes: Node[]) => nodes.filter((n) => !isNumber(n)).map(formOf).sort().join("*");
        return `${kind(top)}/${kind(bottom)}`;
      });
      return !hasRepeats(kinds) && terms.every(isSimple);
    }
    case "mul":
    case "div":
      if (node.t === "div" && node.ratio && isInteger(node.b) && formOf(node.b) === "1") return isInteger(node.a); // 2:1
      return isSimpleProduct(node);
    case "pow":
      return isSimplePower(node.a, node.b);
    case "root": {
      if (node.a.t === "neg" || node.a.t === "div" || (isNumber(node.a) && !isInteger(node.a))) return hasLetters(node.a) && isSimple(node.a);
      const inside = Math.abs(commonFactor(node.a));
      return isSimple(node.a) && formOf(node.a) !== "1" && inside > 0 && !canComeOut(inside, node.index);
    }
    case "fact":
      return hasLetters(node) || evaluate(node, 0)[0] >= TOO_BIG_TO_WRITE_OUT;
    case "fn":
      return isSimple(node.a) && !isKnownValue(node);
  }
}

function isSimpleProduct(node: Node): boolean {
  if (hasNestedFraction(node)) return false;
  const { minus, top, bottom } = factors(node);
  if (minus > 1) return false; // two minus signs cancel
  if (![...top, ...bottom].every((part) => part.t === "num" || isSimple(part))) return false;

  const [numbersOnTop, numbersBelow] = [top.filter(isNumber), bottom.filter(isNumber)];
  const isOne = (part: Node) => formOf(part) === "1";
  if ([...numbersOnTop, ...numbersBelow].some((part) => formOf(part) === "0")) return false;
  if (numbersBelow.length > 1 || numbersBelow.some(isOne)) return false;
  // "1√3" isn't simplified, but the 1 in "1/2" has to be there.
  if (numbersOnTop.filter((part) => !isOne(part)).length > 1) return false;
  if (numbersOnTop.some(isOne) && (bottom.length === 0 || numbersOnTop.length > 1)) return false;
  if (bottom.length > 0 && [...top, ...bottom].some((part) => isNumber(part) && !isInteger(part))) return false;

  const together = (parts: Node[]) => parts.map(commonFactor).reduce((a, b) => a * b, 1);
  if (bottom.length > 0 && gcd(together(top), together(bottom)) > 1) return false;
  if (bottom.some(isIrrationalBelow)) return false;

  const rest = [...top, ...bottom].filter((part) => !isNumber(part));
  if (hasRepeats(rest.map(baseOf))) return false;
  // √2 · √3 is √6.
  const roots = rest.filter((part) => part.t === "root" && !hasLetters(part)) as { index: number }[];
  if (hasRepeats(roots.map(({ index }) => String(index)))) return false;
  // (1 + √2)(3 + √2) has to be multiplied out. (x + 1)(x + 2) doesn't.
  return rest.filter((part) => part.t === "add" && !hasLetters(part)).length < 2;
}

function isSimplePower(base: Node, by: Node): boolean {
  if (!isSimple(base) || !isSimple(by) || ["0", "1"].includes(formOf(by))) return false;
  if (["0", "1"].includes(formOf(base)) || base.t === "pow") return false;
  if (hasLetters(base)) return true;
  if (by.t === "fn" && by.name === "ln" && base.t === "sym" && base.name === "e") return false;
  if (base.t === "sym") return base.name !== "i";
  if (hasLetters(by)) return true;
  if (isInteger(base)) {
    const [size] = evaluate({ t: "pow", a: base, b: by }, 0);
    if (isInteger(by)) return size >= TOO_BIG_TO_WRITE_OUT;
    // 2^(1/3) is fine. 2^(3/2) is 2√2, and 8^(1/3) is 2.
    if (by.t !== "div" || !isInteger(by.a) || !isInteger(by.b)) return by.t !== "neg" || !isRational(by.a);
    const [up, down] = [Number(formOf(by.a)), Number(formOf(by.b))];
    return up < down && !canComeOut(Number(formOf(base)) ** up, down);
  }
  // Something like (1 + √2)^2 or (√2)^3 can be worked out. (1 + √2)^50 can't, really.
  return isInteger(by) && Number(formOf(by)) > 10;
}

const isRational = (node: Node): boolean =>
  isNumber(node) || (node.t === "div" && isInteger(node.a) && isInteger(node.b));

/** The bottom of the fraction a number is equal to, or 0 if it isn't a simple fraction. */
function bottomOf(value: number, limit: number) {
  for (let bottom = 1; bottom <= limit; bottom++) {
    const top = value * bottom;
    if (Math.abs(top - Math.round(top)) <= 1e-13 * Math.max(1, Math.abs(top))) return bottom;
  }
  return 0;
}

/** Functions with an exact answer students know, such as sin(π/6), ln(e²) and log(100). */
function isKnownValue(node: Node & { t: "fn" }) {
  if (hasLetters(node)) return false;
  if (node.name === "abs") return true;
  const [[value], [inside]] = [evaluate(node, 0), evaluate(node.a, 0)];
  if (node.name.endsWith("h")) return inside === 0;
  if (node.name.startsWith("arc")) return bottomOf(value / Math.PI, 12) > 0;
  if (["ln", "log"].includes(node.name)) return bottomOf(value, 12) > 0;
  return bottomOf((inside * 12) / Math.PI, 1) > 0;
}

/** A last check on plain numbers: if it equals a whole number or a fraction, it has to be
 *  written as one. This catches things like √2 · √8 whatever they look like. */
function looksFinished(node: Node, [value, imaginary]: Complex) {
  // Something like 20! is allowed to stay that way (isSimple checked it).
  if (Math.abs(imaginary) > 1e-12 || Math.abs(value) >= TOO_BIG_TO_WRITE_OUT) return true;
  if (bottomOf(value, 1000) === 0) return true;
  return isRational(node.t === "neg" ? node.a : node) || (node.t === "div" && node.a.t === "neg" && isRational({ ...node, a: node.a.a }));
}
