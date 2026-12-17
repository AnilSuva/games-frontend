"use client";

import Link from "next/link";
import { useEffect, useId } from "react";
import { getGameMetadata } from "@/platform/registry";
import { getGameHowToPlayGuide } from "@/platform/registry/howToPlayData";
import { soundManager } from "@/platform/audio";
import { haptics } from "@/platform/haptics/haptics";
import { TactileSurface } from "./tactile/TactileSurface";

interface HowToPlayModalProps {
  gameId: string;
  isOpen: boolean;
  keepMounted?: boolean;
  onClose: () => void;
}

const STEP_BADGE_COLORS = [
  "bg-[#e0530a] text-white",
  "bg-[#2563eb] text-white",
  "bg-[#1c1917] text-[#f7f6f2]",
] as const;

export function HowToPlayModal({
  gameId,
  isOpen,
  onClose,
  keepMounted = false,
}: HowToPlayModalProps) {
  const titleId = useId();
  const guide = getGameHowToPlayGuide(gameId);
  const metadata = getGameMetadata(gameId);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        soundManager.play("buttonClick");
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if ((!isOpen && !keepMounted) || !guide) {
    return null;
  }

  const gameTitle = metadata?.title ?? "Game Guide";

  const handleClose = () => {
    haptics.tap();
    soundManager.play("buttonClick");
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[#1c1917]/40 backdrop-blur-[2px] select-none"
      role="dialog"
      aria-modal="true"
      hidden={!isOpen}
      aria-labelledby={titleId}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          handleClose();
        }
      }}
    >
      <div className="modal-spring-in w-full max-w-sm sm:max-w-md max-h-[85dvh] bg-white rounded-2xl sm:rounded-3xl border border-[#e6e3dc] shadow-xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#eeece6] flex items-start justify-between gap-3 bg-white shrink-0">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#e0530a]">
              How to Play
            </p>
            <h2
              id={titleId}
              className="mt-0.5 text-lg sm:text-xl font-bold text-[#1c1917] tracking-tight truncate"
            >
              {gameTitle}
            </h2>
            <p className="mt-1 text-xs text-[#6b665f] leading-relaxed">
              {guide.tagline}
            </p>
          </div>

          <TactileSurface
            as="button"
            type="button"
            onClick={handleClose}
            className="w-8 h-8 -mr-1 -mt-0.5 shrink-0 flex items-center justify-center rounded-lg text-[#6b665f] hover:text-[#1c1917] hover:bg-[#f0eee9] active:bg-[#e7e4dc] transition-colors cursor-pointer"
            aria-label="Close guide"
          >
            <svg
              className="w-4 h-4 relative z-10"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2.5}
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          </TactileSurface>
        </div>

        {/* Scrollable Content */}
        <div className="overflow-y-auto p-4 sm:p-5 space-y-3.5 text-left">
          {/* 3 Concise Rules */}
          <div className="space-y-2.5">
            {guide.rules.map((rule, idx) => (
              <div
                key={idx}
                className="flex items-start gap-3 p-3 rounded-xl bg-[#faf9f6] border border-[#e6e3dc]"
              >
                <span
                  className={`w-5 h-5 rounded-md text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5 ${
                    STEP_BADGE_COLORS[idx] ?? "bg-[#1c1917] text-white"
                  }`}
                >
                  {idx + 1}
                </span>
                <p className="text-xs sm:text-[13px] text-[#44403c] leading-relaxed">
                  {rule}
                </p>
              </div>
            ))}
          </div>

          {/* Controls Pill Callout */}
          <div className="p-3 rounded-xl bg-[#eff6ff]/70 border border-[#bfdbfe] space-y-1">
            <span className="inline-block text-[10px] font-bold uppercase tracking-wider text-[#1d4ed8]">
              Controls
            </span>
            <p className="text-xs text-[#1e3a8a] leading-relaxed font-medium">
              {guide.controls}
            </p>
          </div>

          {/* Pro Tip Callout */}
          <div className="p-3 rounded-xl bg-[#f7f6f2] border border-[#e6e3dc] space-y-1">
            <span className="inline-block text-[10px] font-bold uppercase tracking-wider text-[#b45309]">
              Pro Tip
            </span>
            <p className="text-xs text-[#57534e] leading-relaxed">
              {guide.proTip}
            </p>
          </div>
          {metadata && (
            <section className="space-y-2 text-xs leading-relaxed text-stone-700">
              <h3 className="font-semibold text-stone-900">
                {gameId === "spin-wheel" ? "How do I pick several winners?" : "How can I play with a friend?"}
              </h3>
              <p>
                {gameId === "spin-wheel"
                  ? "Remove the selected name after each spin, then spin again to pick a different winner."
                  : metadata.supportedModes.includes("online-2p")
                    ? "Choose online play, create a room and send the invite link or room code to your friend."
                    : "Choose local two-player mode and play together on the same screen."}
              </p>
              <h3 className="pt-1 font-semibold text-stone-900">Try another game</h3>
              <div className="flex flex-wrap gap-2">
                {guide.related.map(getGameMetadata).map((game) => game && (
                  <Link
                    key={game.id}
                    href={`/games/${game.id}`}
                    prefetch={false}
                    className="rounded-lg border border-stone-200 px-3 py-2 font-medium hover:bg-stone-100"
                  >
                    {game.title}
                  </Link>
                ))}
              </div>
            </section>
          )}
        </div>

        {/* Footer Button */}
        <div className="p-4 border-t border-[#eeece6] bg-white shrink-0">
          <TactileSurface
            as="button"
            type="button"
            onClick={handleClose}
            rippleColor="rgba(255, 255, 255, 0.25)"
            className="tactile-btn w-full min-h-[44px] py-2.5 px-4 rounded-xl font-semibold text-sm bg-[#1c1917] hover:bg-[#322f2c] active:bg-black text-white shadow-xs transition-colors cursor-pointer flex items-center justify-center"
          >
            <span className="relative z-10">Got It</span>
          </TactileSurface>
        </div>
      </div>
    </div>
  );
}
