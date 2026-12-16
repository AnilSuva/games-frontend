"use client";

import { ReactNode, useState } from "react";
import { usePathname } from "next/navigation";
import { DifficultySlider } from "./DifficultySlider";
import { HowToPlayModal } from "./HowToPlayModal";
import { soundManager } from "@/platform/audio";
import { enterFullscreenIfAllowed } from "@/platform/fullscreen/fullscreenManager";
import { haptics } from "@/platform/haptics/haptics";
import { TactileSurface } from "./tactile/TactileSurface";
import {
  clearRoomCodeFromCurrentUrl,
  readRoomCodeFromCurrentUrl,
} from "@/platform/multiplayer/inviteLink";
import { getGameHowToPlayGuide } from "@/platform/registry/howToPlayData";

function ModeCartridgeIcon({ modeId }: { modeId: string }) {
  const lower = modeId.toLowerCase();
  if (lower.includes("bot") || lower.includes("ai")) {
    return (
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-[#eff6ff] border border-[#bfdbfe] text-[#2563eb]" aria-hidden="true">
        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <rect x="6" y="7" width="12" height="10" rx="2.5" />
          <path strokeLinecap="round" d="M12 4v3M9 12h.01M15 12h.01" />
        </svg>
      </span>
    );
  }
  if (lower.includes("online") || lower.includes("multi")) {
    return (
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-[#ecfdf5] border border-[#bbf7d0] text-[#16a34a]" aria-hidden="true">
        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <circle cx="12" cy="12" r="9" />
          <path strokeLinecap="round" d="M3.6 9h16.8M3.6 15h16.8M12 3a13 13 0 010 18M12 3a13 13 0 000 18" />
        </svg>
      </span>
    );
  }
  return (
    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-[#fff7ed] border border-[#fed7aa] text-[#e0530a]" aria-hidden="true">
      <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <circle cx="9" cy="9" r="3" />
        <circle cx="16" cy="9" r="2.5" />
        <path strokeLinecap="round" d="M4 19a5 5 0 0110 0M14 19a4 4 0 016 0" />
      </svg>
    </span>
  );
}

// ─── Types ───────────────────────────────────────────────────────────────────

export interface GameModeOption {
  /** Unique key for this mode (e.g. "1v1", "bot", "online") */
  id: string;
  /** Display label */
  label: string;
  /** Short description (deprecated in standardized design, ignored) */
  description?: string;
  /** Whether this mode is currently available */
  disabled?: boolean;
  /** Badge text shown when disabled (e.g. "Coming Soon") */
  disabledBadge?: string;
  /**
   * If the mode requires a sub-configuration step (e.g., bot difficulty),
   * provide configuration details here.
   */
  config?: GameModeConfig;
}

export interface GameModeConfig {
  /** Title shown on the configuration sub-screen */
  title: string;
  /** Subtitle / descriptor */
  subtitle?: string;
  /** Ordered list of difficulty values */
  values: readonly string[];
  /** Default value */
  defaultValue: string;
  /** Label for the slider (accessibility) */
  sliderLabel?: string;
  /** Label for the start button */
  startLabel?: string;
}

export interface GameModeSelectorProps {
  /** Optional game ID used to auto-resolve unified How to Play guide */
  gameId?: string;
  /** Game title shown in the header */
  gameTitle: string;
  /** Subtitle text (optional, defaults to "Select game mode") */
  subtitle?: string;
  /** Available game modes */
  modes: GameModeOption[];
  /** Called when a mode without config is directly selected */
  onSelectMode: (modeId: string) => void;
  /** Called when a configured mode is started with the selected config value */
  onSelectConfiguredMode: (modeId: string, configValue: string) => void;
  /** Optional screen change callback for lifecycle tracking */
  onScreenChange?: (screen: "main" | "config") => void;
  /** Optional callback to open a "How to Play" guide */
  onHowToPlay?: () => void;
  /** Optional custom label for the "How to Play" button (defaults to "How to Play") */
  howToPlayLabel?: string;
  /** Optional footer content (e.g., player color legend) */
  footer?: ReactNode;
  /** Optional additional CSS classes */
  className?: string;
}

type Screen = "main" | "config";

const ONLINE_MODE_ID_RE = /online|multi/;

/**
 * Standardized OmniPlay game mode selection card.
 *
 * Visual characteristics:
 * - Centered white container/card on warm off-white background
 * - Responsive sizing: max-w-sm on mobile, max-w-md on tablet, max-w-lg on desktop
 * - Rounded corners (rounded-2xl sm:rounded-3xl), subtle border and shadow
 * - Clear, short mode labels with right arrow affordance
 * - 1-tap segmented difficulty selection for Bot mode
 */
export function GameModeSelector({
  gameId: propsGameId,
  gameTitle,
  subtitle = "Select game mode",
  modes,
  onSelectMode,
  onSelectConfiguredMode,
  onScreenChange,
  onHowToPlay,
  howToPlayLabel = "How to Play",
  footer,
  className = "",
}: GameModeSelectorProps) {
  const pathname = usePathname();
  const resolvedGameId =
    propsGameId ?? (pathname.split("/").filter(Boolean)[1] ?? "");
  const hasBuiltInGuide = Boolean(getGameHowToPlayGuide(resolvedGameId));
  const showHowToPlay = Boolean(onHowToPlay) || hasBuiltInGuide;

  const [isGuideOpen, setIsGuideOpen] = useState(false);
  const [currentScreen, setCurrentScreen] = useState<Screen>("main");
  const [activeModeId, setActiveModeId] = useState<string | null>(null);
  const [configValue, setConfigValue] = useState<string>("");
  const [inviteCode, setInviteCode] = useState<string | null>(
    () => readRoomCodeFromCurrentUrl()
  );

  const activeMode = activeModeId
    ? modes.find((m) => m.id === activeModeId)
    : null;

  const onlineMode = modes.find((m) => !m.disabled && ONLINE_MODE_ID_RE.test(m.id));
  const hasOnlineMode = Boolean(onlineMode);

  const handleSwitchScreen = (screen: Screen) => {
    setCurrentScreen(screen);
    onScreenChange?.(screen);
  };

  const handleModeClick = (mode: GameModeOption) => {
    if (mode.disabled) return;
    soundManager.play("buttonClick");
    void enterFullscreenIfAllowed();

    if (mode.config) {
      setActiveModeId(mode.id);
      setConfigValue(mode.config.defaultValue);
      handleSwitchScreen("config");
    } else {
      onSelectMode(mode.id);
    }
  };

  const handleStartConfigured = () => {
    soundManager.play("buttonClick");
    void enterFullscreenIfAllowed();
    if (activeModeId) {
      onSelectConfiguredMode(activeModeId, configValue);
    }
  };

  const handleBackToModes = () => {
    soundManager.play("buttonClick");
    handleSwitchScreen("main");
  };

  const handleDismissInvite = () => {
    haptics.tap();
    setInviteCode(null);
    clearRoomCodeFromCurrentUrl();
  };

  const handleJoinInviteRoom = () => {
    if (!onlineMode) return;
    haptics.tap();
    soundManager.play("buttonClick");
    void enterFullscreenIfAllowed();
    onSelectMode(onlineMode.id);
  };

  return (
    <div
      className={`tactile-card relative z-10 w-full max-w-sm sm:max-w-md mx-auto bg-white/95 backdrop-blur-md border border-[#e6e3dc] rounded-2xl sm:rounded-3xl p-6 sm:p-8 flex flex-col items-center text-center ${className}`}
    >
      {currentScreen === "main" ? (
        <div className="w-full flex flex-col items-center space-y-6 sm:space-y-8">
          {/* Room Invite Card (shown when a ?room=CODE link was opened) */}
          {inviteCode && hasOnlineMode && (
            <div className="w-full max-w-xs sm:max-w-sm mx-auto space-y-3">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold uppercase tracking-wider">
                Room Invite · {inviteCode}
              </div>
              <div className="flex flex-col items-center gap-2">
                <TactileSurface
                  as="button"
                  type="button"
                  onClick={handleJoinInviteRoom}
                  className="tactile-btn group w-full min-h-[48px] sm:min-h-[52px] px-6 py-3 rounded-xl sm:rounded-2xl bg-[#1c1917] hover:bg-[#322f2c] active:bg-black text-white font-semibold text-sm sm:text-base tracking-wide cursor-pointer flex items-center justify-center gap-2"
                >
                  <span className="relative z-10">Join Room {inviteCode}</span>
                  <span className="relative z-10 text-xs">→</span>
                </TactileSurface>
                <button
                  type="button"
                  onClick={handleDismissInvite}
                  aria-label="Dismiss invite"
                  className="text-[#9c978e] hover:text-emerald-900 text-xs font-bold px-1.5 py-0.5 cursor-pointer transition-colors"
                >
                  ✕
                </button>
              </div>
            </div>
          )}

          {/* Header */}
          <div className="w-full space-y-1.5 sm:space-y-2">
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#1c1917]">
              {gameTitle}
            </h2>
            <p className="text-xs sm:text-sm text-[#6b665f] font-medium">
              {subtitle}
            </p>
          </div>

          {/* Mode Options List - tactile game cartridges */}
          <div className="w-full max-w-xs sm:max-w-sm mx-auto space-y-3 sm:space-y-3.5">
            {modes.map((mode, idx) =>
              mode.disabled ? (
                <button
                  key={mode.id}
                  type="button"
                  disabled
                  aria-disabled="true"
                  style={{ animationDelay: `${idx * 55}ms` }}
                  className="mode-card-stagger w-full min-h-[56px] sm:min-h-[60px] py-3 sm:py-3.5 px-4 sm:px-5 rounded-xl sm:rounded-2xl bg-[#faf9f6]/50 border border-[#eeece6] text-[#9c978e] cursor-not-allowed flex items-center justify-between opacity-60 text-left"
                >
                  <span className="flex items-center gap-3">
                    <ModeCartridgeIcon modeId={mode.id} />
                    <span className="text-base sm:text-lg font-medium">{mode.label}</span>
                  </span>
                  {mode.disabledBadge && (
                    <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded bg-[#eeece6] text-[#6b665f] font-semibold">
                      {mode.disabledBadge}
                    </span>
                  )}
                </button>
              ) : (
                <TactileSurface
                  as="button"
                  key={mode.id}
                  type="button"
                  onClick={() => handleModeClick(mode)}
                  rippleColor="rgba(28, 25, 23, 0.14)"
                  style={{ animationDelay: `${idx * 55}ms` }}
                  className="mode-card-stagger tactile-btn group w-full min-h-[56px] sm:min-h-[60px] py-3 sm:py-3.5 px-4 sm:px-5 rounded-xl sm:rounded-2xl bg-[#faf9f6] hover:bg-white active:bg-[#f0eee9] border border-[#e6e3dc] hover:border-[#1c1917] text-[#1c1917] flex items-center justify-between cursor-pointer text-left"
                >
                  <span className="relative z-10 flex items-center gap-3">
                    <ModeCartridgeIcon modeId={mode.id} />
                    <span className="text-base sm:text-lg font-semibold tracking-tight text-[#1c1917] group-hover:text-black transition-colors">
                      {mode.label}
                    </span>
                  </span>
                  <span className="relative z-10 text-[#9c978e] group-hover:text-[#1c1917] group-hover:translate-x-1 transition-all text-base sm:text-lg font-bold">
                    →
                  </span>
                </TactileSurface>
              )
            )}

            {showHowToPlay && (
              <TactileSurface
                as="button"
                type="button"
                onClick={() => {
                  soundManager.play("buttonClick");
                  if (onHowToPlay) {
                    onHowToPlay();
                  } else {
                    setIsGuideOpen(true);
                  }
                }}
                style={{ animationDelay: `${modes.length * 55}ms` }}
                className="mode-card-stagger tactile-btn group w-full min-h-[48px] sm:min-h-[52px] py-3 px-5 sm:px-6 rounded-xl sm:rounded-2xl bg-white hover:bg-[#faf9f6] active:bg-[#f0eee9] border border-[#e6e3dc] hover:border-[#1c1917] text-[#1c1917] flex items-center justify-center gap-2.5 cursor-pointer text-center"
              >
                <span className="relative z-10 w-5 h-5 rounded-md border border-[#d2cecd] group-hover:border-[#1c1917] text-[#6b665f] group-hover:text-[#1c1917] flex items-center justify-center text-xs font-bold transition-colors">
                  ?
                </span>
                <span className="relative z-10 text-sm sm:text-base font-semibold tracking-tight text-[#1c1917] group-hover:text-black transition-colors">
                  {howToPlayLabel}
                </span>
              </TactileSurface>
            )}
          </div>

          {/* Optional Footer (e.g. Player Color Legend) */}
          {footer && (
            <div className="w-full max-w-xs sm:max-w-sm mx-auto pt-4 sm:pt-5 border-t border-[#eeece6] flex items-center justify-center">
              {footer}
            </div>
          )}
        </div>
      ) : activeMode?.config ? (
        <div className="w-full flex flex-col items-center space-y-6 sm:space-y-8">
          {/* Header */}
          <div className="w-full space-y-1.5 sm:space-y-2">
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[#1c1917]">
              {activeMode.config.title || "Select Difficulty"}
            </h2>
            <p className="text-xs sm:text-sm text-[#6b665f] font-medium">
              {activeMode.config.subtitle || "Choose computer skill level"}
            </p>
          </div>

          {/* Difficulty Selection */}
          <div className="w-full max-w-xs sm:max-w-sm mx-auto my-auto py-2">
            {activeMode.config.values.length <= 4 ? (
              <div className="w-full grid grid-cols-3 gap-2 sm:gap-2.5 p-1.5 bg-[#faf9f6] rounded-xl sm:rounded-2xl border border-[#e6e3dc]">
                {activeMode.config.values.map((val) => {
                  const isSelected = configValue === val;
                  return (
                    <TactileSurface
                      as="button"
                      key={val}
                      type="button"
                      rippleColor={isSelected ? "rgba(255, 255, 255, 0.25)" : "rgba(28, 25, 23, 0.14)"}
                      onClick={() => {
                        if (val !== configValue) {
                          soundManager.play("buttonClick");
                        }
                        setConfigValue(val);
                      }}
                      className={`tactile-btn py-3 px-3 rounded-lg sm:rounded-xl text-xs sm:text-sm font-bold uppercase tracking-wider cursor-pointer ${
                        isSelected
                          ? "bg-[#1c1917] text-white scale-[1.02]"
                          : "text-[#6b665f] hover:text-[#1c1917] hover:bg-[#f0eee9]"
                      }`}
                    >
                      <span className="relative z-10">{val}</span>
                    </TactileSurface>
                  );
                })}
              </div>
            ) : (
              <DifficultySlider
                values={activeMode.config.values}
                value={configValue}
                onChange={setConfigValue}
                label={activeMode.config.sliderLabel ?? "Difficulty"}
              />
            )}
          </div>

          {/* Actions */}
          <div className="w-full max-w-xs sm:max-w-sm mx-auto space-y-3">
            <TactileSurface
              as="button"
              type="button"
              rippleColor="rgba(255, 255, 255, 0.26)"
              onClick={handleStartConfigured}
              className="tactile-btn w-full min-h-[50px] sm:min-h-[54px] py-3.5 px-6 rounded-xl sm:rounded-2xl bg-[#1c1917] hover:bg-[#322f2c] active:bg-black text-white font-semibold text-sm sm:text-base tracking-wide cursor-pointer"
            >
              <span className="relative z-10">{activeMode.config.startLabel ?? "Start Match"}</span>
            </TactileSurface>

            <button
              type="button"
              onClick={() => {
                haptics.tap();
                handleBackToModes();
              }}
              className="w-full py-2 text-xs sm:text-sm font-semibold text-[#6b665f] hover:text-[#1c1917] transition-colors cursor-pointer"
            >
              ← Back to modes
            </button>
          </div>
        </div>
      ) : null}

      {hasBuiltInGuide && !onHowToPlay && (
        <HowToPlayModal
          gameId={resolvedGameId}
          isOpen={isGuideOpen}
          onClose={() => setIsGuideOpen(false)}
        />
      )}
    </div>
  );
}
