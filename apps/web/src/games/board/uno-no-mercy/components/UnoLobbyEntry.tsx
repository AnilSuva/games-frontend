"use client";

import { useState } from "react";
import { soundManager } from "@/platform/audio";
import { enterFullscreenIfAllowed } from "@/platform/fullscreen/fullscreenManager";
import { TactileSurface } from "@/components/game-ui/tactile/TactileSurface";
import { haptics } from "@/platform/haptics/haptics";
import { useServerWarmup } from "@/platform/multiplayer/serverWakeup";

interface UnoLobbyEntryProps {
  displayName: string;
  onDisplayNameChange: (name: string) => void;
  onCreateRoom: () => void;
  onJoinRoom: (roomCode: string) => void;
  onOpenHowToPlay: () => void;
  isBusy: boolean;
  errorMessage: string | null;
  kickedReason: "afk_timeout" | "disconnected" | null;
  onDismissKicked: () => void;
  inviteCode?: string | null;
  onDismissInvite?: () => void;
}

export function UnoLobbyEntry({
  displayName,
  onDisplayNameChange,
  onCreateRoom,
  onJoinRoom,
  onOpenHowToPlay,
  isBusy,
  errorMessage,
  kickedReason,
  onDismissKicked,
  inviteCode = null,
  onDismissInvite,
}: UnoLobbyEntryProps) {
  // Pre-filled from the invite link (?room=CODE) when present
  const [roomCodeInput, setRoomCodeInput] = useState(inviteCode ?? "");
  const [localError, setLocalError] = useState<string | null>(null);

  const validateName = (): boolean => {
    const trimmed = displayName.trim();
    if (trimmed.length < 1 || trimmed.length > 24) {
      haptics.error();
      setLocalError("Please enter a display name (1–24 characters).");
      return false;
    }
    setLocalError(null);
    return true;
  };

  const handleCreate = () => {
    if (!validateName()) return;
    soundManager.play("buttonClick");
    void enterFullscreenIfAllowed();
    onCreateRoom();
  };

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateName()) return;
    const cleanCode = roomCodeInput.replace(/\D/g, "").slice(0, 4);
    if (!/^\d{4}$/.test(cleanCode)) {
      haptics.error();
      setLocalError("Enter a valid 4-digit room code (numbers only).");
      return;
    }
    setLocalError(null);
    soundManager.play("buttonClick");
    void enterFullscreenIfAllowed();
    onJoinRoom(cleanCode);
  };

  const displayedError = localError || errorMessage;
  const isInviteJoin = inviteCode !== null && roomCodeInput === inviteCode;

  const { status: warmupStatus, retry: retryWarmup } = useServerWarmup(true);

  const warmupPill =
    warmupStatus === "waking" ? (
      <div className="w-full max-w-xs space-y-1 my-2">
        <div className="flex items-center gap-2 px-3 py-2 rounded-full bg-amber-50 border border-amber-200">
          <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" aria-hidden="true" />
          <span className="text-xs font-bold text-amber-800">
            Waking up game server (~15s)…
          </span>
        </div>
      </div>
    ) : warmupStatus === "unreachable" ? (
      <div className="w-full max-w-xs space-y-1 my-2">
        <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-full bg-stone-50 border border-stone-200">
          <span className="text-xs font-bold text-stone-800">
            Game server is taking longer than usual
          </span>
          <button
            type="button"
            onClick={() => {
              soundManager.play("buttonClick");
              retryWarmup();
            }}
            className="text-xs font-bold text-rose-700 hover:text-rose-900 px-1 cursor-pointer"
          >
            Retry
          </button>
        </div>
      </div>
    ) : null;

  return (
    <div className="w-full h-full flex items-center justify-center p-4 bg-[#f7f6f2] overflow-y-auto">
      <div className="w-full max-w-md rounded-2xl bg-white border border-[#e6e3dc] shadow-sm p-5 sm:p-6 flex flex-col gap-5">
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-rose-50 border border-rose-200 text-rose-700 text-[10px] font-bold uppercase tracking-wider mb-1.5">
              Online Only • 2–12 Players
            </div>
            <h1 className="text-xl sm:text-2xl font-black tracking-tight text-[#1c1917]">
              UNO No Mercy
            </h1>
            <p className="text-xs text-[#6b665f] mt-0.5">
              Stackable +10s, 7-Swaps, Color Roulette &amp; 25-Card Mercy Elimination.
            </p>
          </div>
          <TactileSurface
            as="button"
            type="button"
            onClick={() => {
              soundManager.play("buttonClick");
              onOpenHowToPlay();
            }}
            className="tactile-btn shrink-0 px-3 py-1.5 rounded-xl bg-[#f7f6f2] hover:bg-[#eeece6] border border-[#e6e3dc] text-xs font-semibold text-[#1c1917] cursor-pointer"
          >
            <span className="relative z-10">How to Play</span>
          </TactileSurface>
        </div>

        {/* Kicked Notice */}
        {kickedReason && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-rose-800">
                {kickedReason === "afk_timeout"
                  ? "Removed for Inactivity (2:00 AFK)"
                  : "Disconnected from Match"}
              </p>
              <p className="text-[11px] text-rose-700 mt-0.5">
                {kickedReason === "afk_timeout"
                  ? "You didn't play within the 2-minute turn timer."
                  : "You were removed from the active match."}
              </p>
            </div>
            <button
              type="button"
              onClick={onDismissKicked}
              className="text-rose-600 hover:text-rose-900 text-xs font-bold px-1 cursor-pointer"
            >
              ✕
            </button>
          </div>
        )}

        {/* Display Name */}
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="uno-display-name"
            className="text-xs font-semibold text-[#1c1917]"
          >
            Your Display Name
          </label>
          <input
            id="uno-display-name"
            type="text"
            maxLength={24}
            value={displayName}
            onChange={(e) => {
              onDisplayNameChange(e.target.value);
              if (localError) setLocalError(null);
            }}
            placeholder="e.g. Alex"
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#f7f6f2] border border-[#e6e3dc] text-sm font-medium text-[#1c1917] placeholder:text-[#9c968e] focus:outline-none focus:ring-2 focus:ring-[#1c1917]/20 focus:border-[#1c1917]"
          />
        </div>

        {/* Error Banner */}
        {displayedError && (
          <div className="px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
            {displayedError}
          </div>
        )}
        {warmupPill}

        {/* Create Room */}
        <TactileSurface
          as="button"
          type="button"
          onClick={handleCreate}
          disabled={isBusy}
          rippleColor="rgba(255, 255, 255, 0.22)"
          className="tactile-btn w-full py-3 px-4 rounded-xl bg-[#1c1917] hover:bg-[#322f2c] active:bg-black disabled:opacity-60 text-white text-sm font-bold cursor-pointer"
        >
          <span className="relative z-10">
            {isBusy ? "Connecting..." : "Create Room (Host)"}
          </span>
        </TactileSurface>

        {/* Invite Banner */}
        {inviteCode && (
          <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-full bg-emerald-50 border border-emerald-200">
            <p className="text-xs font-bold text-emerald-800">
              Invited to room {inviteCode}
            </p>
            <button
              type="button"
              onClick={() => {
                haptics.tap();
                onDismissInvite?.();
              }}
              aria-label="Dismiss invite"
              className="text-emerald-600 hover:text-emerald-900 text-xs font-bold px-1 cursor-pointer"
            >
              ✕
            </button>
          </div>
        )}

        {/* Divider */}
        <div className="flex items-center gap-3">
          <div className="flex-1 h-px bg-[#e6e3dc]" />
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#6b665f]">
            Or Join with Code
          </span>
          <div className="flex-1 h-px bg-[#e6e3dc]" />
        </div>

        {/* Join Room */}
        <form onSubmit={handleJoin} className="flex gap-2">
          <input
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete="one-time-code"
            maxLength={4}
            value={roomCodeInput}
            onChange={(e) => {
              const digitsOnly = e.target.value.replace(/\D/g, "").slice(0, 4);
              setRoomCodeInput(digitsOnly);
              if (localError) setLocalError(null);
            }}
            placeholder="1234"
            className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-[#f7f6f2] border border-[#e6e3dc] font-mono text-sm font-bold tracking-widest text-[#1c1917] placeholder:text-[#9c968e] focus:outline-none focus:ring-2 focus:ring-[#1c1917]/20 focus:border-[#1c1917]"
          />
          <TactileSurface
            as="button"
            type="submit"
            disabled={isBusy}
            className={`tactile-btn px-5 py-2.5 rounded-xl disabled:opacity-60 text-sm font-bold cursor-pointer shrink-0 ${
              isInviteJoin
                ? "bg-[#1c1917] hover:bg-[#322f2c] active:bg-black text-white"
                : "bg-white hover:bg-[#f0eee9] active:bg-[#e7e4dc] border border-[#e6e3dc] text-[#1c1917]"
            }`}
          >
            <span className="relative z-10">
              {isInviteJoin ? `Join Room ${inviteCode}` : "Join"}
            </span>
          </TactileSurface>
        </form>
      </div>
    </div>
  );
}
