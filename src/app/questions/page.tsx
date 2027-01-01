import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { Suspense } from "react";
import { TextLink } from "@/components/AuthForm";
import { MathText } from "@/components/MathText";
import { getAllDivisions, requireEditor } from "@/lib/account";
import { findQuestions, getTests, type BankQuestion } from "@/lib/question-bank";
import { countReports } from "@/lib/reports";

export const metadata: Metadata = { title: "Question bank" };

// For coaches and site admins: search the team's questions, verified or not. The filters live
// in the web address, so Back and reload keep them.
export default function QuestionBankPage({ searchParams }: PageProps<"/questions">) {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">Question bank</h1>
      <Suspense fallback={<p className="text-muted">Loading…</p>}>
        <Bank searchParams={searchParams} />
      </Suspense>
      <TextLink href="/me">Back to Me</TextLink>
    </div>
  );
}

async function Bank({ searchParams }: Pick<PageProps<"/questions">, "searchParams">) {
  const [{ userId, team }, params] = await Promise.all([requireEditor(), searchParams]);
  // An address can hold the same filter twice; then it's a list, and we ignore it.
  const param = (name: string) => {
    const value = params[name];
    return typeof value === "string" ? value.trim() : "";
  };
  const words = param("words");
  const divisionId = param("division");
  const sourceId = param("source");
  const status = param("status");

  const [divisions, tests, reports, found] = await Promise.all([
    getAllDivisions(),
    getTests(team.id),
    countReports(team.id),
    findQuestions(team.id, {
      words,
      divisionId,
      sourceId,
      verified: status === "verified" ? true : status === "unverified" ? false : undefined,
    }),
  ]);
  const unchecked = tests.reduce((sum, test) => sum + test.unchecked, 0);

  return (
    <>
      {reports > 0 && (
        <Link
          href="/questions/reports"
          className="flex min-h-12 items-center justify-center rounded-lg border border-wrong bg-surface px-4 font-semibold text-wrong"
        >
          Problems reported by students ({reports})
        </Link>
      )}
      {unchecked > 0 && (
        <Link
          href="/questions/check"
          className="flex min-h-12 items-center justify-center rounded-lg bg-accent px-4 font-semibold text-on-accent"
        >
          Check questions ({unchecked} left)
        </Link>
      )}

      <Form
        // Next.js keeps visited pages in memory. This makes the boxes match the address.
        key={[userId, words, divisionId, sourceId, status].join("|")}
        action="/questions"
        className="grid grid-cols-2 gap-3 rounded-lg border border-line bg-surface p-4"
      >
        <label className="col-span-2 flex flex-col gap-1">
          <span className="font-semibold">Words in the question</span>
          <input
            type="search"
            name="words"
            defaultValue={words}
            maxLength={100}
            className="min-h-11 rounded-lg border border-muted bg-surface px-3 text-base"
          />
        </label>
        <div className="col-span-2">
          <Filter label="Test" name="source" value={sourceId} all="All tests" options={tests} />
        </div>
        <Filter
          label="Division"
          name="division"
          value={divisionId}
          all="All"
          options={divisions}
        />
        <Filter
          label="Status"
          name="status"
          value={status}
          all="All"
          options={[
            { id: "unverified", name: "Not verified" },
            { id: "verified", name: "Verified" },
          ]}
        />
        <button
          type="submit"
          className="col-span-2 min-h-11 rounded-lg border border-accent px-4 font-semibold text-accent"
        >
          Search
        </button>
      </Form>

      <p role="status" className="text-muted">
        {found.count === 0
          ? "No questions match."
          : found.count === 1
            ? "1 question"
            : `${found.count} questions`}
        {found.count > found.questions.length &&
          `. Showing ${found.questions.length}. Pick a test to see all of its questions.`}
      </p>
      <ul className="flex flex-col gap-3">
        {found.questions.map((question) => (
          <li key={question.id}>
            <Result question={question} />
          </li>
        ))}
      </ul>
    </>
  );
}

function Filter({
  label,
  name,
  value,
  all,
  options,
}: {
  label: string;
  name: string;
  value: string;
  /** The first option, which turns this filter off. */
  all: string;
  options: { id: string; name: string }[];
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="font-semibold">{label}</span>
      <select
        name={name}
        defaultValue={value}
        className="min-h-11 w-full rounded-lg border border-muted bg-surface px-3 text-base"
      >
        <option value="">{all}</option>
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.name}
          </option>
        ))}
      </select>
    </label>
  );
}

/** One question in the list. The link's invisible "after" layer makes the whole card tappable. */
function Result({ question }: { question: BankQuestion }) {
  const { id, source_detail, source, division, difficulty, verified, prompt } = question;
  return (
    <article className="relative flex flex-col gap-2 rounded-lg border border-line bg-surface p-4 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent">
      <div className="flex items-start justify-between gap-3">
        <h2 className="min-w-0 font-semibold break-words">
          <Link
            href={`/questions/${id}`}
            className="outline-none after:absolute after:inset-0 after:content-['']"
          >
            {source_detail} {source.name}
          </Link>
        </h2>
        <span className={`shrink-0 text-sm ${verified ? "text-correct" : "text-muted"}`}>
          {verified ? "✓ Verified" : "Not verified"}
        </span>
      </div>
      {/* Long questions are cut off here. Open one to read all of it. */}
      <div className="max-h-24 overflow-hidden">
        <MathText text={prompt} />
      </div>
      <p className="text-sm text-muted">
        {division.name}
        {difficulty && ` · Difficulty ${difficulty}`}
      </p>
    </article>
  );
}
