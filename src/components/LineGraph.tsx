"use client";

import { useState, type PointerEvent } from "react";

export type LinePoint = {
  /** How high up, from 0 (the bottom line) to 1 (the top line). */
  height: number;
  /** Shown under the graph while this point is picked. */
  caption: string;
};

// The drawing's own units. The browser stretches it to fit the screen.
const WIDTH = 340;
const LEFT = 40;
const RIGHT = 328;
const TOP = 12;
const BOTTOM = 142;

/** With more points than this, a dot on each one would hide the line. */
const MOST_DOTS = 20;

const y = (height: number) => BOTTOM - height * (BOTTOM - TOP);

/** A line graph. Tapping or dragging picks a point; until then it's the last one. Drawn by hand
 *  as an SVG picture, which saves students' phones from downloading a chart library. */
export function LineGraph({
  label,
  points,
  scale,
  start,
  end,
  dots = false,
}: {
  /** What the graph shows, for screen readers. */
  label: string;
  /** At least one, oldest first. */
  points: LinePoint[];
  /** The words next to the bottom, middle and top lines. */
  scale: [string, string, string];
  /** The words under the first and last points. */
  start: string;
  end: string;
  /** Mark every point, for when each one is a thing of its own, like a test. */
  dots?: boolean;
}) {
  const [touched, setTouched] = useState<number | null>(null);
  const last = points.length - 1;
  const shown = Math.min(touched ?? last, last);

  // With a single point there's no line yet, so it goes in the middle.
  const x = (index: number) =>
    last === 0 ? (LEFT + RIGHT) / 2 : LEFT + (index / last) * (RIGHT - LEFT);

  function touch(event: PointerEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const at = ((event.clientX - box.left) / box.width) * WIDTH;
    const nearest = Math.round(((at - LEFT) / (RIGHT - LEFT)) * last);
    setTouched(Math.min(last, Math.max(0, nearest)));
  }

  return (
    <div className="flex flex-col gap-1">
      <svg
        viewBox={`0 0 ${WIDTH} 166`}
        role="img"
        aria-label={label}
        onPointerDown={touch}
        onPointerMove={touch}
        // Dragging sideways moves along the line, and up or down still scrolls the page.
        // The limit is for laptops: the words stretch along with the drawing.
        className="mx-auto w-full max-w-md touch-pan-y select-none"
      >
        {scale.map((words, i) => (
          <g key={i}>
            <line x1={LEFT} x2={RIGHT} y1={y(i / 2)} y2={y(i / 2)} className="stroke-line" />
            <text x={LEFT - 6} y={y(i / 2) + 4} textAnchor="end" className="fill-muted text-[12px]">
              {words}
            </text>
          </g>
        ))}
        {last > 0 && (
          <>
            <text x={LEFT} y={161} className="fill-muted text-[12px]">
              {start}
            </text>
            <text x={RIGHT} y={161} textAnchor="end" className="fill-muted text-[12px]">
              {end}
            </text>
          </>
        )}
        {touched !== null && (
          <line x1={x(shown)} x2={x(shown)} y1={TOP} y2={BOTTOM} className="stroke-muted" />
        )}
        <polyline
          points={points.map(({ height }, i) => `${x(i).toFixed(1)},${y(height)}`).join(" ")}
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
          className="fill-none stroke-accent"
        />
        {dots &&
          points.length <= MOST_DOTS &&
          points.map(({ height }, i) => (
            <circle key={i} cx={x(i)} cy={y(height)} r={3} className="fill-accent" />
          ))}
        <circle
          cx={x(shown)}
          cy={y(points[shown].height)}
          r={5}
          strokeWidth={2}
          className="fill-accent stroke-surface"
        />
      </svg>
      <p aria-live="polite" className="text-sm text-muted">
        {points[shown].caption}
      </p>
    </div>
  );
}
