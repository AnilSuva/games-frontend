import type { PlatformPlayer } from "@/games/common/startingPlayer";
import { BOTTOM_PADDLE_Y, GAME_WIDTH, PADDLE_HEIGHT, TOP_PADDLE_Y } from "../config/balance";
import { getLevelBaseSpeed } from "../levels/generator";
import type { Ball, BrickBlastWinner } from "./types";

export function createOpeningPair(level: number, servingRight: PlatformPlayer) {
  const speed = getLevelBaseSpeed(level);
  // Aim off center so both players have to move for the first return.
  const angle = ((11 + Math.random() * 6) * Math.PI) / 180;
  const vx = (servingRight === "orange" ? 1 : -1) * speed * Math.sin(angle);
  const vy = speed * Math.cos(angle);
  const x = GAME_WIDTH / 2;
  return [
    { x, y: BOTTOM_PADDLE_Y - 18, vx, vy: -vy },
    { x, y: TOP_PADDLE_Y + 18, vx: -vx, vy },
  ];
}

/** Called after paddle deflections, once a ball can no longer be returned. */
export function getRallyOutcome(
  balls: readonly Pick<Ball, "active" | "y" | "vy" | "radius">[]
): BrickBlastWinner | null {
  let winner: BrickBlastWinner | null = null;
  let firstMissAge = -Infinity;
  for (const ball of balls) {
    if (!ball.active || ball.vy === 0) continue;
    const missedBottom = ball.vy > 0;
    const distance = missedBottom ? ball.y - BOTTOM_PADDLE_Y : TOP_PADDLE_Y - ball.y;
    const overshoot = distance - PADDLE_HEIGHT / 2 - ball.radius;
    if (overshoot <= 0) continue;

    // The earlier miss has traveled longer past the paddle, regardless of array order.
    const age = overshoot / Math.abs(ball.vy);
    const opponent = missedBottom ? "blue" : "orange";
    if (Math.abs(age - firstMissAge) < 1e-7 && winner !== opponent) {
      return "draw";
    }
    if (age > firstMissAge) {
      firstMissAge = age;
      winner = opponent;
    }
  }
  return winner;
}
