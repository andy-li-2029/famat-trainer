// The math behind "Your topics". No database here, so the graph can use it in the browser.

export type TopicProgress = {
  id: string;
  name: string;
  /** Questions answered. Each one counts once, by the latest answer. */
  answered: number;
  correct: number;
  /** The same two numbers, but only for the last 20 questions. */
  recentAnswered: number;
  recentCorrect: number;
  /** The average of all time and the last 20. Null if they haven't answered any. */
  percent: number | null;
  /** 1 for the weakest topic, up to 3. Null if it doesn't count as weak. */
  weakRank: number | null;
  /** Right or wrong the first time they had each question, oldest first. */
  firstTries: boolean[];
};

/** With fewer answers than this, one unlucky miss could make a topic look weak. The database uses
 *  the same number to decide what's weak (see my_topic_progress). */
export const ENOUGH_ANSWERS = 5;

/** Each point on the graph covers this many questions. */
export const GRAPH_WINDOW = 10;

/** The weak ones, weakest first. */
export const weakTopics = (topics: TopicProgress[]) =>
  topics
    .filter(({ weakRank }) => weakRank !== null)
    .sort((a, b) => (a.weakRank ?? 0) - (b.weakRank ?? 0));

/** Topics with enough answers, weakest first, then the rest, closest to enough first. */
export function sortTopics(topics: TopicProgress[]) {
  const enough = topics.filter(({ answered }) => answered >= ENOUGH_ANSWERS);
  const rest = topics.filter(({ answered }) => answered < ENOUGH_ANSWERS);
  const byName = (a: TopicProgress, b: TopicProgress) => a.name.localeCompare(b.name, "en");
  return {
    ranked: enough.sort(
      // In a tie, more answers means we're surer about it.
      (a, b) => (a.percent ?? 0) - (b.percent ?? 0) || b.answered - a.answered || byName(a, b),
    ),
    rest: rest.sort((a, b) => b.answered - a.answered || byName(a, b)),
  };
}

/** `right` out of the 10 questions ending with number `upTo`. */
export type GraphPoint = { upTo: number; right: number };

/** One point for each question from the 10th on: how many of the last 10 were right. */
export function graphPoints(firstTries: boolean[]): GraphPoint[] {
  const points: GraphPoint[] = [];
  for (let upTo = GRAPH_WINDOW; upTo <= firstTries.length; upTo++) {
    const right = firstTries.slice(upTo - GRAPH_WINDOW, upTo).filter(Boolean).length;
    points.push({ upTo, right });
  }
  return points;
}
