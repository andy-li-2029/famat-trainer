import Link from "next/link";
import type { DivisionChoice } from "@/lib/account";
import type { PastTest } from "@/lib/results";

/** Handed-in tests with their scores. Tapping one opens its results. */
export function TestList({ tests, divisions }: { tests: PastTest[]; divisions: DivisionChoice[] }) {
  return (
    <ul className="flex flex-col gap-2">
      {tests.map((test) => (
        <li key={test.id}>
          <Link
            href={`/tests/${test.id}`}
            prefetch={false}
            className="flex min-h-14 items-center justify-between gap-3 rounded-lg border border-line bg-surface px-4 py-2"
          >
            <span>
              <span className="block font-semibold">
                {divisions.find((division) => division.id === test.divisionId)?.name ?? "Test"}
                {test.isTopic ? " · Topic test" : " · Mock test"}
              </span>
              <span className="text-sm text-muted">{test.date}</span>
            </span>
            <span className="font-semibold">
              {test.score} <span className="text-sm text-muted">out of {test.best}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
