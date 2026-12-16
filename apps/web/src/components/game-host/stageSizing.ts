export interface StageSize {
  width: number;
  height: number;
}

/**
 * Computes the largest pixel-integer width and height matching `aspectRatio`
 * (WORLD_W / WORLD_H) that fits cleanly inside `(availW, availH)` with zero
 * overflow, zero pillarboxes, and 100% identical logical ratio across devices.
 */
export function computeFittedStageSize(
  availW: number,
  availH: number,
  aspectRatio: number
): StageSize {
  if (
    !Number.isFinite(availW) ||
    !Number.isFinite(availH) ||
    !Number.isFinite(aspectRatio) ||
    availW <= 0 ||
    availH <= 0 ||
    aspectRatio <= 0
  ) {
    return { width: 0, height: 0 };
  }

  const width = Math.floor(Math.min(availW, availH * aspectRatio));
  const height = Math.floor(width / aspectRatio);

  return {
    width: Math.max(0, Math.min(Math.floor(availW), width)),
    height: Math.max(0, Math.min(Math.floor(availH), height)),
  };
}
