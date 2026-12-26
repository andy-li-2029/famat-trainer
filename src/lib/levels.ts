// Levels (task 2.5): ten ways to do math, from fingers up to a human calculator. Your level comes
// from every point you've ever earned, so it never goes down and never starts over. To change a
// cutoff, change `from` here. Raising one could drop someone a level, so it's best done early on.

export type Level = {
  name: string;
  /** The points it takes to reach this level. */
  from: number;
  /** A line drawing on a 24 by 24 grid, like the ones in NavIcon. */
  icon: string;
};

export const LEVELS: Level[] = [
  {
    name: "Fingers",
    from: 0,
    icon: "M8 14V6a1.5 1.5 0 0 1 3 0v5V4a1.5 1.5 0 0 1 3 0v7V5.5a1.5 1.5 0 0 1 3 0V12V8.5a1.5 1.5 0 0 1 3 0V15a6.5 6.5 0 0 1-6.5 6.5C9.5 21.5 8 20 6.5 17.5L4 13.5a1.5 1.5 0 0 1 2.5-1.5z",
  },
  { name: "Tally Marks", from: 50, icon: "M5 5v14M9.5 5v14M14 5v14M18.5 5v14M2 17 22 7" },
  {
    name: "Abacus",
    from: 150,
    icon: "M4 3v18M20 3v18M4 7h16M4 12h16M4 17h16M8 5.5v3M11 5.5v3M13 10.5v3M16 10.5v3M8 15.5v3M16 15.5v3",
  },
  { name: "Slide Rule", from: 400, icon: "M2 7h20v10H2zM5 7v3M8 7v4M19 7v3M5 17v-3M8 17v-4M19 17v-3M11 4h5v16h-5zM13.5 4v16" },
  {
    name: "Calculator",
    from: 800,
    icon: "M6 2.5h12a1 1 0 0 1 1 1v17a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-17a1 1 0 0 1 1-1zM8.5 6h7v3h-7zM9 13v.01M12 13v.01M15 13v.01M9 17v.01M12 17v.01M15 17v.01",
  },
  {
    name: "Graphing Calculator",
    from: 1500,
    icon: "M5 2h14a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1zM4 14h16M7 11c2.5 0 2.5-6 5-6s2.5 6 5 6M8 18v.01M12 18v.01M16 18v.01",
  },
  { name: "Laptop", from: 2500, icon: "M5 5h14a1 1 0 0 1 1 1v10H4V6a1 1 0 0 1 1-1zM2 19.5h20" },
  {
    name: "Supercomputer",
    from: 4000,
    icon: "M4 3h16v6H4zM4 9h16v6H4zM4 15h16v6H4zM7.5 6v.01M7.5 12v.01M7.5 18v.01M12 6h4.5M12 12h4.5M12 18h4.5",
  },
  {
    name: "Quantum Computer",
    from: 7000,
    icon: "M2 12a10 4 0 1 0 20 0a10 4 0 1 0-20 0M7 3.34A10 4 60 1 0 17 20.66A10 4 60 1 0 7 3.34M17 3.34A10 4 120 1 0 7 20.66A10 4 120 1 0 17 3.34M12 12v.01",
  },
  {
    name: "Human Calculator",
    from: 12000,
    icon: "M12 8a3 3 0 1 0 0-6a3 3 0 0 0 0 6zM8 11h8a2 2 0 0 1 2 2v9H6v-9a2 2 0 0 1 2-2zM10 15v.01M14 15v.01M10 18.5v.01M14 18.5v.01",
  },
];

/** Someone's level, the one after it, and how many points away that is. */
export function levelFor(pointsEver: number) {
  // How many levels they've reached. Everyone has at least the first one.
  const reached = Math.max(LEVELS.filter(({ from }) => pointsEver >= from).length, 1);
  const level = LEVELS[reached - 1];
  const next = LEVELS[reached] ?? null;
  return { level, next, toGo: next ? next.from - pointsEver : 0 };
}
