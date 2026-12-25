import { LineGraph } from "@/components/LineGraph";
import { GRAPH_WINDOW, type GraphPoint } from "@/lib/topic-stats";

/** How many of the last 10 questions in a topic were right, after each question. */
export function TopicGraph({ name, points }: { name: string; points: GraphPoint[] }) {
  const first = points[0];
  const last = points[points.length - 1];
  return (
    <LineGraph
      label={`${name}: ${first.right} of ${GRAPH_WINDOW} right after ${first.upTo} questions, ${last.right} of ${GRAPH_WINDOW} after ${last.upTo}.`}
      points={points.map(({ upTo, right }) => ({
        height: right / GRAPH_WINDOW,
        caption: `Questions ${upTo - GRAPH_WINDOW + 1} to ${upTo}: ${right} of ${GRAPH_WINDOW} right the first time`,
      }))}
      scale={["0%", "50%", "100%"]}
      start={`${first.upTo} questions`}
      end={String(last.upTo)}
    />
  );
}
