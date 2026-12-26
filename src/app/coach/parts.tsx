import type { ReactNode } from "react";

// Small pieces that the dashboard's pages share.

/** Shown to site admins who aren't coaches. */
export function SampleNotice() {
  return (
    <p className="rounded-lg border border-accent bg-surface p-3">
      These students are made up. Only coaches can see real ones.
    </p>
  );
}

export function Section({ title, about, children }: { title: string; about?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-lg font-semibold">{title}</h2>
      {about && <p className="text-sm text-muted">{about}</p>}
      {children}
    </section>
  );
}

/** One topic: its name and some notes on the left, and a percent on the right if there is one. */
export function TopicRow({
  name,
  percent,
  notes,
}: {
  name: string;
  percent: number | null;
  /** Empty ones are left out. */
  notes: (string | null)[];
}) {
  return (
    <li className="flex min-h-14 items-center justify-between gap-4 rounded-lg border border-line bg-surface px-4 py-2">
      <span className="min-w-0">
        <span className="block font-semibold break-words">{name}</span>
        {notes.map(
          (note) =>
            note && (
              <span key={note} className="block text-sm text-muted">
                {note}
              </span>
            ),
        )}
      </span>
      {percent !== null && <span className="shrink-0 text-lg font-semibold">{percent}%</span>}
    </li>
  );
}

/** A box that opens when tapped. <details> does that without any code in the browser. */
export function Closed({ title, children }: { title: string; children: ReactNode }) {
  return (
    // On slow Wi-Fi it can be tapped open before React is ready. That's fine, not a bug.
    <details className="group rounded-lg border border-line bg-surface" suppressHydrationWarning>
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-4 py-2 font-semibold [&::-webkit-details-marker]:hidden">
        {title}
        <span aria-hidden className="text-2xl leading-none text-muted group-open:rotate-180">
          ▾
        </span>
      </summary>
      <div className="flex flex-col gap-3 border-t border-line px-4 py-3">{children}</div>
    </details>
  );
}
