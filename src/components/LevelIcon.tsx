import type { Level } from "@/lib/levels";

/** A level's picture. The level's name is always written next to it, so screen readers skip it. */
export function LevelIcon({
  level,
  className = "size-6 text-accent",
}: {
  level: Level;
  /** Its size and color. */
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={`shrink-0 ${className}`}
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
