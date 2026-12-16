"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { soundManager } from "@/platform/audio";
import { haptics } from "@/platform/haptics/haptics";
import { TactileSurface } from "./tactile/TactileSurface";
import { useQuickReactions, REACTION_OPTIONS } from "@/platform/multiplayer/reactionStore";
import type { ReactionId, ReactionBubble } from "@/platform/multiplayer/types";

// ─── Quick Reaction Trigger (renders inside GameHUD) ───────────────────────

function SmileIcon({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="10" />
      <path d="M8 10s1.5 2 4 2 4-2 4-2" />
      <line x1="9" x2="9.01" y1="15" y2="15" />
      <line x1="15" x2="15.01" y1="15" y2="15" />
    </svg>
  );
}

export function QuickReactionTrigger() {
  const { isActive, send } = useQuickReactions();
  const [popoverOpen, setPopoverOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  // Close popover when clicking outside or pressing Escape.
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setPopoverOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPopoverOpen(false);
    };
    document.addEventListener("mousedown", handleClick);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleClick);
      document.removeEventListener("keydown", handleKey);
    };
  }, []);

  const handleEmojiTap = useCallback(
    (reaction: ReactionId) => {
      haptics.tap();
      soundManager.play("buttonClick");
      send(reaction);
      setPopoverOpen(false);
    },
    [send]
  );

  if (!isActive) {
    return null;
  }

  return (
    <>
      <TactileSurface
        as="button"
        type="button"
        onClick={() => {
          soundManager.play("buttonClick");
          setPopoverOpen((prev) => !prev);
        }}
        aria-label="Send quick reaction"
        aria-expanded={popoverOpen}
        className="tactile-btn grid h-9 w-9 place-items-center rounded-xl border border-[#e6e3dc] text-xs font-semibold text-[#1c1917] flex items-center justify-center transition-colors bg-white/85 hover:bg-white active:bg-[#f0eee9] cursor-pointer"
        title="Send quick reaction"
      >
        <SmileIcon className="text-[#1c1917]" />
      </TactileSurface>

      {popoverOpen && (
        <div
          ref={popoverRef}
          className="z-50 absolute bottom-[calc(100%+6px)] left-1/2 -translate-x-1/2 mb-1 flex items-center gap-1 px-1.5 py-1 rounded-full bg-white/95 backdrop-blur-md border border-[#e6e3dc] shadow-lg animate-in fade-in slide-in-from-bottom-2 duration-200"
          role="menu"
          aria-label="Quick reactions"
        >
          {Object.values(REACTION_OPTIONS).map((opt) => (
            <TactileSurface
              key={opt.id}
              as="button"
              type="button"
              hapticCue="none"
              onClick={() => handleEmojiTap(opt.id)}
              className="tactile-btn grid h-8 w-8 place-items-center rounded-lg text-xl transition-colors active:bg-[#f0eee9] cursor-pointer"
              aria-label={opt.label}
            >
              <span className="relative z-10">{opt.emoji}</span>
            </TactileSurface>
          ))}
        </div>
      )}
    </>
  );
}

// ─── Quick Reaction Overlay (renders inside GameContainer) ─────────────────

export function QuickReactionOverlay() {
  const { bubbles } = useQuickReactions();

  if (bubbles.length === 0) {
    return null;
  }

  return (
    <div
      className="pointer-events-none absolute inset-x-0 top-14 sm:top-16 z-40 flex flex-col gap-1.5 px-3 overflow-hidden"
      aria-live="polite"
      aria-label="Reactions"
    >
      {bubbles.map((bubble) => (
        <QuickReactionBubble key={bubble.id} bubble={bubble} />
      ))}
    </div>
  );
}

function QuickReactionBubble({ bubble }: { bubble: ReactionBubble }) {
  const alignSelf = bubble.isSelf ? "self-end" : "self-start";

  return (
    <div
      className={`reaction-bubble-float ${alignSelf} pointer-events-auto flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/92 backdrop-blur-md border border-[#e6e3dc] shadow-md text-[#1c1917] max-w-[200px]`}
      role="status"
      aria-label={`${bubble.playerName} reacted ${bubble.emoji}`}
    >
      <span className="text-lg">{bubble.emoji}</span>
      <span className="text-xs font-semibold truncate">{bubble.playerName}</span>
    </div>
  );
}
