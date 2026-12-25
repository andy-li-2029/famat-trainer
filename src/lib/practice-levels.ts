// How hard a practice question is, going by its number on the original test. It's only a rough
// guide, used until questions have real ratings (docs/DATA_MODEL.md).

export const LEVELS = [
  { id: "any", name: "Any level", lowest: null, highest: null },
  { id: "easier", name: "Easier", lowest: 1, highest: 10 },
  { id: "middle", name: "Middle", lowest: 11, highest: 20 },
  { id: "harder", name: "Harder", lowest: 21, highest: 30 },
] as const;
