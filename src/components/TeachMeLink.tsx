import Link from "next/link";
import type { ReactNode } from "react";

/** The "Teach me this" button under a solution. Opens the question's lesson page. */
export function TeachMeLink({
  href,
  lessonTitle,
  note,
}: {
  href: string;
  /** Missing if only the steps are ready. */
  lessonTitle: string | null;
  note?: ReactNode;
}) {
  return (
    <Link
      href={href}
      prefetch={false} // a page can show 30 of these, and most won't be tapped
      className="flex min-h-11 flex-col justify-center rounded-lg border border-accent bg-surface px-4 py-2 font-semibold text-accent"
    >
      {lessonTitle ? `Teach me this: ${lessonTitle}` : "Show me step by step"}
      {note && <span className="text-sm font-normal text-muted">{note}</span>}
    </Link>
  );
}
