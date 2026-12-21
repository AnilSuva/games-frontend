import {
  COURSES, drawRound, resolveCourse, TOTAL_HOLES, BALL_RADIUS, MAX_STROKES_PER_HOLE, type CoursePick,
} from "../../../../../../server/src/games/mini-golf-duel/courses";

export { COURSES, drawRound, resolveCourse, BALL_RADIUS, MAX_STROKES_PER_HOLE, type CoursePick };

const storageKey = "omniPlay:mini-golf:last-round";
let lastIds: string[] = [];

export function drawLocalRound(): CoursePick[] {
  try {
    const saved = sessionStorage.getItem(storageKey);
    if (saved && !lastIds.length) lastIds = saved.split(",").slice(0, TOTAL_HOLES);
  } catch {
    // Keep the last draw in memory when storage is disabled.
  }

  const picks = drawRound(lastIds);
  lastIds = picks.map(pick => pick.id);
  try {
    sessionStorage.setItem(storageKey, lastIds.join(","));
  } catch {
    // The in-memory draw still prevents repeats on rematch.
  }
  return picks;
}

// Existing servers without a course order always play the original three.
export const legacyRound = COURSES.slice(0, 3).map(({ id }) => ({
  id, mirror: false, teeOffset: 0, cupOffset: 0,
}));
