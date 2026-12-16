"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { soundManager } from "@/platform/audio";
import { exitFullscreen } from "@/platform/fullscreen/fullscreenManager";
import { haptics } from "@/platform/haptics/haptics";
import { TactileSurface, TapRippleLayer } from "@/components/game-ui/tactile/TactileSurface";
import { useTapRipple } from "@/components/game-ui/tactile/useTapRipple";

interface PauseModalProps {
  isOpen: boolean;
  onResume: () => void;
  onRestart: () => void;
  onChangeMode?: () => void;
}

const subscribeNoop = () => () => {};
const subscribeSound = (listener: () => void) => soundManager.subscribe(listener);
const getSoundEnabledSnapshot = () => !soundManager.isMuted();
const getSoundEnabledServerSnapshot = () => true;

const subscribeHaptics = (listener: () => void) => haptics.subscribe(listener);
const getHapticsSupportedSnapshot = () => haptics.isSupported();
const getHapticsSupportedServerSnapshot = () => false;
const getHapticsEnabledSnapshot = () => haptics.isEnabled();
const getHapticsEnabledServerSnapshot = () => true;

export function PauseModal({
  isOpen,
  onResume,
  onRestart,
  onChangeMode,
}: PauseModalProps) {
  const exitRipple = useTapRipple();

  const soundEnabled = useSyncExternalStore(
    subscribeSound,
    getSoundEnabledSnapshot,
    getSoundEnabledServerSnapshot
  );
  const hapticsSupported = useSyncExternalStore(
    subscribeNoop,
    getHapticsSupportedSnapshot,
    getHapticsSupportedServerSnapshot
  );
  const hapticsEnabled = useSyncExternalStore(
    subscribeHaptics,
    getHapticsEnabledSnapshot,
    getHapticsEnabledServerSnapshot
  );

  if (!isOpen) return null;

  const handleToggleSound = () => {
    const nextMuted = soundEnabled;
    soundManager.setMuted(nextMuted);
    if (!nextMuted) {
      soundManager.play("buttonClick");
    }
  };

  const handleToggleHaptics = () => {
    const nextEnabled = !hapticsEnabled;
    haptics.setEnabled(nextEnabled);
    soundManager.play("buttonClick");
    if (nextEnabled) {
      haptics.tap();
    }
  };

  const handleResume = () => {
    soundManager.play("buttonClick");
    onResume();
  };

  const handleRestart = () => {
    soundManager.play("buttonClick");
    onRestart();
  };

  const handleChangeMode = () => {
    soundManager.play("buttonClick");
    onChangeMode?.();
  };

  const handleExit = () => {
    haptics.tap();
    soundManager.play("buttonClick");
    void exitFullscreen({ manual: false });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1c1917]/40 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pause-modal-title"
    >
      <div className="modal-spring-in w-full max-w-xs max-h-[calc(100dvh-2rem)] overflow-y-auto p-5 sm:p-6 rounded-2xl bg-white/92 backdrop-blur-md border border-[#e6e3dc] shadow-2xl text-center space-y-4">
        <div>
          <h2 id="pause-modal-title" className="text-lg font-semibold text-[#1c1917]">
            Game Paused
          </h2>
          <p className="text-xs text-[#6b665f] mt-1">Take your time</p>
        </div>

        {/* Persistent Sound & Haptics Preferences Strip */}
        <div
          className={`grid ${hapticsSupported ? "grid-cols-2" : "grid-cols-1"} gap-1.5 p-1.5 rounded-xl bg-[#f7f6f2] border border-[#e6e3dc]`}
          aria-label="Audio and haptics preferences"
        >
          <TactileSurface
            as="button"
            type="button"
            role="switch"
            aria-checked={soundEnabled}
            aria-label={`Sound ${soundEnabled ? "On" : "Off"}`}
            onClick={handleToggleSound}
            className={`tactile-btn flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
              soundEnabled
                ? "bg-white border-[#e6e3dc] text-[#1c1917] shadow-2xs"
                : "bg-transparent border-transparent text-[#6b665f] hover:bg-white/60"
            }`}
          >
            <span className="relative z-10 flex items-center gap-1.5 min-w-0">
              {soundEnabled ? (
                <svg
                  className="w-4 h-4 shrink-0 text-[#1c1917]"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={1.9}
                    d="M11 5L6 9H3v6h3l5 4V5zM15.54 8.46a5 5 0 010 7.07M18.36 5.64a9 9 0 010 12.72"
                  />
                </svg>
              ) : (
                <svg
                  className="w-4 h-4 shrink-0 text-[#9c978e]"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={1.9}
                    d="M11 5L6 9H3v6h3l5 4V5zM22 9l-6 6M16 9l6 6"
                  />
                </svg>
              )}
              <span className="truncate">Sound</span>
            </span>
            <span
              className={`relative z-10 inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-semibold tracking-tight ${
                soundEnabled
                  ? "bg-[#1c1917] text-white"
                  : "bg-[#e6e3dc] text-[#6b665f]"
              }`}
            >
              {soundEnabled ? "On" : "Off"}
            </span>
          </TactileSurface>

          {hapticsSupported && (
            <TactileSurface
              as="button"
              type="button"
              role="switch"
              hapticCue="none"
              aria-checked={hapticsEnabled}
              aria-label={`Haptics ${hapticsEnabled ? "On" : "Off"}`}
              onClick={handleToggleHaptics}
              className={`tactile-btn flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                hapticsEnabled
                  ? "bg-white border-[#e6e3dc] text-[#1c1917] shadow-2xs"
                  : "bg-transparent border-transparent text-[#6b665f] hover:bg-white/60"
              }`}
            >
              <span className="relative z-10 flex items-center gap-1.5 min-w-0">
                <svg
                  className={`w-4 h-4 shrink-0 ${
                    hapticsEnabled ? "text-[#1c1917]" : "text-[#9c978e]"
                  }`}
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  aria-hidden="true"
                >
                  <rect
                    x="8"
                    y="4"
                    width="8"
                    height="16"
                    rx="1.75"
                    strokeWidth={1.9}
                  />
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={1.9}
                    d="M4.5 8.5v7M2 10.5v3M19.5 8.5v7M22 10.5v3"
                  />
                </svg>
                <span className="truncate">Haptics</span>
              </span>
              <span
                className={`relative z-10 inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-semibold tracking-tight ${
                  hapticsEnabled
                    ? "bg-[#1c1917] text-white"
                    : "bg-[#e6e3dc] text-[#6b665f]"
                }`}
              >
                {hapticsEnabled ? "On" : "Off"}
              </span>
            </TactileSurface>
          )}
        </div>

        <div className="flex flex-col gap-2">
          <TactileSurface
            as="button"
            type="button"
            onClick={handleResume}
            rippleColor="rgba(255, 255, 255, 0.25)"
            className="tactile-btn w-full py-2.5 px-4 rounded-xl font-semibold text-xs bg-[#1c1917] hover:bg-[#322f2c] text-white cursor-pointer"
          >
            <span className="relative z-10">Resume</span>
          </TactileSurface>
          <TactileSurface
            as="button"
            type="button"
            onClick={handleRestart}
            className="tactile-btn w-full py-2.5 px-4 rounded-xl font-semibold text-xs bg-[#faf9f6] hover:bg-[#eeece6] text-[#1c1917] border border-[#e6e3dc] cursor-pointer"
          >
            <span className="relative z-10">Restart</span>
          </TactileSurface>
          {onChangeMode && (
            <TactileSurface
              as="button"
              type="button"
              onClick={handleChangeMode}
              className="tactile-btn w-full py-2.5 px-4 rounded-xl font-semibold text-xs bg-[#faf9f6] hover:bg-[#eeece6] text-[#1c1917] border border-[#e6e3dc] cursor-pointer"
            >
              <span className="relative z-10">Change Mode</span>
            </TactileSurface>
          )}
          <Link
            href="/"
            onPointerDown={exitRipple.spawnRipple}
            onClick={handleExit}
            className="relative overflow-hidden w-full py-2.5 px-4 rounded-xl font-medium text-xs text-[#6b665f] hover:text-[#1c1917] hover:bg-black/5 transition text-center cursor-pointer block"
          >
            <TapRippleLayer
              ripples={exitRipple.ripples}
              onRemove={exitRipple.removeRipple}
            />
            <span className="relative z-10">Exit to Games</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
