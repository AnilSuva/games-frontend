import type { IAudioService } from "@/platform/audio/types";
import type { IStorageService } from "@/platform/storage/types";

export type GameMode = "local-2p" | "pvp-bot" | "online-2p";

export interface GameResult {
  winner?: string | "draw" | null;
  score?: number;
  details?: Record<string, unknown>;
}

export interface IGameController {
  pause?: () => void;
  resume?: () => void;
  restart: () => void;
  returnToModes?: () => void;
  destroy?: () => void;
}

export type GameLifecycle = "pre-game" | "configuration" | "playing" | "finished";

/**
 * Player/accent turn tokens supported by the shared ambient turn-glow engine.
 * Preserves legacy `"X" | "O"` values while allowing multi-color games (e.g. UNO).
 */
export type TurnAccent = "X" | "O" | "red" | "blue" | "green" | "yellow";

export type TurnAuraTheme = "orange" | "blue" | "green" | "yellow";

export interface GameHostProps {
  mode: GameMode;
  audio?: IAudioService;
  storage?: IStorageService;
  onGameOver: (result: GameResult) => void;
  onScoreUpdate?: (score: number) => void;
  onReady: (controller: IGameController) => void;
  onLifecycleChange?: (state: GameLifecycle) => void;
  onTurnChange?: (player: TurnAccent | null) => void;
}

