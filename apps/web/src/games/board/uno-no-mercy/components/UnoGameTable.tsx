"use client";

import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { soundManager } from "@/platform/audio";
import type {
  OnlineUnoNoMercyState,
  UnoCard as UnoCardModel,
  UnoCardColor,
  UnoGameEventPayload,
} from "@/platform/multiplayer/types";
import {
  formatUnoEvent,
  getNextActivePlayerId,
  getRelativeTableSeats,
  isCardPlayable,
  sortHand,
} from "../logic/uiHelpers";
import { UnoCard } from "./UnoCard";
import { UnoResultModal } from "./UnoResultModal";
import { UnoTableSeat } from "./UnoTableSeat";
import { UnoTurnTimer } from "./UnoTurnTimer";
import { TactileSurface, TapRippleLayer } from "@/components/game-ui/tactile/TactileSurface";
import { useTapRipple } from "@/components/game-ui/tactile/useTapRipple";
import { haptics } from "@/platform/haptics/haptics";

interface UnoGameTableProps {
  gameState: OnlineUnoNoMercyState;
  myPlayerId: string;
  roomCode: string | null;
  isHost: boolean;
  hostName: string;
  livePlayerCount: number;
  events: UnoGameEventPayload[];
  pendingAction: boolean;
  errorMessage: string | null;
  onPlayCard: (cardId: string, chosenColor?: UnoCardColor) => void;
  onDrawCard: () => void;
  onAcceptDrawPenalty: () => void;
  onPassTurn: () => void;
  onChooseWildColor: (color: UnoCardColor) => void;
  onChooseSwapTarget: (targetPlayerId: string) => void;
  onChooseZeroDirection: (direction: 1 | -1) => void;
  onDrawRouletteCard: () => void;
  onCallUno: () => void;
  onCatchUno: (targetPlayerId: string) => void;
  onPlayAgain: () => void;
  onReturnToWaitingRoom: () => void;
  onLeaveRoom: () => void;
  onOpenHowToPlay: () => void;
}

const COLOR_BADGE: Record<
  UnoCardColor,
  { label: string; bg: string; text: string; ring: string; border: string }
> = {
  red: {
    label: "Red",
    bg: "bg-[#dc2626]",
    text: "text-white",
    ring: "ring-red-300",
    border: "border-red-300/80",
  },
  yellow: {
    label: "Yellow",
    bg: "bg-[#eab308]",
    text: "text-stone-950",
    ring: "ring-yellow-300",
    border: "border-yellow-400/80",
  },
  green: {
    label: "Green",
    bg: "bg-[#16a34a]",
    text: "text-white",
    ring: "ring-emerald-300",
    border: "border-emerald-300/80",
  },
  blue: {
    label: "Blue",
    bg: "bg-[#2563eb]",
    text: "text-white",
    ring: "ring-blue-300",
    border: "border-blue-300/80",
  },
};

const HIGH_IMPACT_KINDS = new Set([
  "draw4",
  "wild_reverse_draw4",
  "wild_draw6",
  "wild_draw10",
  "discard_all",
  "skip_everyone",
]);

const WILD_COLORS: { color: UnoCardColor; label: string; cls: string }[] = [
  { color: "red", label: "Red", cls: "bg-[#dc2626] hover:bg-red-700 text-white" },
  { color: "yellow", label: "Yellow", cls: "bg-[#eab308] hover:bg-yellow-500 text-stone-950" },
  { color: "green", label: "Green", cls: "bg-[#16a34a] hover:bg-green-700 text-white" },
  { color: "blue", label: "Blue", cls: "bg-[#2563eb] hover:bg-blue-700 text-white" },
];

export function UnoGameTable({
  gameState,
  myPlayerId,
  roomCode,
  isHost,
  hostName,
  livePlayerCount,
  events,
  pendingAction,
  errorMessage,
  onPlayCard,
  onDrawCard,
  onAcceptDrawPenalty,
  onPassTurn,
  onChooseWildColor,
  onChooseSwapTarget,
  onChooseZeroDirection,
  onDrawRouletteCard,
  onCallUno,
  onCatchUno,
  onPlayAgain,
  onReturnToWaitingRoom,
  onLeaveRoom,
  onOpenHowToPlay,
}: UnoGameTableProps) {
  const [sortEnabled, setSortEnabled] = useState(true);
  const [pendingWildCardId, setPendingWildCardId] = useState<string | null>(null);
  const [showResultPopup, setShowResultPopup] = useState(true);
  const [showRouletteStrip, setShowRouletteStrip] = useState(false);
  const [inspectedPlayerId, setInspectedPlayerId] = useState<string | null>(null);
  const [cardLandKey, setCardLandKey] = useState(0);
  const [dirFlipKey, setDirFlipKey] = useState(0);
  const [stackShakeKey, setStackShakeKey] = useState(0);
  const [recentDrawnIds, setRecentDrawnIds] = useState<Set<string>>(new Set());
  const [swapPulseIds, setSwapPulseIds] = useState<Set<string>>(new Set());
  const [drawFlightPlayerId, setDrawFlightPlayerId] = useState<string | null>(null);
  const [drawFeedback, setDrawFeedback] = useState<string | null>(null);
  const [tableImpactSeq, setTableImpactSeq] = useState<number>(0);

  const drawPileRipple = useTapRipple();
  const nextFeltSeqRef = useRef<number>(0);
  const impactTimerRef = useRef<number | null>(null);
  const prevMeStatusRef = useRef<string | undefined>(undefined);
  const prevRouletteEventIdRef = useRef<number>(0);
  const prevTopDiscardRef = useRef<string>(`${gameState.topDiscard.id}:${gameState.discardCount}`);
  const prevDirectionRef = useRef<1 | -1>(gameState.direction);
  const prevPendingDrawRef = useRef<number>(gameState.pendingDrawCount);
  const prevHandIdsRef = useRef<Set<string>>(new Set(gameState.myHand.map((c) => c.id)));
  const lastProcessedEventRef = useRef<UnoGameEventPayload | null>(null);

  const triggerTableFeedback = useCallback(
    (highImpact: boolean, fireHaptic = true) => {
      if (typeof window === "undefined") return;
      const seq = ++nextFeltSeqRef.current;

      if (highImpact) {
        setTableImpactSeq(seq);
        if (impactTimerRef.current !== null) window.clearTimeout(impactTimerRef.current);
        impactTimerRef.current = window.setTimeout(() => {
          impactTimerRef.current = null;
          setTableImpactSeq((curr) => (curr === seq ? 0 : curr));
        }, 320);
        if (fireHaptic) haptics.impact();
      } else if (fireHaptic) {
        haptics.place();
      }
    },
    [],
  );

  useEffect(() => {
    return () => {
      if (impactTimerRef.current !== null) window.clearTimeout(impactTimerRef.current);
    };
  }, []);

  const me = useMemo(
    () => gameState.players.find((p) => p.playerId === myPlayerId),
    [gameState.players, myPlayerId]
  );

  const opponents = useMemo(
    () => gameState.players.filter((p) => p.playerId !== myPlayerId),
    [gameState.players, myPlayerId]
  );

  const tableSeats = useMemo(
    () => getRelativeTableSeats(gameState.players, myPlayerId),
    [gameState.players, myPlayerId]
  );

  const leftSeats = useMemo(
    () => tableSeats.filter((s) => s.rail === "left"),
    [tableSeats]
  );
  const topSeats = useMemo(
    () => tableSeats.filter((s) => s.rail === "top"),
    [tableSeats]
  );
  const rightSeats = useMemo(
    () => tableSeats.filter((s) => s.rail === "right"),
    [tableSeats]
  );

  const isCrowdedTable = gameState.players.length >= 7;

  const nextActivePlayerId = useMemo(
    () =>
      gameState.status === "in_progress"
        ? getNextActivePlayerId(
            gameState.players,
            gameState.activeActorId,
            gameState.direction
          )
        : null,
    [gameState.status, gameState.players, gameState.activeActorId, gameState.direction]
  );

  const activePlayerInfo = useMemo(
    () =>
      gameState.players.find((p) => p.playerId === gameState.activeActorId) ??
      null,
    [gameState.players, gameState.activeActorId]
  );

  const nextPlayerInfo = useMemo(
    () =>
      gameState.players.find((p) => p.playerId === nextActivePlayerId) ?? null,
    [gameState.players, nextActivePlayerId]
  );

  const isMyTurn =
    gameState.status === "in_progress" && gameState.activeActorId === myPlayerId;
  const isUpNext =
    gameState.status === "in_progress" &&
    !isMyTurn &&
    nextActivePlayerId === myPlayerId;
  const isEliminated = me?.status === "eliminated_mercy";

  // Trigger error haptic on Mercy elimination
  useEffect(() => {
    const curr = me?.status;
    if (prevMeStatusRef.current && prevMeStatusRef.current !== "eliminated_mercy" && curr === "eliminated_mercy") {
      haptics.error();
    }
    prevMeStatusRef.current = curr;
  }, [me?.status]);
  const isMatchEnded =
    gameState.status === "won" || gameState.status === "finished";

  const displayedHand = useMemo(
    () => (sortEnabled ? sortHand(gameState.myHand) : gameState.myHand),
    [gameState.myHand, sortEnabled]
  );

  const hasAnyPlayable = useMemo(
    () =>
      gameState.myHand.some((c) => isCardPlayable(c, gameState, myPlayerId)),
    [gameState, myPlayerId]
  );

  // Trigger 2.5s reveal banner when a roulette finishes with a resolved result
  useEffect(() => {
    const res = gameState.lastRouletteResult;
    if (res && res.eventId !== prevRouletteEventIdRef.current) {
      prevRouletteEventIdRef.current = res.eventId;
      setShowRouletteStrip(true);
      window.requestAnimationFrame(() => {
        triggerTableFeedback(true, true);
      });
      const timer = setTimeout(() => setShowRouletteStrip(false), 2550);
      return () => clearTimeout(timer);
    }
  }, [gameState.lastRouletteResult, triggerTableFeedback]);

  // Animate newly played top discard card with physical table kick & haptics
  useEffect(() => {
    const key = `${gameState.topDiscard.id}:${gameState.discardCount}`;
    if (key !== prevTopDiscardRef.current) {
      prevTopDiscardRef.current = key;
      setCardLandKey((k) => k + 1);
      const top = gameState.topDiscard;
      const isSpecialImpact =
        HIGH_IMPACT_KINDS.has(top.kind) ||
        (top.kind === "number" && (top.number === 0 || top.number === 7));
      window.requestAnimationFrame(() => {
        triggerTableFeedback(isSpecialImpact, true);
      });
    }
  }, [
    gameState.topDiscard,
    gameState.discardCount,
    triggerTableFeedback,
  ]);

  // Animate direction flip
  useEffect(() => {
    if (gameState.direction !== prevDirectionRef.current) {
      prevDirectionRef.current = gameState.direction;
      setDirFlipKey((k) => k + 1);
    }
  }, [gameState.direction]);

  // Animate penalty stack increase
  useEffect(() => {
    if (gameState.pendingDrawCount > prevPendingDrawRef.current) {
      setStackShakeKey((k) => k + 1);
    }
    prevPendingDrawRef.current = gameState.pendingDrawCount;
  }, [gameState.pendingDrawCount]);

  // Pop-in newly added cards in local hand
  useEffect(() => {
    const currentIds = new Set(gameState.myHand.map((c) => c.id));
    const added = new Set<string>();
    for (const id of currentIds) {
      if (!prevHandIdsRef.current.has(id)) {
        added.add(id);
      }
    }
    prevHandIdsRef.current = currentIds;
    if (added.size > 0 && added.size <= 10) {
      let timer: ReturnType<typeof setTimeout> | null = null;
      const rafId = window.requestAnimationFrame(() => {
        setRecentDrawnIds(added);
        timer = setTimeout(() => setRecentDrawnIds(new Set()), 360);
      });
      return () => {
        window.cancelAnimationFrame(rafId);
        if (timer) clearTimeout(timer);
      };
    }
  }, [gameState.myHand]);

  // React to newly arrived server events (rotations, swaps, 1-by-1 draws)
  useEffect(() => {
    if (events.length === 0) {
      lastProcessedEventRef.current = null;
      return;
    }
    const lastSeenIdx = lastProcessedEventRef.current
      ? events.lastIndexOf(lastProcessedEventRef.current)
      : -1;
    const fresh = events.slice(lastSeenIdx + 1);
    if (fresh.length === 0) return;
    lastProcessedEventRef.current = events[events.length - 1];

    const timers: ReturnType<typeof setTimeout>[] = [];

    for (const ev of fresh) {
      if (ev.type === "hands_rotated") {
        window.requestAnimationFrame(() => {
          triggerTableFeedback(true, true);
        });
        setSwapPulseIds(
          new Set(
            gameState.players
              .filter((p) => p.status === "active")
              .map((p) => p.playerId)
          )
        );
        timers.push(
          setTimeout(() => {
            setSwapPulseIds(new Set());
          }, 560)
        );
      } else if (ev.type === "hands_swapped") {
        window.requestAnimationFrame(() => {
          triggerTableFeedback(true, true);
        });
        const ids = new Set<string>();
        if (ev.playerId) ids.add(ev.playerId);
        if (ev.targetPlayerId) ids.add(ev.targetPlayerId);
        setSwapPulseIds(ids);
        timers.push(setTimeout(() => setSwapPulseIds(new Set()), 560));
      } else if (
        ev.type === "cards_drawn" ||
        ev.type === "draw_penalty_accepted" ||
        ev.type === "roulette_card_drawn"
      ) {
        if (ev.playerId) {
          setDrawFlightPlayerId(ev.playerId);
          timers.push(setTimeout(() => setDrawFlightPlayerId(null), 320));
        }
        if (
          ev.type === "cards_drawn" &&
          ev.playerId === myPlayerId &&
          gameState.settings.drawUntilPlayable
        ) {
          if (ev.drawnPlayable) {
            setDrawFeedback("Drew a playable card!");
          } else if ((ev.count ?? 0) > 0) {
            setDrawFeedback("Not playable — draw 1 more!");
          }
          timers.push(setTimeout(() => setDrawFeedback(null), 1900));
        }
      } else if (ev.type === "card_played") {
        setDrawFeedback(null);
      }
    }

    return () => {
      for (const t of timers) clearTimeout(t);
    };
  }, [events, gameState.players, gameState.settings.drawUntilPlayable, myPlayerId, triggerTableFeedback]);

  useEffect(() => {
    if (isMatchEnded) {
      const rafId = window.requestAnimationFrame(() => {
        setShowResultPopup(true);
      });
      return () => window.cancelAnimationFrame(rafId);
    } else if (gameState.moveCount === 0) {
      if (!gameState.lastRouletteResult) {
        prevRouletteEventIdRef.current = 0;
      }
      lastProcessedEventRef.current = null;
      const rafId = window.requestAnimationFrame(() => {
        setPendingWildCardId(null);
        setDrawFeedback(null);
        setInspectedPlayerId(null);
        setShowRouletteStrip(false);
      });
      return () => window.cancelAnimationFrame(rafId);
    }
  }, [isMatchEnded, gameState.moveCount, gameState.lastRouletteResult]);

  const latestToast = useMemo(() => {
    for (let i = events.length - 1; i >= 0; i--) {
      const msg = formatUnoEvent(events[i], gameState.players);
      if (msg) return msg;
    }
    return null;
  }, [events, gameState.players]);

  const handleCardClick = (card: UnoCardModel) => {
    if (pendingAction || !isCardPlayable(card, gameState, myPlayerId)) return;

    const needsColorChoice =
      card.kind === "wild_reverse_draw4" ||
      card.kind === "wild_color_roulette" ||
      card.kind === "wild_draw6" ||
      card.kind === "wild_draw10";

    if (needsColorChoice && gameState.myHand.length > 1) {
      soundManager.play("buttonClick");
      setPendingWildCardId(card.id);
      return;
    }

    soundManager.play("checkersSlide");
    onPlayCard(card.id);
  };

  const handleWildColorSelected = (color: UnoCardColor) => {
    soundManager.play("checkersSlide");
    if (gameState.phase === "choosing_wild_color") {
      onChooseWildColor(color);
      setPendingWildCardId(null);
      return;
    }
    if (pendingWildCardId) {
      const cardId = pendingWildCardId;
      setPendingWildCardId(null);
      onPlayCard(cardId, color);
    }
  };

  const activeColorBadge = COLOR_BADGE[gameState.activeColor];
  const mercyDanger =
    gameState.myHand.length >= Math.max(1, gameState.settings.mercyLimit - 5);

  const canCallUno =
    me?.status === "active" &&
    !me.unoCalled &&
    ((isMyTurn && gameState.myHand.length === 2 && hasAnyPlayable) ||
      gameState.myHand.length === 1);

  const pendingWildCard = useMemo(
    () =>
      pendingWildCardId
        ? gameState.myHand.find((c) => c.id === pendingWildCardId) ?? null
        : null,
    [gameState.myHand, pendingWildCardId]
  );

  const showWildPicker =
    !pendingAction &&
    ((isMyTurn && gameState.phase === "choosing_wild_color") ||
      pendingWildCardId !== null);

  const isRouletteWildPick =
    pendingWildCard?.kind === "wild_color_roulette" ||
    gameState.pendingWildCardKind === "wild_color_roulette";

  const showSwapPicker =
    !pendingAction && isMyTurn && gameState.phase === "choosing_swap_target";

  const showZeroDirPicker =
    !pendingAction &&
    isMyTurn &&
    gameState.phase === "choosing_zero_direction";

  const isDrawingRoulette =
    gameState.status === "in_progress" && gameState.phase === "drawing_roulette";
  const isMyRouletteDraw = isDrawingRoulette && isMyTurn;
  const rouletteTargetBadge = gameState.rouletteTargetColor
    ? COLOR_BADGE[gameState.rouletteTargetColor]
    : null;

  const swapCandidates = useMemo(
    () =>
      opponents
        .filter((p) => p.status === "active")
        .sort((a, b) => a.cardCount - b.cardCount),
    [opponents]
  );

  const renderSeat = (seat: (typeof tableSeats)[number]) => {
    const pid = seat.player.playerId;
    return (
      <div key={pid} onClick={(e) => e.stopPropagation()}>
        <UnoTableSeat
          player={seat.player}
          position={seat.position}
          activeColor={gameState.activeColor}
          isTurn={
            gameState.status === "in_progress" &&
            gameState.activeActorId === pid
          }
          isNext={
            gameState.status === "in_progress" &&
            nextActivePlayerId === pid
          }
          direction={gameState.direction}
          mercyLimit={gameState.settings.mercyLimit}
          turnDeadlineAt={gameState.turnDeadlineAt}
          totalTimeoutMs={gameState.settings.turnTimeoutMs}
          pendingAction={pendingAction}
          canCatch={!isEliminated && !isMatchEnded}
          onCatchUno={onCatchUno}
          compact={isCrowdedTable}
          inspecting={inspectedPlayerId === pid}
          onInspectToggle={() =>
            setInspectedPlayerId((prev) => (prev === pid ? null : pid))
          }
          animateSwapPulse={swapPulseIds.has(pid)}
          animateDrawBack={drawFlightPlayerId === pid}
        />
      </div>
    );
  };

  const hasTopRow = topSeats.length > 0;
  const hasSideRow = leftSeats.length > 0 || rightSeats.length > 0;

  const canClickDrawPile =
    !pendingAction &&
    isMyTurn &&
    ((gameState.phase === "playing" &&
      gameState.pendingDrawCount === 0 &&
      !gameState.hasDrawnThisTurn) ||
      gameState.phase === "drawing_roulette");

  return (
    <div className="relative w-full h-full flex flex-col justify-between overflow-hidden touch-none select-none bg-[#f7f6f2] px-2 sm:px-4 py-1.5 sm:py-2">
      {/* 1. Compact Header Bar: Mode Badge, Live Toast & Utility Controls */}
      <div className="w-full max-w-4xl mx-auto flex items-center justify-between gap-2 shrink-0 min-h-[32px]">
        <div className="flex items-center gap-1.5 min-w-0">
          {gameState.settings.endOnFirstMercyLoss && (
            <span className="shrink-0 px-2 py-0.5 rounded-full bg-rose-100 border border-rose-200 text-rose-800 text-[10px] font-bold whitespace-nowrap">
              One Loser · {gameState.settings.mercyLimit} Max
            </span>
          )}
          {latestToast && (
            <div className="px-2.5 py-0.5 rounded-full bg-white border border-[#e6e3dc] shadow-2xs text-[11px] font-semibold text-[#1c1917] truncate">
              {latestToast}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <TactileSurface
            as="button"
            type="button"
            onClick={() => {
              soundManager.play("buttonClick");
              onOpenHowToPlay();
            }}
            className="tactile-btn w-7 h-7 sm:w-8 sm:h-8 rounded-xl bg-white hover:bg-[#eeece6] border border-[#e6e3dc] text-xs font-bold text-[#1c1917] cursor-pointer flex items-center justify-center"
            title="How to Play"
          >
            <span className="relative z-10">?</span>
          </TactileSurface>
          <TactileSurface
            as="button"
            type="button"
            onClick={() => {
              soundManager.play("buttonClick");
              onLeaveRoom();
            }}
            className="tactile-btn px-2.5 h-7 sm:h-8 rounded-xl bg-white hover:bg-rose-50 hover:text-rose-700 border border-[#e6e3dc] text-xs font-semibold text-[#6b665f] cursor-pointer flex items-center justify-center"
          >
            <span className="relative z-10">Leave</span>
          </TactileSurface>
        </div>
      </div>

      {/* 2. Visual Seated Card Table Arena */}
      <div
        onClick={() => inspectedPlayerId && setInspectedPlayerId(null)}
        style={
          tableImpactSeq > 0
            ? ({
                "--board-kick-x": "0px",
                "--board-kick-y": "2.5px",
              } as CSSProperties)
            : undefined
        }
        className={`relative flex-1 min-h-0 w-full max-w-4xl mx-auto my-1 flex flex-col justify-between rounded-[32px] sm:rounded-[52px] bg-[#efede6] border-2 border-[#dfd9cd] shadow-inner px-1.5 sm:px-4 py-2 sm:py-3 overflow-hidden ${
          tableImpactSeq > 0
            ? tableImpactSeq % 2 === 0
              ? "ttt-board-kick-a"
              : "ttt-board-kick-b"
            : ""
        }`}
      >
        <div
          className="pointer-events-none absolute inset-3 sm:inset-4 rounded-[26px] sm:rounded-[42px] border border-[#e2ddd1]"
          aria-hidden="true"
        />

        {/* Mobile 7–12 Player Turn Spotlight Strip */}
        {isCrowdedTable && gameState.status === "in_progress" && activePlayerInfo && (
          <div className="sm:hidden relative z-10 w-full flex items-center justify-center px-1 pb-1 shrink-0">
            <div className="px-2.5 py-0.5 rounded-full bg-white/95 border border-[#dfd9cd] shadow-2xs text-[10px] font-bold text-[#1c1917] flex items-center gap-1.5 truncate max-w-full">
              <span className="truncate">
                Now:{" "}
                <strong className="font-black">
                  {activePlayerInfo.displayName || `Seat ${activePlayerInfo.seat + 1}`}
                </strong>{" "}
                ({activePlayerInfo.cardCount})
              </span>
              <span className="text-amber-700 font-black">
                {gameState.direction === 1 ? "↻" : "↺"}
              </span>
              {nextPlayerInfo && (
                <span className="text-[#6b665f] truncate">
                  Next:{" "}
                  <strong className="text-[#1c1917]">
                    {nextPlayerInfo.displayName || `Seat ${nextPlayerInfo.seat + 1}`}
                  </strong>{" "}
                  ({nextPlayerInfo.cardCount})
                </span>
              )}
            </div>
          </div>
        )}

        {/* Top Perimeter Seats */}
        {hasTopRow && (
          <div
            className={`relative z-10 w-full flex items-start justify-center shrink-0 pt-1 ${
              isCrowdedTable
                ? "flex-wrap sm:flex-nowrap gap-1 sm:gap-2.5 lg:gap-4"
                : "gap-2 sm:gap-8"
            }`}
          >
            {topSeats.map((seat) => renderSeat(seat))}
          </div>
        )}

        {/* Middle Row: Left Rail + Center Draw/Discard + Right Rail */}
        <div className="relative z-10 flex-1 min-h-0 flex items-center justify-between gap-1 sm:gap-4 my-1">
          {hasSideRow && (
            <div
              className={`shrink-0 flex flex-col-reverse justify-center ${
                isCrowdedTable ? "gap-1 sm:gap-2" : "gap-2"
              }`}
            >
              {leftSeats.map((seat) => renderSeat(seat))}
            </div>
          )}

          {/* Center Piles + Direction Track */}
          <div className="flex-1 min-w-0 flex flex-col items-center justify-center gap-1.5">
            {gameState.pendingDrawCount > 0 && (
              <div
                key={`stack-${stackShakeKey}`}
                className="uno-stack-shake px-2.5 sm:px-3.5 py-1 rounded-xl bg-rose-600 text-white shadow-md flex items-center gap-2 max-w-full"
              >
                <span className="text-[11px] sm:text-xs font-black tracking-tight truncate">
                  STACK +{gameState.pendingDrawCount} (+{gameState.pendingDrawMinValue}+)
                </span>
                {isMyTurn && gameState.phase === "playing" && (
                  <TactileSurface
                    as="button"
                    type="button"
                    hapticCue="none"
                    disabled={pendingAction}
                    onClick={() => {
                      haptics.impact();
                      soundManager.play("dropBall");
                      onAcceptDrawPenalty();
                    }}
                    className="px-2 py-0.5 rounded-lg bg-white text-rose-700 text-[10px] sm:text-[11px] font-black hover:bg-rose-50 cursor-pointer shrink-0"
                  >
                    <span className="relative z-10">Take +{gameState.pendingDrawCount}</span>
                  </TactileSurface>
                )}
              </div>
            )}

            {/* Interactive Wild Color Roulette Banner */}
            {isDrawingRoulette && rouletteTargetBadge && (
              <div className="px-2.5 sm:px-3.5 py-1 rounded-xl bg-[#1c1917] text-white shadow-md flex items-center gap-2 max-w-full">
                {isMyRouletteDraw ? (
                  <>
                    <span className="text-[10px] sm:text-xs font-bold truncate">
                      ROULETTE: Tap Draw until{" "}
                      <strong className="underline">{rouletteTargetBadge.label}</strong>{" "}
                      ({gameState.rouletteDrawCount})
                    </span>
                    <TactileSurface
                      as="button"
                      type="button"
                      disabled={pendingAction}
                      rippleColor="rgba(255, 255, 255, 0.28)"
                      onClick={() => {
                        soundManager.play("dropBall");
                        onDrawRouletteCard();
                      }}
                      className={`px-2 py-0.5 rounded-lg text-[10px] sm:text-[11px] font-black cursor-pointer shrink-0 ring-2 ring-white/70 animate-pulse ${rouletteTargetBadge.bg} ${rouletteTargetBadge.text}`}
                    >
                      <span className="relative z-10">Draw Card</span>
                    </TactileSurface>
                  </>
                ) : (
                  <span className="text-[10px] sm:text-xs font-semibold truncate">
                    Roulette:{" "}
                    <strong>
                      {activePlayerInfo?.displayName || "Opponent"}
                    </strong>{" "}
                    drawing for {rouletteTargetBadge.label} ({gameState.rouletteDrawCount}{" "}
                    drawn)
                  </span>
                )}
              </div>
            )}

            <div
              className={`relative flex items-center justify-center gap-3 sm:gap-7 px-3 sm:px-6 py-2.5 sm:py-3.5 rounded-3xl bg-white/85 border-2 shadow-xs ${activeColorBadge.border}`}
            >
              {/* Direction Track Pill */}
              <div
                className={`absolute -top-3 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-full border text-[9px] sm:text-[10px] font-bold flex items-center gap-1 shadow-2xs whitespace-nowrap bg-white ${activeColorBadge.border} text-[#1c1917]`}
              >
                <span
                  key={`dir-${dirFlipKey}`}
                  style={
                    {
                      "--uno-flip-deg":
                        gameState.direction === 1 ? "90deg" : "-90deg",
                    } as CSSProperties
                  }
                  className={`inline-flex items-center gap-1 uno-dir-flip ${
                    gameState.direction === 1 ? "text-emerald-700" : "text-amber-700"
                  }`}
                >
                  {gameState.direction === 1
                    ? "↻ Clockwise"
                    : "↺ Counter-Clockwise"}
                </span>
              </div>

              {/* Draw Pile */}
              <div className="relative flex flex-col items-center gap-1">
                {drawFlightPlayerId && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute top-2 left-3 w-5 h-7 rounded bg-[#1c1917] border border-white shadow uno-draw-flight z-20"
                  />
                )}
                <button
                  type="button"
                  disabled={!canClickDrawPile}
                  onPointerDown={(e) => {
                    if (canClickDrawPile) {
                      drawPileRipple.spawnRipple(e);
                      haptics.tap();
                    }
                  }}
                  onClick={() => {
                    soundManager.play("dropBall");
                    if (gameState.phase === "drawing_roulette") {
                      onDrawRouletteCard();
                    } else {
                      onDrawCard();
                    }
                  }}
                  className={`relative rounded-xl transition-transform ${
                    canClickDrawPile
                      ? `cursor-pointer sm:hover:scale-105 active:scale-95 ${
                          isMyRouletteDraw
                            ? "ring-4 ring-rose-500 animate-pulse"
                            : !hasAnyPlayable
                            ? "ring-3 ring-amber-400 animate-pulse"
                            : ""
                        }`
                      : "opacity-85 cursor-default"
                  }`}
                  aria-label={isMyRouletteDraw ? "Draw Roulette Card" : "Draw Card"}
                >
                  <span className="pointer-events-none absolute inset-0 overflow-hidden rounded-xl z-10">
                    <TapRippleLayer
                      ripples={drawPileRipple.ripples}
                      onRemove={drawPileRipple.removeRipple}
                      color="rgba(255, 255, 255, 0.25)"
                    />
                  </span>
                  <UnoCard faceDown size="md" />
                  <span className="absolute -bottom-1.5 -right-1.5 px-1.5 py-0.5 rounded-full bg-[#1c1917] text-white font-mono text-[9px] sm:text-[10px] font-bold border border-white shadow z-20">
                    {gameState.drawPileCount}
                  </span>
                </button>
                <span className="text-[9px] sm:text-[10px] font-semibold text-[#6b665f]">
                  {isMyRouletteDraw ? "Tap Roulette" : "Draw"}
                </span>
              </div>

              {/* Discard Pile */}
              <div className="flex flex-col items-center gap-1">
                <div
                  key={`land-${cardLandKey}`}
                  className={cardLandKey > 0 ? "uno-card-land" : ""}
                >
                  <UnoCard card={gameState.topDiscard} size="md" />
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full text-[9px] sm:text-[10px] font-bold ring-2 ${activeColorBadge.bg} ${activeColorBadge.text} ${activeColorBadge.ring}`}
                >
                  {activeColorBadge.label}
                </span>
              </div>
            </div>

            {showRouletteStrip && gameState.lastRouletteResult && (
              <div className="uno-roulette-reveal flex items-center gap-2 px-3 py-1 rounded-xl bg-white border border-[#e6e3dc] shadow-md max-w-full">
                <span className="text-[10px] font-bold text-[#1c1917] truncate">
                  Roulette Hit · {gameState.lastRouletteResult.victimName} drew{" "}
                  {gameState.lastRouletteResult.totalDrawn}:
                </span>
                {gameState.lastRouletteResult.finalCard ? (
                  <UnoCard
                    card={gameState.lastRouletteResult.finalCard}
                    size="xs"
                  />
                ) : (
                  <span className="text-[10px] font-semibold text-[#6b665f]">
                    {COLOR_BADGE[gameState.lastRouletteResult.targetColor].label}
                  </span>
                )}
              </div>
            )}

            {errorMessage && (
              <div className="px-2.5 py-0.5 rounded-lg bg-rose-50 border border-rose-200 text-[10px] font-semibold text-rose-700 max-w-full truncate">
                {errorMessage}
              </div>
            )}
          </div>

          {hasSideRow && (
            <div
              className={`shrink-0 flex flex-col justify-center ${
                isCrowdedTable ? "gap-1 sm:gap-2" : "gap-2"
              }`}
            >
              {rightSeats.map((seat) => renderSeat(seat))}
            </div>
          )}
        </div>

        {/* Bottom Rim Indicator: YOUR TURN or YOU'RE UP NEXT */}
        <div className="relative z-10 flex items-center justify-center min-h-[20px] shrink-0">
          {isMyTurn ? (
            <span className="px-3 py-0.5 rounded-full bg-[#1c1917] text-white text-[10px] font-black uppercase tracking-wider shadow-xs">
              YOUR TURN
            </span>
          ) : isUpNext ? (
            <span className="px-3 py-0.5 rounded-full bg-amber-300 border border-amber-400 text-stone-950 text-[10px] font-black uppercase tracking-wider shadow-xs">
              YOU&apos;RE UP NEXT {gameState.direction === 1 ? "↻" : "↺"}
            </span>
          ) : null}
        </div>
      </div>

      {/* 3. Bottom Player Hand Tray & Controls */}
      <div className="w-full max-w-4xl mx-auto flex flex-col gap-1 shrink-0">
        {isMyTurn && (
          <div className="px-1">
            <UnoTurnTimer
              turnDeadlineAt={gameState.turnDeadlineAt}
              totalTimeoutMs={gameState.settings.turnTimeoutMs}
              isMyTurn={isMyTurn}
            />
          </div>
        )}

        <div className="flex items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-1.5">
            <span
              className={`px-2.5 py-1 rounded-lg font-mono text-xs font-bold border ${
                mercyDanger
                  ? "bg-rose-600 text-white border-rose-700 animate-pulse"
                  : "bg-white text-[#1c1917] border-[#e6e3dc]"
              }`}
            >
              {gameState.myHand.length} / {gameState.settings.mercyLimit} Cards
            </span>

            <TactileSurface
              as="button"
              type="button"
              rippleColor={sortEnabled ? "rgba(255, 255, 255, 0.22)" : "rgba(28, 25, 23, 0.14)"}
              onClick={() => {
                soundManager.play("buttonClick");
                setSortEnabled((s) => !s);
              }}
              className={`tactile-btn px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer ${
                sortEnabled
                  ? "bg-[#1c1917] text-white border-[#1c1917]"
                  : "bg-white text-[#6b665f] border-[#e6e3dc]"
              }`}
            >
              <span className="relative z-10">Sort</span>
            </TactileSurface>
          </div>

          <div className="flex items-center gap-1.5">
            {drawFeedback && isMyTurn && (
              <span className="hidden sm:inline-block px-2 py-0.5 rounded-md bg-amber-100 border border-amber-300 text-amber-900 text-[10px] font-bold">
                {drawFeedback}
              </span>
            )}
            {canCallUno && (
              <TactileSurface
                as="button"
                type="button"
                disabled={pendingAction}
                hapticCue="none"
                rippleColor="rgba(255, 255, 255, 0.35)"
                onClick={() => {
                  haptics.impact();
                  soundManager.play("victory");
                  onCallUno();
                }}
                className="tactile-btn px-3.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-stone-950 text-xs font-black tracking-wide animate-bounce cursor-pointer"
              >
                <span className="relative z-10">UNO!</span>
              </TactileSurface>
            )}

            {isMyTurn && gameState.phase === "playing" && (
              <>
                {gameState.pendingDrawCount > 0 ? (
                  <TactileSurface
                    as="button"
                    type="button"
                    disabled={pendingAction}
                    hapticCue="none"
                    rippleColor="rgba(255, 255, 255, 0.25)"
                    onClick={() => {
                      haptics.impact();
                      soundManager.play("dropBall");
                      onAcceptDrawPenalty();
                    }}
                    className="tactile-btn px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                  >
                    <span className="relative z-10">Take +{gameState.pendingDrawCount}</span>
                  </TactileSurface>
                ) : gameState.hasDrawnThisTurn ? (
                  <TactileSurface
                    as="button"
                    type="button"
                    disabled={pendingAction}
                    rippleColor="rgba(255, 255, 255, 0.22)"
                    onClick={() => {
                      soundManager.play("buttonClick");
                      onPassTurn();
                    }}
                    className="tactile-btn px-3 py-1 rounded-lg bg-[#1c1917] hover:bg-[#322f2c] text-white text-xs font-bold cursor-pointer"
                  >
                    <span className="relative z-10">Pass Turn</span>
                  </TactileSurface>
                ) : (
                  <TactileSurface
                    as="button"
                    type="button"
                    disabled={pendingAction}
                    onClick={() => {
                      soundManager.play("dropBall");
                      onDrawCard();
                    }}
                    className="tactile-btn px-3 py-1 rounded-lg bg-white hover:bg-[#eeece6] border border-[#e6e3dc] text-[#1c1917] text-xs font-bold cursor-pointer"
                  >
                    <span className="relative z-10">Draw</span>
                  </TactileSurface>
                )}
              </>
            )}

            {!isMyTurn && gameState.status === "in_progress" && !isEliminated && (
              <span className="px-2.5 py-1 rounded-lg bg-white border border-[#e6e3dc] text-[11px] font-semibold text-[#6b665f]">
                {isUpNext ? "Get Ready" : "Waiting..."}
              </span>
            )}
          </div>
        </div>

        <div className="w-full overflow-x-auto touch-pan-x pt-3 pb-1 px-2">
          <div className="flex items-end justify-start sm:justify-center min-w-max mx-auto">
            {displayedHand.map((card, idx) => {
              const playable =
                !pendingAction && isCardPlayable(card, gameState, myPlayerId);
              const isNewDraw = recentDrawnIds.has(card.id);
              return (
                <div
                  key={card.id}
                  style={{ marginLeft: idx === 0 ? 0 : "-14px" }}
                  className={`transition-transform duration-150 hover:z-20 ${
                    isNewDraw ? "uno-card-pop" : ""
                  }`}
                >
                  <UnoCard
                    card={card}
                    size="md"
                    playable={playable}
                    disabled={!playable}
                    onClick={() => handleCardClick(card)}
                  />
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Sub-Phase Modal 1: Wild Color Picker */}
      {showWildPicker && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/45 backdrop-blur-md p-4">
          <div className="modal-spring-in w-full max-w-xs rounded-2xl bg-white/95 backdrop-blur-md border border-[#e6e3dc] shadow-xl p-5 flex flex-col gap-3 text-center">
            <h3 className="text-base font-bold text-[#1c1917]">
              {isRouletteWildPick ? "Wild Color Roulette!" : "Choose Active Color"}
            </h3>
            {isRouletteWildPick && (
              <p className="text-xs text-[#6b665f]">
                Pick a target color — the next player must draw 1-by-1 until
                hitting a non-Wild card of that color!
              </p>
            )}
            <div className="grid grid-cols-2 gap-2.5">
              {WILD_COLORS.map((opt) => (
                <TactileSurface
                  as="button"
                  key={opt.color}
                  type="button"
                  rippleColor="rgba(255, 255, 255, 0.3)"
                  onClick={() => handleWildColorSelected(opt.color)}
                  className={`tactile-btn py-3 rounded-xl font-bold text-sm cursor-pointer ${opt.cls}`}
                >
                  <span className="relative z-10">{opt.label}</span>
                </TactileSurface>
              ))}
            </div>
            {pendingWildCardId && gameState.phase === "playing" && (
              <button
                type="button"
                onClick={() => {
                  haptics.tap();
                  setPendingWildCardId(null);
                }}
                className="text-xs font-semibold text-[#6b665f] hover:text-[#1c1917] pt-1 cursor-pointer"
              >
                Cancel
              </button>
            )}
          </div>
        </div>
      )}

      {/* Sub-Phase Modal 2: 7-Swap Target Picker */}
      {showSwapPicker && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/45 backdrop-blur-md p-4">
          <div className="modal-spring-in w-full max-w-xs rounded-2xl bg-white/95 backdrop-blur-md border border-[#e6e3dc] shadow-xl p-5 flex flex-col gap-3">
            <div className="text-center">
              <h3 className="text-base font-bold text-[#1c1917]">
                7 Played — Swap Hands!
              </h3>
              <p className="text-xs text-[#6b665f]">
                Pick a player to trade your entire hand with:
              </p>
            </div>
            <div className="flex flex-col gap-2">
              {swapCandidates.map((cand) => (
                <TactileSurface
                  as="button"
                  key={cand.playerId}
                  type="button"
                  onClick={() => {
                    soundManager.play("checkersSlide");
                    onChooseSwapTarget(cand.playerId);
                  }}
                  className="tactile-btn flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[#f7f6f2] hover:bg-[#eeece6] border border-[#e6e3dc] text-sm font-semibold text-[#1c1917] cursor-pointer"
                >
                  <span className="relative z-10">{cand.displayName || `Seat ${cand.seat + 1}`}</span>
                  <span className="relative z-10 px-2 py-0.5 rounded-md bg-white border border-[#e6e3dc] font-mono text-xs font-bold">
                    {cand.cardCount} cards
                  </span>
                </TactileSurface>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Sub-Phase Modal 3: 0-Pass Hand Rotation Direction Picker */}
      {showZeroDirPicker && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/45 backdrop-blur-md p-4">
          <div className="modal-spring-in w-full max-w-xs rounded-2xl bg-white/95 backdrop-blur-md border border-[#e6e3dc] shadow-xl p-5 flex flex-col gap-3 text-center">
            <h3 className="text-base font-bold text-[#1c1917]">
              0 Played — Pass Hands!
            </h3>
            <p className="text-xs text-[#6b665f]">
              Choose which way EVERY active player rotates their hand:
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <TactileSurface
                as="button"
                type="button"
                rippleColor="rgba(255, 255, 255, 0.28)"
                onClick={() => {
                  soundManager.play("checkersSlide");
                  onChooseZeroDirection(1);
                }}
                className="tactile-btn py-3 px-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs cursor-pointer flex flex-col items-center gap-0.5"
              >
                <span className="relative z-10 text-lg leading-none">↻</span>
                <span className="relative z-10">Clockwise</span>
              </TactileSurface>
              <TactileSurface
                as="button"
                type="button"
                rippleColor="rgba(255, 255, 255, 0.28)"
                onClick={() => {
                  soundManager.play("checkersSlide");
                  onChooseZeroDirection(-1);
                }}
                className="tactile-btn py-3 px-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-stone-950 font-bold text-xs cursor-pointer flex flex-col items-center gap-0.5"
              >
                <span className="relative z-10 text-lg leading-none">↺</span>
                <span className="relative z-10">Counter-CW</span>
              </TactileSurface>
            </div>
          </div>
        </div>
      )}

      {/* Mercy-Eliminated Spectator Banner */}
      {isEliminated && gameState.status === "in_progress" && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-30 px-4 py-2.5 rounded-2xl bg-[#1c1917] text-white shadow-lg flex items-center gap-3">
          <span className="text-xs font-bold">
            Mercy Rule! You were eliminated ({gameState.settings.mercyLimit}+ cards).
            Spectating...
          </span>
          <button
            type="button"
            onClick={onLeaveRoom}
            className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-[11px] font-bold cursor-pointer"
          >
            Leave Room
          </button>
        </div>
      )}

      {/* Match Over Floating Action Bar (when popup dismissed to inspect cards) */}
      {isMatchEnded && !showResultPopup && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-30 px-3 py-2 rounded-2xl bg-[#1c1917] text-white shadow-xl flex items-center gap-2 border border-stone-700">
          <span className="text-xs font-bold px-1">Match Over</span>
          {isHost && (
            <button
              type="button"
              onClick={() => {
                soundManager.play("buttonClick");
                onPlayAgain();
              }}
              className="px-3 py-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-xs font-bold cursor-pointer"
            >
              Play Again
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              soundManager.play("buttonClick");
              setShowResultPopup(true);
            }}
            className="px-3 py-1 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-semibold cursor-pointer"
          >
            Results
          </button>
        </div>
      )}

      {/* Match Over / One Loser Result Modal */}
      {isMatchEnded && showResultPopup && (
        <UnoResultModal
          gameState={gameState}
          myPlayerId={myPlayerId}
          roomCode={roomCode}
          isHost={isHost}
          hostName={hostName}
          livePlayerCount={livePlayerCount}
          onPlayAgain={onPlayAgain}
          onReturnToWaitingRoom={onReturnToWaitingRoom}
          onLeaveRoom={onLeaveRoom}
          onClose={() => setShowResultPopup(false)}
        />
      )}
    </div>
  );
}
