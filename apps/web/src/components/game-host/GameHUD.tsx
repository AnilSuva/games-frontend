"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { GameLifecycle, TurnAuraTheme } from "@/games/common/types";
import { soundManager } from "@/platform/audio";
import { exitFullscreen } from "@/platform/fullscreen/fullscreenManager";
import { useFullscreen } from "@/platform/fullscreen/useFullscreen";
import { haptics } from "@/platform/haptics/haptics";
import { TactileSurface, TapRippleLayer } from "@/components/game-ui/tactile/TactileSurface";
import { useTapRipple } from "@/components/game-ui/tactile/useTapRipple";
import { QuickReactionTrigger } from "@/components/game-ui/QuickReactions";
import { HowToPlayModal } from "@/components/game-ui/HowToPlayModal";
import { getGameHowToPlayGuide } from "@/platform/registry/howToPlayData";

interface GameHUDProps {
  gameId?: string;
  lifecycle?: GameLifecycle;
  onPause?: () => void;
  onRestart?: () => void;
  showReset?: boolean;
  showPause?: boolean;
  turnTheme?: TurnAuraTheme | null;
}

const RIBBON_THEMES: readonly { id: TurnAuraTheme; gradient: string }[] = [
  { id: "orange", gradient: "linear-gradient(90deg, #f97316 0%, #e0530a 50%, #fb923c 100%)" },
  { id: "blue", gradient: "linear-gradient(90deg, #38bdf8 0%, #2563eb 50%, #60a5fa 100%)" },
  { id: "green", gradient: "linear-gradient(90deg, #4ade80 0%, #16a34a 50%, #22c55e 100%)" },
  { id: "yellow", gradient: "linear-gradient(90deg, #fde047 0%, #eab308 50%, #facc15 100%)" },
] as const;

function getBorderTint(turnTheme: TurnAuraTheme | null | undefined): string {
  switch (turnTheme) {
    case "orange":
      return "rgba(224, 83, 10, 0.28)";
    case "blue":
      return "rgba(37, 99, 235, 0.28)";
    case "green":
      return "rgba(22, 163, 74, 0.28)";
    case "yellow":
      return "rgba(234, 179, 8, 0.34)";
    default:
      return "#e6e3dc";
  }
}

export function GameHUD({
  gameId: propsGameId,
  lifecycle = "pre-game",
  onPause,
  onRestart,
  showReset,
  showPause,
  turnTheme = null,
}: GameHUDProps) {
  const pathname = usePathname();
  const resolvedGameId =
    propsGameId ?? (pathname.split("/").filter(Boolean)[1] ?? "");
  const hasGuide = Boolean(getGameHowToPlayGuide(resolvedGameId));
  const [isHelpOpen, setIsHelpOpen] = useState(false);

  const { isFullscreen, isSupported, toggle } = useFullscreen();
  const backRipple = useTapRipple();
  const homeRipple = useTapRipple();
  const canReset = showReset ?? (lifecycle !== "pre-game" && lifecycle !== "configuration");
  const canPause = showPause ?? (lifecycle === "playing" && Boolean(onPause));

  const handleBackToCatalog = () => {
    haptics.tap();
    soundManager.play("buttonClick");
    void exitFullscreen({ manual: false });
  };

  return (
    <header
      className="active-game-header relative z-20 flex h-11 sm:h-12 shrink-0 items-center justify-between border-b bg-white/80 backdrop-blur-md px-2.5 sm:px-4 transition-colors duration-500"
      style={{ borderBottomColor: getBorderTint(turnTheme) }}
      role="banner"
    >
      {/* Top 3px luminous gradient hairline synced to active turn color */}
      {RIBBON_THEMES.map((ribbon) => (
        <span
          key={ribbon.id}
          className="pointer-events-none absolute top-0 inset-x-0 h-[3px] z-30 transition-opacity duration-[650ms] ease-[cubic-bezier(0.22,1,0.36,1)]"
          style={{
            background: ribbon.gradient,
            opacity: turnTheme === ribbon.id ? 1 : 0,
          }}
          aria-hidden="true"
        />
      ))}

      <div className="flex items-center gap-1.5">
        <Link
          href="/"
          onPointerDown={backRipple.spawnRipple}
          onClick={handleBackToCatalog}
          className="tactile-btn relative overflow-hidden grid h-9 w-9 place-items-center rounded-xl border border-[#e6e3dc]/80 bg-white/75 text-[#6b665f] hover:text-[#1c1917] hover:bg-white"
          aria-label="Back to games"
        >
          <TapRippleLayer
            ripples={backRipple.ripples}
            onRemove={backRipple.removeRipple}
          />
          <svg className="h-4.5 w-4.5 relative z-10" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
        </Link>
        <Link
          href="/"
          onPointerDown={homeRipple.spawnRipple}
          onClick={handleBackToCatalog}
          className="relative overflow-hidden flex h-9 items-center gap-1.5 rounded-xl px-1.5 py-1 text-sm font-semibold tracking-tight text-[#1c1917] hover:bg-black/5 transition-colors"
          aria-label="OmniPlay home"
        >
          <TapRippleLayer
            ripples={homeRipple.ripples}
            onRemove={homeRipple.removeRipple}
          />
          <span className="flex gap-1 relative z-10">
            <i className="h-2 w-2 rounded-full bg-[#e0530a]" />
            <i className="h-2 w-2 rounded-full bg-[#2563eb]" />
          </span>
          <span className="relative z-10">OmniPlay</span>
        </Link>
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2">
        {hasGuide && (
          <TactileSurface
            as="button"
            type="button"
            onClick={() => {
              soundManager.play("buttonClick");
              setIsHelpOpen(true);
            }}
            className="tactile-btn grid h-9 w-9 place-items-center rounded-xl border border-[#e6e3dc] bg-white/85 text-xs font-bold text-[#1c1917] hover:bg-white active:bg-[#f0eee9]"
            aria-label="How to play"
            title="How to play"
          >
            <span className="relative z-10">?</span>
          </TactileSurface>
        )}
        {canReset && onRestart && (
          <TactileSurface
            as="button"
            type="button"
            onClick={() => {
              soundManager.play("buttonClick");
              onRestart();
            }}
            className="tactile-btn h-9 rounded-xl border border-[#e6e3dc] bg-white/85 px-2.5 sm:px-3 text-xs font-semibold text-[#1c1917] hover:bg-white active:bg-[#f0eee9] flex items-center justify-center"
            aria-label="Reset game"
          >
            Reset
          </TactileSurface>
        )}
        {canPause && onPause && (
          <TactileSurface
            as="button"
            type="button"
            onClick={() => {
              soundManager.play("buttonClick");
              onPause();
            }}
            className="tactile-btn h-9 rounded-xl border border-[#e6e3dc] bg-white/85 px-2.5 sm:px-3 text-xs font-semibold text-[#1c1917] hover:bg-white active:bg-[#f0eee9] flex items-center justify-center"
            aria-label="Pause game"
          >
            Pause
          </TactileSurface>
        )}
        {isSupported && (
          <TactileSurface
            as="button"
            type="button"
            onClick={() => {
              soundManager.play("buttonClick");
              void toggle();
            }}
            className="tactile-btn grid h-9 w-9 place-items-center rounded-xl border border-[#e6e3dc] bg-white/85 text-[#1c1917] hover:bg-white active:bg-[#f0eee9]"
            aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
            aria-pressed={isFullscreen}
            title={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
          >
            {isFullscreen ? (
              <svg className="h-4 w-4 relative z-10" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 4v4a1 1 0 01-1 1H4M20 9h-4a1 1 0 01-1-1V4M4 15h4a1 1 0 011 1v4M15 20v-4a1 1 0 011-1h4" />
              </svg>
            ) : (
              <svg className="h-4 w-4 relative z-10" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 9V5a1 1 0 011-1h4M15 4h4a1 1 0 011 1v4M20 15v4a1 1 0 01-1 1h-4M9 20H5a1 1 0 01-1-1v-4" />
              </svg>
            )}
          </TactileSurface>
        )}
      </div>
      <QuickReactionTrigger />
      {hasGuide && (
        <HowToPlayModal
          keepMounted
          gameId={resolvedGameId}
          isOpen={isHelpOpen}
          onClose={() => setIsHelpOpen(false)}
        />
      )}
    </header>
  );
}
