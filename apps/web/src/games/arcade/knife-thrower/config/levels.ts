import { KNIFE_CLASH_ANGLE_THRESHOLD } from "../config/constants";
import { findTrunkGaps, type RotationProfileId } from "../game/rotationProfiles";

export type KnifeLevelTier = "easy" | "medium" | "hard";

export interface KnifeLevelConfig {
  id: number;
  name: string;
  obstacleAnglesDeg: readonly number[];
  playerKnives: number;
  rotationProfile: RotationProfileId;
  tier: KnifeLevelTier;
}

/**
 * Expanded 18-level catalog for Knife Thrower across Easy, Medium, and Hard tiers.
 * Obstacle angles are defined in degrees for geometric variety beyond 45-degree presets.
 */
export const KNIFE_THROWER_LEVELS: readonly KnifeLevelConfig[] = [
  // Easy Tier (6 levels)
  {
    id: 1,
    name: "Clean Timber",
    obstacleAnglesDeg: [],
    playerKnives: 7,
    rotationProfile: "easy",
    tier: "easy",
  },
  {
    id: 2,
    name: "Horizon Guard",
    obstacleAnglesDeg: [0, 180],
    playerKnives: 6,
    rotationProfile: "steadySlow",
    tier: "easy",
  },
  {
    id: 3,
    name: "Pillar Lock",
    obstacleAnglesDeg: [90, 270],
    playerKnives: 6,
    rotationProfile: "pendulum",
    tier: "easy",
  },
  {
    id: 4,
    name: "Tri-Point",
    obstacleAnglesDeg: [0, 120, 240],
    playerKnives: 6,
    rotationProfile: "easy",
    tier: "easy",
  },
  {
    id: 5,
    name: "Diagonal Split",
    obstacleAnglesDeg: [45, 225],
    playerKnives: 6,
    rotationProfile: "pendulum",
    tier: "easy",
  },
  {
    id: 6,
    name: "Lone Sentinel",
    obstacleAnglesDeg: [60],
    playerKnives: 7,
    rotationProfile: "pulse",
    tier: "easy",
  },

  // Medium Tier (6 levels)
  {
    id: 7,
    name: "Crossroads",
    obstacleAnglesDeg: [0, 90, 180, 270],
    playerKnives: 5,
    rotationProfile: "medium",
    tier: "medium",
  },
  {
    id: 8,
    name: "X-Sector",
    obstacleAnglesDeg: [45, 135, 225, 315],
    playerKnives: 5,
    rotationProfile: "pulse",
    tier: "medium",
  },
  {
    id: 9,
    name: "Twin Fang",
    obstacleAnglesDeg: [0, 30, 180, 210],
    playerKnives: 5,
    rotationProfile: "stutter",
    tier: "medium",
  },
  {
    id: 10,
    name: "Crescent Arc",
    obstacleAnglesDeg: [25, 70, 115],
    playerKnives: 6,
    rotationProfile: "medium",
    tier: "medium",
  },
  {
    id: 11,
    name: "Pentastar",
    obstacleAnglesDeg: [0, 72, 144, 216, 288],
    playerKnives: 5,
    rotationProfile: "accelerate",
    tier: "medium",
  },
  {
    id: 12,
    name: "Odd Trident",
    obstacleAnglesDeg: [15, 145, 260],
    playerKnives: 6,
    rotationProfile: "pulse",
    tier: "medium",
  },

  // Hard Tier (6 levels)
  {
    id: 13,
    name: "Hex Wheel",
    obstacleAnglesDeg: [0, 60, 120, 180, 240, 300],
    playerKnives: 4,
    rotationProfile: "whiplash",
    tier: "hard",
  },
  {
    id: 14,
    name: "Narrow Gate",
    obstacleAnglesDeg: [20, 160, 200, 340],
    playerKnives: 5,
    rotationProfile: "hard",
    tier: "hard",
  },
  {
    id: 15,
    name: "Double Triad",
    obstacleAnglesDeg: [0, 32, 64, 180, 212, 244],
    playerKnives: 4,
    rotationProfile: "stutter",
    tier: "hard",
  },
  {
    id: 16,
    name: "Clockwork Seven",
    obstacleAnglesDeg: [0, 51, 103, 154, 206, 257, 309],
    playerKnives: 4,
    rotationProfile: "mirage",
    tier: "hard",
  },
  {
    id: 17,
    name: "Spiral Drift",
    obstacleAnglesDeg: [0, 36, 96, 168, 252],
    playerKnives: 5,
    rotationProfile: "turbulent",
    tier: "hard",
  },
  {
    id: 18,
    name: "Overdrive Core",
    obstacleAnglesDeg: [18, 90, 162, 234, 306],
    playerKnives: 5,
    rotationProfile: "sprint",
    tier: "hard",
  },
];

const EASY_BOT_LEVEL_IDS = new Set([1, 2, 3, 4, 5, 6, 7, 8, 10, 12]);
const MEDIUM_BOT_LEVEL_IDS = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]);

/**
 * Returns the eligible level pool for the given mode and bot difficulty.
 */
export function getLevelPoolForMode(
  mode: "1v1" | "bot",
  difficulty: "easy" | "medium" | "hard"
): readonly KnifeLevelConfig[] {
  if (mode === "1v1" || difficulty === "hard") {
    return KNIFE_THROWER_LEVELS;
  }
  if (difficulty === "medium") {
    return KNIFE_THROWER_LEVELS.filter((lvl) => MEDIUM_BOT_LEVEL_IDS.has(lvl.id));
  }
  return KNIFE_THROWER_LEVELS.filter((lvl) => EASY_BOT_LEVEL_IDS.has(lvl.id));
}

/**
 * Builds a Fisher-Yates shuffled level deck so every match starts on a random level
 * and avoids immediately repeating `avoidFirstLevelId` when starting or reshuffling.
 */
export function createShuffledLevelDeck(
  mode: "1v1" | "bot",
  difficulty: "easy" | "medium" | "hard",
  rng: () => number = Math.random,
  avoidFirstLevelId?: number
): KnifeLevelConfig[] {
  const deck = getLevelPoolForMode(mode, difficulty).slice();
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const temp = deck[i];
    deck[i] = deck[j];
    deck[j] = temp;
  }

  if (
    avoidFirstLevelId !== undefined &&
    deck.length > 1 &&
    deck[0].id === avoidFirstLevelId
  ) {
    const swapIdx = 1 + Math.floor(rng() * (deck.length - 1));
    const first = deck[0];
    deck[0] = deck[swapIdx];
    deck[swapIdx] = first;
  }

  return deck;
}

/**
 * Calculates how many player knives can physically fit around the trunk
 * given obstacle positions and the clash threshold.
 */
export function getLevelCapacity(
  obstacleAnglesDeg: readonly number[],
  clashThresholdRad: number = KNIFE_CLASH_ANGLE_THRESHOLD
): number {
  if (obstacleAnglesDeg.length === 0) {
    return Math.floor((Math.PI * 2) / clashThresholdRad);
  }
  const rads = obstacleAnglesDeg.map((deg) => (deg * Math.PI) / 180);
  const gaps = findTrunkGaps(rads);
  let total = 0;
  for (const gap of gaps) {
    total += Math.max(0, Math.floor(gap.size / clashThresholdRad) - 1);
  }
  return total;
}
