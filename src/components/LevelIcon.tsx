import type { Level } from "@/lib/levels";

/** A level's picture. The level's name is always written next to it, so screen readers skip it. */
export function LevelIcon({ level }: { level: Level }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="size-6 shrink-0 text-accent"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={level.icon} />
    </svg>
  );
}
