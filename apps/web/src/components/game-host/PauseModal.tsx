"use client";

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

export function PauseModal({
  isOpen,
  onResume,
  onRestart,
  onChangeMode,
}: PauseModalProps) {
  const exitRipple = useTapRipple();

  if (!isOpen) return null;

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
      <div className="modal-spring-in w-full max-w-xs p-6 rounded-2xl bg-white/92 backdrop-blur-md border border-[#e6e3dc] shadow-2xl text-center space-y-5">
        <div>
          <h2 id="pause-modal-title" className="text-lg font-semibold text-[#1c1917]">
            Game Paused
          </h2>
          <p className="text-xs text-[#6b665f] mt-1">Take your time</p>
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
