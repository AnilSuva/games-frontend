"use client";

import type React from "react";
import { useCallback, useEffect, useRef } from "react";
import { TactileSurface } from "@/components/game-ui/tactile/TactileSurface";
import { soundManager } from "@/platform/audio";
import { haptics } from "@/platform/haptics/haptics";
import type { MiniGolfPlayer } from "../game/types";
import {
  type AimStep,
  clampPowerRatio,
  computePowerRatioFromTrack,
  getPowerThresholdIndex,
  MAX_POWER_RATIO,
} from "../logic/aimControls";

export interface MiniGolfControlDockProps {
  canControl: boolean;
  aimStep: AimStep;
  powerRatio: number;
  activeTurn: MiniGolfPlayer | null;
  statusText: string;
  disabled?: boolean;
  onNudgeAngle: (deltaDeg: number) => void;
  onLockAim: () => void;
  onUnlockAim: () => void;
  onPowerChange: (nextPower: number) => void;
  onShoot: () => void;
}

export function MiniGolfControlDock({
  canControl,
  aimStep,
  powerRatio,
  activeTurn,
  statusText,
  disabled = false,
  onNudgeAngle,
  onLockAim,
  onUnlockAim,
  onPowerChange,
  onShoot,
}: MiniGolfControlDockProps) {
  const isOrange = activeTurn !== "blue";
  const accentBgClass = isOrange
    ? "bg-[#e0530a] hover:bg-[#c94707] active:bg-[#b53d05]"
    : "bg-[#2563eb] hover:bg-[#1d4ed8] active:bg-[#1e40af]";
  const accentDotClass = isOrange ? "bg-[#e0530a]" : "bg-[#2563eb]";
  const accentRingClass = isOrange
    ? "focus-visible:ring-[#e0530a]"
    : "focus-visible:ring-[#2563eb]";

  const clampedPower = clampPowerRatio(powerRatio);
  const powerPct = Math.round(clampedPower * 100);
  const isMaxPower = clampedPower >= 0.995;

  // Continuous press-and-hold timers for fine-tune angle buttons
  const holdDelayTimerRef = useRef<number | null>(null);
  const holdIntervalTimerRef = useRef<number | null>(null);
  const pointerActivatedNudgeRef = useRef(false);
  const onNudgeAngleRef = useRef(onNudgeAngle);
  useEffect(() => {
    onNudgeAngleRef.current = onNudgeAngle;
  }, [onNudgeAngle]);

  const clearHoldTimers = useCallback(() => {
    if (holdDelayTimerRef.current !== null) {
      window.clearTimeout(holdDelayTimerRef.current);
      holdDelayTimerRef.current = null;
    }
    if (holdIntervalTimerRef.current !== null) {
      window.clearInterval(holdIntervalTimerRef.current);
      holdIntervalTimerRef.current = null;
    }
  }, []);

  // Horizontal power track pointer tracking
  const trackRef = useRef<HTMLDivElement | null>(null);
  const activeTrackPointerIdRef = useRef<number | null>(null);
  const lastThresholdRef = useRef<number>(getPowerThresholdIndex(clampedPower));

  useEffect(() => {
    lastThresholdRef.current = getPowerThresholdIndex(clampedPower);
  }, [clampedPower]);

  // Cancel timers & active track drag cleanly if control leaves, step flips, or component unmounts
  useEffect(() => {
    if (!canControl || disabled || aimStep !== "aiming") {
      clearHoldTimers();
    }
    if (!canControl || disabled || aimStep !== "power") {
      activeTrackPointerIdRef.current = null;
    }
  }, [canControl, disabled, aimStep, clearHoldTimers]);

  useEffect(() => {
    return () => {
      clearHoldTimers();
      activeTrackPointerIdRef.current = null;
    };
  }, [clearHoldTimers]);

  const handleNudgePointerDown = useCallback(
    (deltaDeg: number) => (event: React.PointerEvent<HTMLButtonElement>) => {
      if (!canControl || disabled || aimStep !== "aiming") return;
      if (event.pointerType === "mouse" && event.button !== 0) return;

      event.preventDefault();
      pointerActivatedNudgeRef.current = true;
      clearHoldTimers();

      // Immediate 1-degree fine tap
      onNudgeAngleRef.current(deltaDeg);

      // Smooth continuous rotation on hold
      const holdStep = deltaDeg > 0 ? 1.5 : -1.5;
      holdDelayTimerRef.current = window.setTimeout(() => {
        holdDelayTimerRef.current = null;
        holdIntervalTimerRef.current = window.setInterval(() => {
          onNudgeAngleRef.current(holdStep);
        }, 50);
      }, 240);
    },
    [aimStep, canControl, clearHoldTimers, disabled]
  );

  const handleNudgePointerStop = useCallback(() => {
    clearHoldTimers();
  }, [clearHoldTimers]);

  const handleNudgeClick = useCallback(
    (deltaDeg: number) => () => {
      if (pointerActivatedNudgeRef.current) {
        pointerActivatedNudgeRef.current = false;
        return;
      }
      if (!canControl || disabled || aimStep !== "aiming") return;
      haptics.tap();
      onNudgeAngleRef.current(deltaDeg);
    },
    [aimStep, canControl, disabled]
  );

  const applyPowerFromClientX = useCallback(
    (clientX: number) => {
      const trackEl = trackRef.current;
      if (!trackEl) return;
      const rect = trackEl.getBoundingClientRect();
      const nextPower = computePowerRatioFromTrack(clientX, rect.left, rect.width);
      const nextThreshold = getPowerThresholdIndex(nextPower);
      if (nextThreshold !== lastThresholdRef.current) {
        lastThresholdRef.current = nextThreshold;
        haptics.tap();
      }
      onPowerChange(nextPower);
    },
    [onPowerChange]
  );

  const handleTrackPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!canControl || disabled || aimStep !== "power") return;
    if (event.pointerType === "mouse" && event.button !== 0) return;

    event.preventDefault();
    activeTrackPointerIdRef.current = event.pointerId;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Ignore environments where pointer capture is unavailable
    }
    applyPowerFromClientX(event.clientX);
  };

  const handleTrackPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (activeTrackPointerIdRef.current !== event.pointerId) return;
    if (!canControl || disabled || aimStep !== "power") return;
    if (event.pointerType === "mouse" && (event.buttons & 1) === 0) {
      activeTrackPointerIdRef.current = null;
      return;
    }
    applyPowerFromClientX(event.clientX);
  };

  const handleTrackPointerEnd = (event: React.PointerEvent<HTMLDivElement>) => {
    if (activeTrackPointerIdRef.current !== event.pointerId) return;
    activeTrackPointerIdRef.current = null;
    try {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    } catch {
      // Safe fallback
    }
  };

  const translatePct = (MAX_POWER_RATIO - clampedPower) * 100;

  return (
    <div
      className="w-full h-[80px] shrink-0 bg-[#ffffff] border border-[#e6e3dc] rounded-2xl shadow-sm px-2.5 sm:px-3 flex items-center justify-between gap-2 select-none"
      data-testid="mini-golf-control-dock"
    >
      {!canControl || disabled ? (
        <div className="w-full flex items-center justify-center">
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#f7f6f2] border border-[#e6e3dc] text-xs font-semibold text-[#6b665f]">
            <span
              className={`w-2 h-2 rounded-full animate-pulse ${accentDotClass}`}
              aria-hidden="true"
            />
            <span>{statusText}</span>
          </div>
        </div>
      ) : aimStep === "aiming" ? (
        <>
          {/* Fine-tune direction nudge controls */}
          <div className="flex items-center gap-1.5 flex-1 min-w-0">
            <TactileSurface
              key="btn-nudge-ccw"
              as="button"
              type="button"
              hapticCue="tap"
              onPointerDown={handleNudgePointerDown(-1)}
              onPointerUp={handleNudgePointerStop}
              onPointerCancel={handleNudgePointerStop}
              onLostPointerCapture={handleNudgePointerStop}
              onPointerLeave={handleNudgePointerStop}
              onClick={handleNudgeClick(-1)}
              onContextMenu={(e) => e.preventDefault()}
              aria-label="Rotate aim counter-clockwise"
              className={`tactile-btn h-11 w-11 shrink-0 rounded-xl bg-[#f7f6f2] hover:bg-[#efede6] border border-[#e6e3dc] text-[#1c1917] font-bold text-sm flex items-center justify-center touch-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRingClass}`}
            >
              &#9664;
            </TactileSurface>

            <div className="flex-1 min-w-0 flex flex-col items-center justify-center text-center px-1">
              <span className="text-xs font-semibold text-[#1c1917] truncate leading-tight">
                Aim on course
              </span>
              <span className="text-[10px] font-medium text-[#6b665f] truncate leading-tight mt-0.5">
                Tap course or hold arrows
              </span>
            </div>

            <TactileSurface
              key="btn-nudge-cw"
              as="button"
              type="button"
              hapticCue="tap"
              onPointerDown={handleNudgePointerDown(1)}
              onPointerUp={handleNudgePointerStop}
              onPointerCancel={handleNudgePointerStop}
              onLostPointerCapture={handleNudgePointerStop}
              onPointerLeave={handleNudgePointerStop}
              onClick={handleNudgeClick(1)}
              onContextMenu={(e) => e.preventDefault()}
              aria-label="Rotate aim clockwise"
              className={`tactile-btn h-11 w-11 shrink-0 rounded-xl bg-[#f7f6f2] hover:bg-[#efede6] border border-[#e6e3dc] text-[#1c1917] font-bold text-sm flex items-center justify-center touch-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRingClass}`}
            >
              &#9654;
            </TactileSurface>
          </div>

          <TactileSurface
            key="btn-set-power"
            as="button"
            type="button"
            hapticCue="tap"
            rippleColor="rgba(255, 255, 255, 0.28)"
            onClick={() => {
              soundManager.play("buttonClick");
              onLockAim();
            }}
            className={`tactile-btn h-11 px-3.5 sm:px-4 shrink-0 rounded-xl text-white text-xs sm:text-sm font-bold tracking-tight shadow-sm flex items-center justify-center gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 ${accentBgClass} ${accentRingClass}`}
          >
            <span>Set Power</span>
            <span aria-hidden="true">&rarr;</span>
          </TactileSurface>
        </>
      ) : (
        <>
          <TactileSurface
            key="btn-back-to-aim"
            as="button"
            type="button"
            hapticCue="tap"
            onClick={() => {
              soundManager.play("buttonClick");
              onUnlockAim();
            }}
            aria-label="Back to aiming"
            className={`tactile-btn h-11 px-2.5 sm:px-3 shrink-0 rounded-xl bg-[#f7f6f2] hover:bg-[#efede6] border border-[#e6e3dc] text-[#1c1917] text-xs font-bold flex items-center justify-center gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${accentRingClass}`}
          >
            <span aria-hidden="true">&larr;</span>
            <span>Aim</span>
          </TactileSurface>

          {/* Interactive Horizontal Power Bar */}
          <div className="flex-1 min-w-0 flex flex-col justify-center gap-1">
            <div className="flex items-center justify-between px-0.5 text-[11px] leading-none">
              <span className="font-semibold text-[#6b665f]">Power</span>
              <span
                className={`tabular-nums font-extrabold ${
                  isMaxPower
                    ? "text-[#e0530a]"
                    : clampedPower > 0.75
                    ? "text-[#d97706]"
                    : clampedPower > 0.4
                    ? "text-[#b45309]"
                    : "text-[#15803d]"
                }`}
              >
                {isMaxPower ? "MAX 100%" : `${powerPct}%`}
              </span>
            </div>

            <div
              ref={trackRef}
              role="slider"
              tabIndex={0}
              aria-label="Shot power"
              aria-valuemin={5}
              aria-valuemax={100}
              aria-valuenow={powerPct}
              onPointerDown={handleTrackPointerDown}
              onPointerMove={handleTrackPointerMove}
              onPointerUp={handleTrackPointerEnd}
              onPointerCancel={handleTrackPointerEnd}
              onLostPointerCapture={handleTrackPointerEnd}
              className="relative h-8 w-full rounded-xl bg-[#f1efe9] border border-[#ddd8ce] overflow-hidden touch-none select-none cursor-ew-resize"
            >
              {/* Subtle 25%, 50%, 75%, 100% tick marks */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 -translate-y-1/2 left-1/4 w-px h-3 bg-[#1c1917]/15 z-10"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 -translate-y-1/2 left-1/2 w-px h-3.5 bg-[#1c1917]/20 z-10"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 -translate-y-1/2 left-3/4 w-px h-3 bg-[#1c1917]/15 z-10"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 -translate-y-1/2 right-1.5 w-px h-3 bg-[#e0530a]/30 z-10"
              />

              {/* GPU-composited clipped gradient fill */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]"
                style={{ transform: `translateX(-${translatePct}%)` }}
              >
                <div
                  className="absolute inset-0"
                  style={{
                    background:
                      "linear-gradient(90deg, #22c55e 0%, #eab308 55%, #e0530a 100%)",
                    transform: `translateX(${translatePct}%)`,
                  }}
                />
              </div>

              {/* Sliding pill handle pinned inside fill boundary via transform */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 flex items-center justify-end pr-0.5 z-20"
                style={{ transform: `translateX(-${translatePct}%)` }}
              >
                <span className="w-1.5 h-5 rounded-full bg-white shadow-sm border border-[#1c1917]/25" />
              </div>
            </div>
          </div>

          <TactileSurface
            key="btn-fire-shot"
            as="button"
            type="button"
            hapticCue="none"
            rippleColor="rgba(255, 255, 255, 0.28)"
            onClick={() => {
              if (clampedPower >= 0.85) {
                haptics.impact();
              } else {
                haptics.place();
              }
              onShoot();
            }}
            className={`tactile-btn h-11 px-4 sm:px-5 shrink-0 rounded-xl text-white text-xs sm:text-sm font-extrabold tracking-tight shadow-sm flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 ${accentBgClass} ${accentRingClass}`}
          >
            Hit!
          </TactileSurface>
        </>
      )}
    </div>
  );
}
