/** Piece stages and the records a new piece starts with. */

export const STAGE_ORDER = ["greenware", "bisqueware", "fired"];

export function isPieceStage(value) {
  return STAGE_ORDER.includes(value);
}

/**
 * A piece logged at a later stage (already bisqued or fired) marks the earlier
 * stages done without a date, since nobody recorded when they happened, and
 * dates the chosen stage today. Greenware starts with no records, as before.
 */
export function initialStageRecords(stage, now = new Date().toISOString()) {
  const index = STAGE_ORDER.indexOf(stage);
  if (index <= 0) return [];
  return STAGE_ORDER.slice(0, index + 1).map((name, i) => ({
    stage: name,
    date: i === index ? now : null,
    photos: [],
    notes: null,
  }));
}
