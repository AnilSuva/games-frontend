export type TypingBotDifficulty = "easy" | "medium" | "hard";

export interface TypingMetrics {
  wpm: number;
  accuracy: number;
}

export const TYPING_BOT_TARGET_WPM: Readonly<Record<TypingBotDifficulty, number>> = {
  easy: 32,
  medium: 56,
  hard: 84,
};

export interface TypingPassage {
  id: string;
  title: string;
  text: string;
  wordCount: number;
}

export const CLIENT_TYPING_PASSAGES: readonly TypingPassage[] = [
  {
    id: "grand-prix-dawn",
    title: "Grand Prix Dawn",
    text: "The morning sun broke across the curved raceway as twin turbocharged beasts idled on the grid. Crisp air carried the sharp scent of burnt rubber. When the signal turned green, four hundred horsepower surged through the rear axles, sending both machines screaming down the straightaway.",
    wordCount: 45,
  },
  {
    id: "cosmic-odyssey",
    title: "Cosmic Odyssey",
    text: "Deep within the outer asteroid belt, a lonely scout vessel surveyed ancient planetary rings glistening beneath distant starlight. Navigational thrusters fired brief bursts of argon plasma, correcting trajectory. Ahead lay an uncharted gravitational anomaly pulsing with radiant energy, inviting the daring pilot into the cosmic deep.",
    wordCount: 45,
  },
  {
    id: "neon-cyberpunk",
    title: "Neon Cyberpunk",
    text: "Rain fell in steady sheets across the towering glass spires of Neo Tokyo, reflecting vibrant holographic advertisements into dark street puddles below. Inside a quiet workshop, an engineer calibrated a customized racing skimmer. Every circuit glowed with electric cyan luminescence as the power core reached maximum equilibrium.",
    wordCount: 45,
  },
  {
    id: "mountain-switchbacks",
    title: "Mountain Switchbacks",
    text: "High alpine passes carved perilous switchbacks through jagged granite peaks shrouded in dense morning mist. Two lightweight sports coupes drifted through tight hairpin turns, tires squealing at the limits of adhesion. Downshifting with rapid heel-toe precision, the lead driver balanced throttle along the sheer cliff edge.",
    wordCount: 45,
  },
  {
    id: "desert-dunes",
    title: "Desert Dunes",
    text: "Endless rolling dunes stretched toward the shimmering horizon beneath the blistering desert heat. Specially modified rally trucks launched across razor crests, leaving massive rooster tails of golden sand suspended in dry air. High-travel suspension absorbed relentless impacts from rocky outcrops toward the distant checkered flag.",
    wordCount: 45,
  },
  {
    id: "deep-ocean-explorer",
    title: "Deep Ocean Explorer",
    text: "Submerged three miles beneath the Atlantic, a titanium bathysphere navigated towering hydrothermal vents spewing superheated mineral plumes into the freezing abyss. Powerful halogen floodlights cut through eternal gloom, revealing extraordinary translucent jellyfish. Sonar pings resonated against canyons as researchers documented secrets hidden from human civilization.",
    wordCount: 45,
  },
  {
    id: "ancient-forest-sprint",
    title: "Ancient Forest Sprint",
    text: "Sunlight filtered through ancient redwood canopies as sleek electric racers glided silently along winding coastal asphalt. Towering trunks stood like cathedral pillars beside the twisting roadway, moss damp with ocean fog. Instant battery torque propelled the vehicles out of sweeping bends with breathtaking, whisper-quiet acceleration.",
    wordCount: 45,
  },
  {
    id: "velocity-mirage",
    title: "Velocity Mirage",
    text: "The straightaway seemed to ripple under the shimmering mirage of midday heat. Aerodynamic wings pressed the chassis firmly against smooth racing tarmac as speedometers climbed past two hundred miles per hour. Wind buffeted the carbon cockpit, testing driver nerve as both competitors pushed toward victory.",
    wordCount: 45,
  },
];

/**
 * Selects a passage for local Ghost-Bot sprints, avoiding immediate repeats.
 */
export function selectTypingPassage(excludeId?: string): TypingPassage {
  const available = excludeId
    ? CLIENT_TYPING_PASSAGES.filter((p) => p.id !== excludeId)
    : CLIENT_TYPING_PASSAGES;
  const pool = available.length > 0 ? available : CLIENT_TYPING_PASSAGES;
  const idx = Math.floor(Math.random() * pool.length);
  return pool[idx]!;
}

/**
 * Computes strictly monotonic normalized bot progress [0, 1] at `elapsedMs`.
 *
 * Uses a subtle sinusoidal cadence whose derivative is strictly positive:
 *   f(t) = baseRate * t + (A / omega) * (1 - cos(omega * t))
 * Because f'(t) = baseRate + A * sin(omega * t) >= baseRate * 0.88 > 0,
 * progress is strictly non-decreasing (bot never moves backward) while
 * feeling organic rather than robotic-linear.
 */
export function computeBotProgressRatio(
  elapsedMs: number,
  targetWpm: number,
  passageCharLength: number
): number {
  if (
    !Number.isFinite(elapsedMs) ||
    elapsedMs <= 0 ||
    !Number.isFinite(targetWpm) ||
    targetWpm <= 0 ||
    !Number.isFinite(passageCharLength) ||
    passageCharLength <= 0
  ) {
    return 0;
  }

  const charsPerMs = (targetWpm * 5) / 60_000;
  const baseRate = charsPerMs / passageCharLength; // progress per ms
  const omega = (2 * Math.PI) / 1400; // ~1.4s word-cluster cadence
  const amplitude = baseRate * 0.12;

  const modulatedProgress =
    baseRate * elapsedMs + (amplitude / omega) * (1 - Math.cos(omega * elapsedMs));

  return Math.max(0, Math.min(1, modulatedProgress));
}

/**
 * Computes matching prefix length up to the first uncorrected typo.
 */
export function getMatchingPrefixLength(typed: string, passage: string): number {
  let correctChars = 0;
  const maxLen = Math.min(typed.length, passage.length);
  for (let i = 0; i < maxLen; i++) {
    if (typed[i] === passage[i]) {
      correctChars += 1;
    } else {
      break;
    }
  }
  return correctChars;
}

/**
 * Standard WPM ((correctChars / 5) / minutes) and keystroke accuracy.
 */
export function calculateTypingMetrics(
  correctChars: number,
  totalTypedChars: number,
  elapsedMs: number
): TypingMetrics {
  const safeCorrect = Math.max(0, correctChars);
  const wpm =
    elapsedMs > 0 && Number.isFinite(elapsedMs)
      ? Math.round(safeCorrect / 5 / (elapsedMs / 60_000))
      : 0;

  const accuracy =
    totalTypedChars > 0
      ? Math.min(100, Math.round((safeCorrect / totalTypedChars) * 100))
      : 100;

  return { wpm, accuracy };
}
