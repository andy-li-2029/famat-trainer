"use client";

import { useState, type PointerEvent } from "react";
import { GRAPH_WINDOW, type GraphPoint } from "@/lib/topic-stats";

// The drawing's own units. The browser stretches it to fit the screen.
const WIDTH = 340;
const LEFT = 40;
const RIGHT = 328;
const TOP = 12;
const BOTTOM = 142;

const y = ({ right }: GraphPoint) => BOTTOM - (right / GRAPH_WINDOW) * (BOTTOM - TOP);

/** A line graph of how many of the last 10 questions were right. Drawn by hand as an SVG
 *  picture, which saves students' phones from downloading a chart library. */
export function TopicGraph({ name, points }: { name: string; points: GraphPoint[] }) {
  const [touched, setTouched] = useState<number | null>(null);
  const first = points[0];
  const last = points[points.length - 1];
  const shown = points[touched ?? points.length - 1];

  // With a single point there's no line yet, so it goes in the middle.
  const x = ({ upTo }: GraphPoint) =>
    points.length === 1
      ? (LEFT + RIGHT) / 2
      : LEFT + ((upTo - first.upTo) / (last.upTo - first.upTo)) * (RIGHT - LEFT);

  function touch(event: PointerEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const at = ((event.clientX - box.left) / box.width) * WIDTH;
    const step = Math.round(((at - LEFT) / (RIGHT - LEFT)) * (points.length - 1));
    setTouched(Math.min(points.length - 1, Math.max(0, step)));
  }

  return (
    <div className="flex flex-col gap-1">
      <svg
        viewBox={`0 0 ${WIDTH} 166`}
        role="img"
        aria-label={`${name}: ${first.right} of ${GRAPH_WINDOW} right after ${first.upTo} questions, ${last.right} of ${GRAPH_WINDOW} after ${last.upTo}.`}
        onPointerDown={touch}
        onPointerMove={touch}
        // Dragging sideways moves along the line, and up or down still scrolls the page.
        // The limit is for laptops: the words stretch along with the drawing.
        className="mx-auto w-full max-w-md touch-pan-y select-none"
      >
        {[0, 5, 10].map((right) => {
          const height = y({ upTo: 0, right });
          return (
            <g key={right}>
              <line x1={LEFT} x2={RIGHT} y1={height} y2={height} className="stroke-line" />
              <text x={LEFT - 6} y={height + 4} textAnchor="end" className="fill-muted text-[12px]">
                {right * 10}%
              </text>
            </g>
          );
        })}
        {points.length > 1 && (
          <>
            <text x={LEFT} y={161} className="fill-muted text-[12px]">
              {first.upTo} questions
            </text>
            <text x={RIGHT} y={161} textAnchor="end" className="fill-muted text-[12px]">
              {last.upTo}
            </text>
          </>
        )}
        {touched !== null && (
          <line x1={x(shown)} x2={x(shown)} y1={TOP} y2={BOTTOM} className="stroke-muted" />
        )}
        <polyline
          points={points.map((point) => `${x(point).toFixed(1)},${y(point)}`).join(" ")}
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
          className="fill-none stroke-accent"
        />
        <circle
          cx={x(shown)}
          cy={y(shown)}
          r={5}
          strokeWidth={2}
          className="fill-accent stroke-surface"
        />
      </svg>
      <p aria-live="polite" className="text-sm text-muted">
        Questions {shown.upTo - GRAPH_WINDOW + 1} to {shown.upTo}: {shown.right} of {GRAPH_WINDOW}{" "}
        right the first time
      </p>
    </div>
  );
}
