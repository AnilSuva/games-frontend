"use client";

import type { CSSProperties } from "react";
import Link from "next/link";
import { soundManager } from "@/platform/audio";
import { haptics } from "@/platform/haptics/haptics";
import { TactileSurface, TapRippleLayer } from "./tactile/TactileSurface";
import { useTapRipple } from "./tactile/useTapRipple";
import { useSessionScore } from "@/platform/multiplayer/sessionStore";
import type { SessionScore } from "@/platform/multiplayer/types";

interface GameResultPopupProps {
  /** Result label (e.g. "Orange won", "Blue won", "Draw") */
  resultText: string;
  /** Accent color hex for the result indicator dot (null for draws) */
  accentColor?: string | null;
  /** Called when user wants to play again */
  onPlayAgain: () => void;
  /** Called when user dismisses the popup to inspect the board */
  onClose: () => void;
  /** Home route (defaults to "/") */
  homeHref?: string;
  /** Optional custom label for the Play Again button */
  playAgainText?: string;
  /** Optional callback invoked when the user clicks Home before navigation */
  onHome?: () => void;
  /** Optional session score (wins/draws/matchesPlayed keyed by playerId) */
  sessionScore?: SessionScore;
  /** PlayerIds currently ready for rematch */
  rematchReadyPlayerIds?: string[];
  /** The current player's id (for "You" label in scoreboard) */
  myPlayerId?: string;
  /** The opponent player's id (for "Opponent" label in scoreboard) */
  opponentPlayerId?: string;
  /** Optional compact custom summary content shown above the action buttons */
  summary?: React.ReactNode;
}

const CONFETTI_PARTICLES = [
  { tx: "-68px", ty: "-58px", rot: "-140deg", color: "#e0530a", delay: "20ms" },
  { tx: "-44px", ty: "-72px", rot: "-95deg", color: "#2563eb", delay: "50ms" },
  { tx: "-18px", ty: "-78px", rot: "85deg", color: "#f59e0b", delay: "10ms" },
  { tx: "16px", ty: "-76px", rot: "-115deg", color: "#16a34a", delay: "40ms" },
  { tx: "46px", ty: "-68px", rot: "130deg", color: "#2563eb", delay: "25ms" },
  { tx: "70px", ty: "-52px", rot: "170deg", color: "#e0530a", delay: "60ms" },
  { tx: "-58px", ty: "-28px", rot: "-75deg", color: "#f59e0b", delay: "75ms" },
  { tx: "60px", ty: "-26px", rot: "90deg", color: "#16a34a", delay: "65ms" },
] as const;

/**
 * Compact floating result card shown after a game ends.
 * Reusable across any game that needs a win/draw/loss popup.
 */
export function GameResultPopup({
  resultText,
  accentColor,
  onPlayAgain,
  onClose,
  homeHref = "/",
  playAgainText = "Play Again",
  onHome,
  sessionScore: propsSessionScore,
  rematchReadyPlayerIds: propsRematchReady,
  myPlayerId: propsMyPlayerId,
  opponentPlayerId: propsOpponentPlayerId,
  summary,
}: GameResultPopupProps) {
  const homeRipple = useTapRipple();
  const isVictoryCelebration =
    Boolean(accentColor) &&
    !/(defeat|lose|lost|bot won|opponent won|forfeit)/i.test(resultText);

  // Read session score from external store (fallback to props if provided).
  const session = useSessionScore();
  const score = propsSessionScore ?? session.sessionScore;
  const rematchReady =
    propsRematchReady ?? session.rematchReadyPlayerIds;
  const myId = propsMyPlayerId ?? session.myPlayerId;
  const opponentId = propsOpponentPlayerId;

  const myWins = myId ? score.wins[myId] ?? 0 : 0;
  const opponentWins = opponentId ? score.wins[opponentId] ?? 0 : 0;
  const draws = score.draws;
  const isRematchRequested = rematchReady.includes(myId ?? "");
  const opponentRematchRequested = rematchReady.includes(opponentId ?? "");

  const handlePlayAgain = () => {
    soundManager.play("buttonClick");
    onPlayAgain();
  };

  const handleClose = () => {
    soundManager.play("buttonClick");
    onClose();
  };

  const handleHomeClick = () => {
    haptics.tap();
    soundManager.play("buttonClick");
    onHome?.();
  };

  const isOpponentWaiting = opponentRematchRequested && !isRematchRequested;

  return (
    <div
      role="dialog"
      aria-label="Game Result"
      className="absolute z-50 top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[88%] max-w-[272px]"
    >
      {/* Lightweight pure-CSS victory confetti burst behind card */}
      {isVictoryCelebration && (
        <div
          className="pointer-events-none absolute top-4 left-1/2 -translate-x-1/2 z-0"
          aria-hidden="true"
        >
          {CONFETTI_PARTICLES.map((particle, idx) => (
            <span
              key={idx}
              className="confetti-burst-piece absolute block h-2 w-2 rounded-xs"
              style={
                {
                  backgroundColor: particle.color,
                  animationDelay: particle.delay,
                  "--confetti-tx": particle.tx,
                  "--confetti-ty": particle.ty,
                  "--confetti-rot": particle.rot,
                } as CSSProperties
              }
            />
          ))}
        </div>
      )}

      <div className="result-popup-card relative z-10 w-full p-4 bg-white/92 backdrop-blur-md rounded-2xl border border-[#e6e3dc] shadow-xl flex flex-col gap-3 overflow-hidden">
        {/* Top shimmer halo for victories or muted wash for draw/loss */}
        <div
          className={`pointer-events-none absolute inset-x-0 top-0 h-16 ${
            isVictoryCelebration ? "opacity-90" : "opacity-45 animate-pulse"
          }`}
          style={{
            background: accentColor
              ? `radial-gradient(ellipse at top, ${accentColor}24 0%, transparent 72%)`
              : "radial-gradient(ellipse at top, rgba(107, 102, 95, 0.14) 0%, transparent 72%)",
          }}
          aria-hidden="true"
        />

        {/* Top Header Row */}
        <div className="relative z-10 flex items-center justify-between">
          <div className="flex items-center gap-2">
            {accentColor ? (
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: accentColor }}
                aria-hidden="true"
              />
            ) : (
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0 bg-[#9c978e]"
                aria-hidden="true"
              />
            )}
            <span className="text-sm font-semibold text-[#1c1917] tracking-tight">
              {resultText}
            </span>
          </div>

          <TactileSurface
            as="button"
            type="button"
            onClick={handleClose}
            className="w-8 h-8 -mr-1.5 -mt-1.5 flex items-center justify-center rounded-lg text-[#6b665f] sm:hover:text-[#1c1917] sm:hover:bg-[#f0eee9] active:bg-[#e7e4dc] transition-colors cursor-pointer"
            aria-label="Close result"
          >
            <svg
              className="w-4 h-4 relative z-10"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </TactileSurface>
        </div>

        {/* Session Scoreboard (shown only when a session score exists) */}
        {score.matchesPlayed > 0 && (
          <div className="relative z-10 flex items-center justify-between px-1 py-1.5 bg-[#faf9f6] border border-[#e6e3dc] rounded-lg">
            <span className="text-xs font-medium text-[#6b665f]">
              {myId ? "You" : "Player 1"}
            </span>
            <span className="text-xs font-mono font-bold text-[#1c1917]">
              {myWins} – {opponentWins}
            </span>
            <span className="text-xs font-medium text-[#6b665f]">
              {opponentId ? "Opponent" : "Player 2"}
            </span>
            {draws > 0 && (
              <span className="text-xs text-[#9c978e]">
                {draws} D
              </span>
            )}
          </div>
        )}

        {/* Optional Game-Specific Summary */}
        {summary && <div className="relative z-10">{summary}</div>}

        {/* Action Buttons */}
        <div className="relative z-10 flex flex-col gap-2 pt-0.5">
          <TactileSurface
            as="button"
            type="button"
            onClick={handlePlayAgain}
            disabled={isRematchRequested}
            rippleColor="rgba(255, 255, 255, 0.25)"
            className={`tactile-btn w-full py-2.5 px-4 rounded-xl text-xs font-semibold text-white bg-[#1c1917] sm:hover:bg-[#322f2c] active:bg-black cursor-pointer flex items-center justify-center transition-colors ${
              isRematchRequested ? "opacity-50 pointer-events-none" : ""
            }`}
          >
            <span className="relative z-10">
              {isRematchRequested
                ? "Waiting for opponent…"
                : isOpponentWaiting
                ? "Accept Rematch"
                : playAgainText}
            </span>
          </TactileSurface>

          <Link
            href={homeHref}
            onPointerDown={homeRipple.spawnRipple}
            onClick={handleHomeClick}
            className="tactile-btn relative overflow-hidden w-full py-2 px-4 rounded-xl text-xs font-medium text-[#6b665f] sm:hover:text-[#1c1917] bg-white/80 sm:hover:bg-[#f0eee9] active:bg-[#e7e4dc] border border-[#e6e3dc] text-center block"
          >
            <TapRippleLayer
              ripples={homeRipple.ripples}
              onRemove={homeRipple.removeRipple}
            />
            <span className="relative z-10">Home</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
