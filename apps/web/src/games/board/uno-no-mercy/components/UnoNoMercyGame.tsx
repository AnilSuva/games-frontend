"use client";

import { useEffect, useRef, useState } from "react";
import type { GameHostProps } from "@/games/common/types";
import { createResultSoundGuard, getResultSound } from "@/games/common/resultSound";
import { soundManager } from "@/platform/audio";
import {
  clearRoomCodeFromCurrentUrl,
  readRoomCodeFromCurrentUrl,
} from "@/platform/multiplayer/inviteLink";
import { useOnlineUnoNoMercy } from "@/platform/multiplayer/useOnlineUnoNoMercy";
import { haptics } from "@/platform/haptics/haptics";
import { UnoGameTable } from "./UnoGameTable";
import { UnoLobbyEntry } from "./UnoLobbyEntry";
import { UnoNoMercyHowToPlayModal } from "./UnoNoMercyHowToPlayModal";
import { UnoWaitingRoom } from "./UnoWaitingRoom";

const DISPLAY_NAME_STORAGE_KEY = "omniplay_uno_display_name";

export function UnoNoMercyGame({
  onReady,
  onLifecycleChange,
  onGameOver,
  onTurnChange,
}: Partial<GameHostProps> = {}) {
  const [displayName, setDisplayName] = useState<string>(() => {
    if (typeof window === "undefined") return "Player";
    try {
      return localStorage.getItem(DISPLAY_NAME_STORAGE_KEY) || "Player";
    } catch {
      return "Player";
    }
  });
  const [howToPlayOpen, setHowToPlayOpen] = useState(false);
  // Invite link (?room=CODE) read once via lazy client initializer (SSR-safe).
  // UNO room codes are 4-digit numerics, so other shapes are ignored.
  const [inviteCode, setInviteCode] = useState<string | null>(() => {
    const code = readRoomCodeFromCurrentUrl();
    return code && /^\d{4}$/.test(code) ? code : null;
  });
  const inviteUrlClearedRef = useRef(false);

  const online = useOnlineUnoNoMercy(displayName);
  const soundGuardRef = useRef(createResultSoundGuard());
  const reportedWinRef = useRef<string | null>(null);
  const prevErrorRef = useRef<string | null>(null);
  const prevKickedRef = useRef<string | null>(null);

  const handleDisplayNameChange = (name: string) => {
    setDisplayName(name);
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem(DISPLAY_NAME_STORAGE_KEY, name);
      } catch {
        // ignore storage errors
      }
    }
  };

  // Clean the invite param once a room is entered (joined or created),
  // so a later refresh does not trap the player in an old invite URL.
  useEffect(() => {
    if (online.room && inviteCode && !inviteUrlClearedRef.current) {
      inviteUrlClearedRef.current = true;
      clearRoomCodeFromCurrentUrl();
    }
  }, [online.room, inviteCode]);

  // Register platform controller
  useEffect(() => {
    onReady?.({
      restart: () => {
        online.leaveRoom();
      },
      destroy: () => {
        online.leaveRoom();
      },
    });
  }, [onReady, online]);

  // Sync platform lifecycle AND live 4-color room turn glow
  useEffect(() => {
    if (
      online.gameState?.status === "won" ||
      online.gameState?.status === "finished"
    ) {
      onLifecycleChange?.("finished");
      onTurnChange?.(null);
    } else if (
      online.room?.status === "in-progress" &&
      online.gameState &&
      online.gameState.status === "in_progress"
    ) {
      onLifecycleChange?.("playing");
      onTurnChange?.(online.gameState.activeColor);
    } else if (online.room) {
      onLifecycleChange?.("configuration");
      onTurnChange?.(null);
    } else {
      onLifecycleChange?.("pre-game");
      onTurnChange?.(null);
    }
  }, [online.gameState, online.room, onLifecycleChange, onTurnChange]);

  // Error / AFK-kick haptic feedback
  useEffect(() => {
    if (online.error && online.error !== prevErrorRef.current) {
      haptics.error();
    }
    prevErrorRef.current = online.error ?? null;
  }, [online.error]);

  useEffect(() => {
    if (online.kickedReason && online.kickedReason !== prevKickedRef.current) {
      haptics.error();
    }
    prevKickedRef.current = online.kickedReason ?? null;
  }, [online.kickedReason]);

  // Reset sound guard on new match
  useEffect(() => {
    if (online.gameState?.status === "in_progress") {
      soundGuardRef.current.reset();
      reportedWinRef.current = null;
    }
  }, [online.gameState?.status]);

  // Play win/loss sound + victory haptics and notify GameHost on match completion
  useEffect(() => {
    const gs = online.gameState;
    const isEnded = gs?.status === "won" || gs?.status === "finished";
    const endKey = gs?.winnerId ?? gs?.loserId ?? null;

    if (
      isEnded &&
      endKey &&
      online.myPlayerId &&
      reportedWinRef.current !== endKey
    ) {
      reportedWinRef.current = endKey;

      const syntheticWinner =
        gs.resultReason === "single_loser_mercy"
          ? gs.loserId === online.myPlayerId
            ? "__loser__"
            : online.myPlayerId
          : gs.winnerId;

      const cue = soundGuardRef.current.claim(
        getResultSound({
          mode: "vs-bot",
          winner: syntheticWinner,
          humanPlayer: online.myPlayerId,
        })
      );
      if (cue === "victory") {
        soundManager.playVictory();
        haptics.win();
      } else if (cue === "lose") {
        soundManager.playLose();
        haptics.error();
      }
      onGameOver?.({
        winner: gs.winnerId,
        details: { resultReason: gs.resultReason, loserId: gs.loserId },
      });
    }
  }, [online.gameState, online.myPlayerId, onGameOver]);

  const isBusy =
    online.connectionState === "connecting" ||
    online.connectionState === "identifying" ||
    online.connectionState === "creating_room" ||
    online.connectionState === "joining_room";

  const hostPlayer = online.players.find(
    (p) => p.playerId === online.room?.hostPlayerId
  );
  const hostName = hostPlayer?.displayName || "Host";

  return (
    <div className="w-full h-full relative overflow-hidden">
      {online.room?.status === "in-progress" || online.gameState ? (
        online.gameState && online.myPlayerId ? (
          <UnoGameTable
            gameState={online.gameState}
            myPlayerId={online.myPlayerId}
            roomCode={online.roomCode}
            isHost={online.isHost}
            hostName={hostName}
            livePlayerCount={online.players.length}
            events={online.events}
            pendingAction={online.pendingAction}
            errorMessage={online.error}
            onPlayCard={online.playCard}
            onDrawCard={online.drawCard}
            onAcceptDrawPenalty={online.acceptDrawPenalty}
            onPassTurn={online.passTurn}
            onChooseWildColor={online.chooseWildColor}
            onChooseSwapTarget={online.chooseSwapTarget}
            onChooseZeroDirection={online.chooseZeroDirection}
            onDrawRouletteCard={online.drawRouletteCard}
            onCallUno={online.callUno}
            onCatchUno={online.catchUno}
            onPlayAgain={online.playAgain}
            onReturnToWaitingRoom={online.returnToWaitingRoom}
            onLeaveRoom={online.leaveRoom}
            onOpenHowToPlay={() => setHowToPlayOpen(true)}
          />
        ) : null
      ) : online.room && online.roomCode ? (
        <UnoWaitingRoom
          roomCode={online.roomCode}
          players={online.players}
          myPlayerId={online.myPlayerId}
          hostPlayerId={online.room.hostPlayerId}
          isHost={online.isHost}
          settings={online.settings}
          errorMessage={online.error}
          onUpdateSettings={online.updateSettings}
          onStartGame={online.startGame}
          onLeaveRoom={online.leaveRoom}
          onOpenHowToPlay={() => setHowToPlayOpen(true)}
        />
      ) : (
        <UnoLobbyEntry
          displayName={displayName}
          onDisplayNameChange={handleDisplayNameChange}
          onCreateRoom={() => online.createRoom(displayName)}
          onJoinRoom={(code) => online.joinRoom(code, displayName)}
          onOpenHowToPlay={() => setHowToPlayOpen(true)}
          isBusy={isBusy}
          errorMessage={online.error}
          kickedReason={online.kickedReason}
          onDismissKicked={online.clearKickedReason}
          inviteCode={online.room ? null : inviteCode}
          onDismissInvite={() => {
            clearRoomCodeFromCurrentUrl();
            setInviteCode(null);
          }}
        />
      )}

      <UnoNoMercyHowToPlayModal
        isOpen={howToPlayOpen}
        onClose={() => setHowToPlayOpen(false)}
        mercyLimit={online.settings.mercyLimit}
      />
    </div>
  );
}

export default UnoNoMercyGame;
