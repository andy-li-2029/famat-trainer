import type { Metadata } from "next";
import { Suspense } from "react";
import { TextLink } from "@/components/AuthForm";
import { LessonView, WorkedQuestionView } from "@/components/LessonView";
import { canEditQuestions, requireMember } from "@/lib/account";
import { getExplanation } from "@/lib/lessons";
import { isId } from "@/lib/question-bank";

export const metadata: Metadata = { title: "Teach me this" };

// The longer explanation for one question: the lesson behind it, then the question worked step
// by step. The id in the address is the question's.
export default function LearnPage(props: PageProps<"/learn/[id]">) {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <Learn {...props} />
    </Suspense>
  );
}

async function Learn({ params, searchParams }: PageProps<"/learn/[id]">) {
  const [member, { id }, from] = await Promise.all([requireMember(), params, searchParams]);
  const [explanation, isEditor] = await Promise.all([
    getExplanation(member.team.id, id),
    canEditQuestions(member),
  ]);

  const backTo =
    whereFrom(from) ??
    (isEditor
      ? { href: `/questions/${id}`, text: "Back to the question" }
      : { href: "/tests", text: "Back to Tests" });
  const back = <TextLink href={backTo.href}>{backTo.text}</TextLink>;

  if (!explanation) {
    return (
      <>
        <p>There&apos;s no lesson here for you yet.</p>
        {back}
      </>
    );
  }

  const { worked, lesson, extra } = explanation;
  // Only coaches and site admins ever get unchecked ones.
  const unchecked = [lesson, extra, worked].some((item) => item && !item.verified);
  // The page to check it on. The steps are on the main lesson's page.
  const toCheck = lesson?.verified && worked.verified ? extra : lesson;
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col">
        <h1 className="text-2xl font-semibold">{lesson?.title ?? "Step by step"}</h1>
        {lesson && (
          <a
            href="#your-question"
            className="inline-flex min-h-11 items-center self-start text-accent underline"
          >
            Skip to your question
          </a>
        )}
        {unchecked && (
          <p className="text-muted">
            Part of this isn&apos;t checked yet. Students can&apos;t see that part.
            {toCheck && (
              <>
                {" "}
                <TextLink href={`/lessons/${toCheck.id}`}>Check it</TextLink>
              </>
            )}
          </p>
        )}
      </div>
      {lesson && <LessonView lesson={lesson} />}

      <section id="your-question" className="flex scroll-mt-20 flex-col gap-4">
        <h2 className="text-xl font-semibold">Your question</h2>
        <WorkedQuestionView worked={worked} />
      </section>

      {extra && (
        <details className="rounded-lg border border-line bg-surface">
          <summary className="flex min-h-11 cursor-pointer items-center px-4 py-2 font-semibold text-accent">
            This question also uses: {extra.title}
          </summary>
          <LessonView lesson={extra} />
        </details>
      )}
      {back}
    </div>
  );
}

/** The page they came from, so "Back" lands on the same question. */
function whereFrom({ test, ciphering, practice, summary, daily, saved, n }: Awaited<PageProps<"/learn/[id]">["searchParams"]>) {
  const position = Number(n) > 0 ? Number(n) : null;
  const hash = position ? `#question-${position}` : "";
  if (typeof test === "string" && isId(test)) {
    return { href: `/tests/${test}${hash}`, text: "Back to your results" };
  }
  if (typeof ciphering === "string" && isId(ciphering)) {
    return { href: `/tests/ciphering/${ciphering}${hash}`, text: "Back to ciphering" };
  }
  // In the middle of a practice set, or from the list at the end of one.
  if (typeof practice === "string" && isId(practice)) {
    return { href: `/practice/${practice}${position ? `?q=${position}` : ""}`, text: "Back to practice" };
  }
  if (saved) return { href: "/saved", text: "Back to saved questions" };
  if (daily === "amc") return { href: "/daily?contest=amc", text: "Back to the Daily AMC Problem" };
  if (daily) return { href: "/daily", text: "Back to the Daily FAMAT Problem" };
  if (typeof summary === "string" && isId(summary)) {
    return { href: `/practice/${summary}${hash}`, text: "Back to your results" };
  }
  return null;
}
