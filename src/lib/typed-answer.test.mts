// Checks how typed answers are read and compared. Run: npm run test:answers
// Every answer here is made up.

import assert from "node:assert/strict";
import { test } from "node:test";
import { answerColumns, isRight, keyFor, readAccepted, verdictOn, type Verdict } from "./typed-answer.ts";
import { readTyped } from "./typed-math.ts";

function check(typed: string, accepted: string, exactForm = false): Verdict | "can't read" {
  try {
    return verdictOn(typed, [accepted], exactForm);
  } catch (error) {
    assert.equal((error as Error).constructor.name, "TypingError", `${typed}: ${error}`);
    return "can't read";
  }
}

/** Each row is [the right answer, everything typed that should get this verdict]. */
function all(verdict: Verdict | "can't read", rows: [string, string[]][], exactForm = false) {
  for (const [accepted, typed] of rows) {
    for (const text of typed) {
      assert.equal(check(text, accepted, exactForm), verdict, `typed ${text}, answer ${accepted}`);
    }
  }
}

test("the same answer written another way is right", () => {
  all("right", [
    ["42", ["42", " 42 ", "42.", "042", "42.0", "+42"]],
    ["1/2", ["1/2", "0.5", ".5", "0.50", "\\frac{1}{2}", "$\\dfrac{1}{2}$", "(1)/(2)"]],
    ["-1/2", ["-1/2", "(-1)/2", "-(1/2)", "−1/2", "-0.5", "1/-2"]],
    ["7/2", ["7/2", "3 1/2", "3.5"]],
    ["-7/2", ["-3 1/2"]],
    ["√3/2", ["sqrt(3)/2", "sqrt3/2", "√3/2", "1/2*√3", "(√3)/2", "1/2 sqrt 3", "\\frac{\\sqrt{3}}{2}", "0.5√3"]],
    ["2√2", ["2sqrt2", "2*√2", "√2*2", "2√(2)", "2 \\cdot \\sqrt{2}"]],
    ["5pi", ["5π", "5 pi", "π*5", "5PI", "5\\pi"]],
    ["pi/6", ["π/6", "1/6π", "(1/6)π"]],
    ["ln(4)", ["2ln(2)", "2ln2", "ln 4", "LN4", "ln4"]],
    ["e^2", ["e²", "e^(2)", "e^{2}"]],
    ["e^(-2)", ["e^-2", "1/e^2"]],
    ["1024", ["1024", "1,024"]],
    ["3^40", ["3^40"]],
    ["20!", ["20!", "2432902008176640000"]],
    ["∛2", ["cbrt(2)", "2^(1/3)", "\\sqrt[3]{2}"]],
    ["∛4", ["2^(2/3)"]],
    ["3+2i", ["3 + 2i", "2i+3"]],
    ["∞", ["infinity", "inf", "\\infty"]],
    ["no solution", ["No solution", "no  solution"]],
    ["dne", ["DNE"]],
    ["sin(1)", ["sin 1"]],
    ["arctan(2)", ["tan^-1(2)", "atan 2"]],
    ["log(5)", ["log 5", "log_10(5)"]],
  ]);
});

test("capitals are kept for drawing, but never change what it means", () => {
  const typed = readTyped("X + C");
  const sum = typed.kind === "items" && typed.items[0].kind === "value" && typed.items[0].node;
  assert.deepEqual(sum && sum.t === "add" && sum.items.map((item) => item.t === "sym" && item.shown), ["X", "C"]);
  all("right", [["x+C", ["X+c", "C+X"]], ["e^2", ["E^2"]], ["2√3", ["2SQRT(3)", "2Sqrt3"]], ["3 or 5", ["3 Or 5"]]]);
});

test("order never matters, except in a point or an interval", () => {
  all("right", [
    ["√2 - 1", ["-1 + √2", "-1+sqrt(2)"]],
    ["(√6-√2)/4", ["(-√2+√6)/4", "√6/4 - √2/4"]],
    ["3 or 5", ["5 or 3", "3, 5", "5,3", "3 and 5", "{3, 5}", "x = 5 or x = 3", "5; 3"]],
    ["1, 2, 3", ["3, 1, and 2", "2,3,1"]],
    ["±3", ["3, -3", "-3 or 3", "+/-3", "±3"]],
    ["2+3i, 2-3i", ["2-3i, 2+3i", "2±3i"]],
    ["(3, 4)", ["(3,4)", "( 3 , 8/2 )".replace("8/2", "4")]],
    ["[0, ∞)", ["[0,infinity)"]],
  ]);
  all("wrong", [
    ["(3, 4)", ["(4, 3)", "3, 4", "[3, 4)"]],
    ["3 or 5", ["3", "3 or 5 or 7", "3 or 6"]],
    ["[0, 1)", ["(0, 1)", "[0, 1]"]],
  ]);
});

test("answers with letters", () => {
  all("right", [
    ["2x+3", ["3+2x", "3 + x*2", "2X+3"]],
    ["2(x+1)", ["2x+2", "(1+x)2".replace("(1+x)2", "2(1+x)")]],
    ["(x+1)(x-2)", ["(x-2)(x+1)", "x^2-x-2", "x²-x-2"]],
    ["x^2/2 + C", ["C + x^2/2", "1/2x^2+c", "(1/2)x^2 + C"]],
    ["5", ["x=5", "5 = x"]],
    ["x = 5", ["5", "x=5"]],
    ["y = 2x + 3", ["y=3+2x", "2x - y = -3", "2x+3=y"]],
    ["2x+3y=6", ["3y+2x=6", "6=2x+3y", "4x+6y=12"]],
    ["x > 3", ["3 < x"]],
    ["-1 < x <= 2", ["-1<x≤2", "2>=x>-1"]],
    ["1/(2√x)", ["1/(2sqrt(x))"]],
    ["sin(x)cos(x)", ["cos x sin x", "sin x cos x"]],
    ["sin^2 x", ["sin(x)^2", "(sin x)^2"]],
    ["-2xsin(x^2)", ["-2x sin(x^2)", "-2xsin x^2"]],
  ]);
  all("wrong", [
    ["2x+3", ["2x-3", "2y+3", "5"]],
    ["x = 5", ["y = 5", "x = 4"]],
    ["x > 3", ["x < 3", "x >= 3", "3"]],
    ["y = 2x + 3", ["y = 2x + 4"]],
  ]);
});

test("the right value has to be simplified", () => {
  all("not simplified", [
    ["1/2", ["2/4", "3/6", "1/3+1/6", "1-1/2", "sin(π/6)", "2^-1", "0.25*2", "(1/4)/(1/2)", "√(1/4)"]],
    ["84", ["12*7", "80+4", "84/1", "168/2", "√7056", "(84)*1", "|-84|", "--84".replace("--84", "-(-84)")]],
    ["2√2", ["√8", "√2*2*1", "√2+√2", "√2*√4", "4/√2", "2^(3/2)", "2*2^(1/2)*1", "4√2/2"]],
    ["√2/2", ["1/√2", "2√2/4", "√(1/2)", "sin(π/4)", "2^(-1/2)", "√8/4"]],
    ["√6", ["√2*√3", "√2√3"]],
    ["1+2√3", ["(2+4√3)/2", "1+√12", "2√3+2-1"]],
    ["√3-1", ["2/(√3+1)", "2/(1+√3)"]],
    ["3+2√2", ["(1+√2)^2", "(1+√2)(1+√2)"]],
    ["2", ["ln(e^2)", "log(100)", "log_2(4)", "√4", "∛8", "8^(1/3)", "2^1", "4/2", "2/1"]],
    ["π/4", ["arctan(1)", "2π/8"]],
    ["1024", ["2^10", "4^5"]],
    ["120", ["5!"]],
    ["7/2", ["3+1/2", "2 3/2", "3 2/4", "14/4"]],
    ["-1", ["i^2"]],
    ["2x", ["x+x", "4x/2"]],
    ["x^2", ["x*x"]],
    ["3 or 5", ["6/2 or 5"]],
    ["(3, 4)", ["(6/2, 4)"]],
    ["e", ["e^1"]],
    ["-i", ["1/i"]],
    ["√3", ["9^(1/4)", "1√3"]],
  ]);
});

test("a rounded or different value is just wrong", () => {
  all("wrong", [
    ["√2", ["1.414", "1.41421356", "-√2", "2"]],
    ["1/3", ["0.333", "0.3333333333", "3"]],
    ["π", ["3.14", "22/7", "180"]],
    ["1/2", ["2", "1/3", "-1/2"]],
    ["3^20", ["3486784400"]],
    ["1/2598960", ["1/2598961"]],
    ["no solution", ["0", "infinity"]],
  ]);
});

test("when the question asks for a form, only that form counts", () => {
  all("right", [
    ["7/2", ["7/2", "\\frac{7}{2}", "(7)/(2)"]],
    ["(x+1)(x-2)", ["(x-2)(1+x)"]],
    ["2/4", ["2/4"]],
    ["√2 - 1", ["-1+√2"]],
    ["3 1/2", ["3 1/2"]],
  ], true);
  all("wrong form", [
    ["7/2", ["3.5", "3 1/2", "14/4"]],
    ["0.5", ["1/2"]],
    ["(x+1)(x-2)", ["x^2-x-2"]],
    ["ln(4)", ["2ln(2)"]],
  ], true);
});

test("an answer key that isn't simplified still counts as written", () => {
  all("right", [["√8", ["√8", "2√2"]], ["2/4", ["2/4", "1/2"]]]);
});

test("a list of right answers is checked before it is saved", () => {
  assert.deepEqual(readAccepted([" 1/2 ", "√2"]), ["1/2", "√2"]);
  for (const bad of [[], "1/2", [3], ["1/2", "3 cats 4"], [""]]) assert.equal(typeof readAccepted(bad), "string");
});

test("things the app can't read say so instead of counting as wrong", () => {
  all("can't read", [
    ["1", ["", "  ", "(3", "3)", "3+", "*3", "√", "3 4", "50%", "$ ", "2^", "1/0", "3//4", "\\foo", "#",
      "or", "3 or", "(1,2", "1".repeat(121), "3..4", "ln(0)", "()", "|3", "=", "x="]],
  ]);
});

test("intervals can be joined", () => {
  all("right", [
    ["(-∞, -2) ∪ [1/2, 3)", ["(-inf,-2) U [0.5,3)", "[1/2,3) ∪ (-∞,-2)", "(-∞,-2)u[1/2,3)", "(-∞,-2) \\cup [\\frac{1}{2},3)", "(-∞,-2) union [1/2,3)", "(-∞,-2) or [1/2,3)"]],
    ["(-∞, -1] ∪ {0} ∪ [1, ∞)", ["{0} ∪ (-∞,-1] ∪ [1,∞)", "(-∞,-1]∪[0,0]∪[1,∞)", "(-∞,-1] U {0} u [1,∞)"]],
  ]);
  all("wrong", [["(-3,-1) ∪ (3,4)", ["(-3,-1)", "[-3,-1) ∪ (3,4)", "(-3,4)", "(-1,-3) ∪ (3,4)", "(-3,-1) ∪ (3,5)"]]]);
  all("not simplified", [["(1/2, 1) ∪ (3, 4)", ["(2/4, 1) ∪ (3, 4)"]]]);
  all("can't read", [["(1,2) ∪ (3,4)", ["(1,2) ∪", "∪", "(1,2) ∪ x>3", "∪ (1,2)"]]]);
});

test("matrices", () => {
  all("right", [
    ["[6, 0; -5, 1/2]", ["[[6,0],[-5,1/2]]", "[6,0;-5,0.5]", "\\begin{bmatrix} 6 & 0 \\\\ -5 & \\frac{1}{2} \\end{bmatrix}", "X = [6, 0; -5, 1/2]"]],
    ["[1, 2, 3; 4, 5, 6]", ["[[1,2,3],[4,5,6]]"]],
  ]);
  all("wrong", [["[1, 2; 3, 4]", ["[1, 3; 2, 4]", "[2, 1; 3, 4]", "[1, 2, 3, 4]", "[1; 2; 3; 4]", "1, 2, 3, 4", "[1, 2, 3; 4, 5, 6]"]]]);
  all("not simplified", [["[1/2, 2; 3, 4]", ["[2/4, 2; 3, 4]"]]]);
  all("can't read", [["[1, 2; 3, 4]", ["[1 2; 3 4]", "[1, 2; 3]", "[1, 2; 3, 4", "[[1,2],[3,4]", "[ , ; , ]", "[1, 2; ±3, 4]"]]]);
});

test("times, ratios, vectors, degrees and Greek letters", () => {
  all("right", [
    ["6:00 PM", ["6 pm", "6:00pm", "6:00 p.m.", "06:00 PM"]],
    ["3:2", ["3/2", "3 : 2", "1.5"]],
    ["2:1", ["2", "2:1"]],
    ["<1, -2, 3>", ["⟨1,-2,3⟩", "\\langle 1,-2,3 \\rangle"]],
    ["20", ["20°", "20 degrees", "20^\\circ", "20deg"]],
    ["tan(θ/2)", ["tan(theta/2)", "\\tan(\\theta/2)"]],
    ["cot2θ", ["cot(2θ)", "1/tan(2theta)"]],
    ["cosh 2", ["cosh(2)", "(e^2+e^(-2))/2"]],
  ]);
  all("wrong", [["6:00 PM", ["6:00 AM", "6:01 pm", "6"]], ["θ", ["x", "2θ", "φ"]], ["<1, 2>", ["<2, 1>"]]]);
  all("not simplified", [["3:2", ["6:4"]]]);
  all("can't read", [["1", ["13:00 PM", "5:75 pm", "<1, 2", "3:"]]]);
});

test("what comes before the = can be left out, but not mixed up", () => {
  all("right", [
    ["2x", ["f(x) = 2x", "y' = 2x", "dy/dx = 2x"]],
    ["y' = -9", ["-9", "dy/dx = -9", "y’ = -9"]],
    ["2", ["I = 2", "e = 2", "f(3) = 2".replace("(3)", "(t)")]],
  ]);
  all("wrong", [["f(x) = 2x", ["g(x) = 2x", "f(x) = 3x"]], ["y' = 3", ["y = 3"]]]);
});

test("units get a message instead of a wrong answer", () => {
  for (const text of ["15 ft", "15ft", "15 square feet", "15 cm^2", "15 cm²", "7π in", "1 hour and 12 minutes", "15 units."]) {
    assert.throws(() => keyFor(text), /Leave out units/, text);
  }
  for (const text of ["15", "3 sec(1)", "2 sin x", "2x+c", "15m", "5s"]) keyFor(text);
});

test("a log's base can be typed without the underscore", () => {
  all("right", [["log_2(7)", ["log2(7)", "log2 7", "\\log_2 7", "ln7/ln2", "1+log2(3.5)"]], ["log(2)", ["log 2", "log(2)"]]]);
  all("wrong", [["log_2(7)", ["log(7)", "log 2 * 7"]]]);
});

test("a mixed number times π is simplified", () => {
  all("right", [["45π/2", ["22 1/2 π", "22.5π"]]]);
  all("not simplified", [["45π/2", ["22 2/4 π", "90π/4"]]]);
});

test("the order of letters counts when the answer is in capitals", () => {
  const { answer_keys, exact_form } = answerColumns({ accepted: ["PRQ"], exactForm: false });
  assert.equal(exact_form, true);
  const right = (text: string) => isRight(keyFor(text), answer_keys!, exact_form);
  for (const text of ["PRQ", "prq", "P, R, Q", "p,r and q"]) assert.ok(right(text), text);
  for (const text of ["QRP", "PQR", "P, Q, R", "PR", "PRQS"]) assert.ok(!right(text), text);
  assert.equal(verdictOn("QRP", ["PRQ"], true), "wrong");
  // These aren't lists of letters in an order.
  for (const text of ["xy", "A, E", "no solution", "A", "AB", "2AB"]) {
    assert.equal(answerColumns({ accepted: [text], exactForm: false }).exact_form, false, text);
  }
  all("right", [["xy", ["yx", "x*y"]], ["A, E", ["E, A", "a and e", "AE"]]]);
});

test("huge numbers have to match exactly", () => {
  all("right", [
    ["7^1503 - 1", ["7^1503-1", "-1+7^1503", "7*7^1502 - 1"]],
    ["2^1207", ["2*2^1206"]],
    ["200!", ["200*199!"]],
    ["10^12", ["1000000000000", "1,000,000,000,000"]],
    ["1234567890.5", ["2469135781/2"]],
  ]);
  all("wrong", [
    ["7^1503 - 1", ["7^1503", "7^1503+1", "7^1504-1", "1"]],
    ["2^1207", ["2^1207-1", "2^1208"]],
    ["10^13", ["10^13+1", "10000000000001"]],
  ]);
});

test("a rearranged equation is never lost to rounding", () => {
  all("right", [["15x-4y+z=9", ["z=9-15x+4y", "z = 4y - 15x + 9", "30x-8y+2z=18"]]]);
  for (let a = 2; a <= 12; a++) {
    for (let b = 2; b <= 12; b++) {
      for (let c = 1; c <= 12; c++) all("right", [[`${a}x-${b}y+z=${c}`, [`z=${c}-${a}x+${b}y`]]]);
    }
  }
});

test("it never hangs or crashes on random typing", () => {
  const pieces = ["1", "2", "x", "(", ")", "√", "π", "^", "/", "+", "-", "*", ",", "|", "ln", "sin", " ", "e", "i", ".", "!", "=", "±", "{", "}", "[", "]", "or", "\\frac", "<", ">", "∞", "∪", "θ", ";", ":", "'", "°", "log2", "U", "{0}", "f(x)=", "^9^9"];
  let seed = 7;
  const next = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  let readable = 0;
  for (let i = 0; i < 40000; i++) {
    const text = Array.from({ length: 1 + next(9) }, () => pieces[next(pieces.length)]).join("");
    try {
      const key = keyFor(text);
      readable++;
      assert.ok(key.values.every(Number.isFinite), text);
      assert.ok(isRight(key, [keyFor(text)], true), text);
      assert.ok(JSON.stringify(key).length < 5000, text);
    } catch (error) {
      if ((error as Error).constructor.name !== "TypingError") throw new Error(`${text}: ${error}`);
    }
  }
  assert.ok(readable > 1000);
});
