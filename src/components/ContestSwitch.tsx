import Link from "next/link";
import type { Program } from "@/lib/programs";

/** The FAMAT / AMC switch at the top of Tests and Practice. Two links, so Back works. */
export function ContestSwitch({ path, current }: { path: "/tests" | "/practice"; current: Program }) {
  return (
    <nav aria-label="Contest" className="grid grid-cols-2 gap-2">
      {(["famat", "amc"] satisfies Program[]).map((program) => {
        const on = program === current;
        return (
          <Link
            key={program}
            href={program === "famat" ? path : { pathname: path, query: { contest: program } }}
            aria-current={on ? "page" : undefined}
            className={`flex min-h-11 items-center justify-center rounded-lg border px-3 font-semibold ${
              on ? "border-accent bg-accent text-on-accent" : "border-line bg-surface text-muted"
            }`}
          >
            {program === "famat" ? "FAMAT" : "AMC"}
          </Link>
        );
      })}
    </nav>
  );
}
