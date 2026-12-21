"use client";

import type React from "react";
import { useCallback, useEffect, useRef } from "react";
import styles from "./MiniGolf.module.css";
import { soundManager } from "@/platform/audio";
import { haptics } from "@/platform/haptics/haptics";
import type { MiniGolfPlayer } from "../game/types";
import {
  type AimStep,
  clampPowerRatio,
  computePowerRatioFromTrack,
  getPowerThresholdIndex,
} from "../logic/aimControls";

export interface MiniGolfControlDockProps {
  canControl: boolean;
  aimStep: AimStep;
  angle: number;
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
  angle,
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
  const degrees = ((angle * 180 / Math.PI + 630) % 360) - 180;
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

  const aiming = aimStep === "aiming";
  const rotateButton = (delta: number) => (
    <button type="button" aria-label={delta < 0 ? "Rotate aim counter-clockwise" : "Rotate aim clockwise"}
      onPointerDown={handleNudgePointerDown(delta)}
      onPointerUp={handleNudgePointerStop}
      onPointerCancel={handleNudgePointerStop}
      onPointerLeave={handleNudgePointerStop}
      onClick={handleNudgeClick(delta)}>
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <path d={delta < 0 ? "M13 4L7 10L13 16" : "M7 4L13 10L7 16"}
          stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  );

  return (
    <div className={styles.dock} data-testid="mini-golf-control-dock" data-color={activeTurn}>
      {!canControl || disabled ? (
        <div className={styles.status} role="status"><i />{statusText}</div>
      ) : (
        <>
          <div className={styles.instruction}>
            {aiming ? "Drag on the course to aim" : "Slide to adjust power"}
          </div>
          <div className={styles.adjust} key={aimStep}>
            {aiming ? (
              <>
                {rotateButton(-1)}
                <span>Aim <b>{Number(degrees.toFixed(1))}°</b></span>
                {rotateButton(1)}
              </>
            ) : (
              <>
                <button type="button" onClick={() => {
                  soundManager.play("buttonClick");
                  onUnlockAim();
                }} aria-label="Back to aiming">←</button>
                <div ref={trackRef} className={styles.track} role="slider" tabIndex={0}
                  aria-label="Shot power" aria-valuemin={5} aria-valuemax={100}
                  aria-valuenow={powerPct}
                  onPointerDown={handleTrackPointerDown}
                  onPointerMove={handleTrackPointerMove}
                  onPointerUp={handleTrackPointerEnd}
                  onPointerCancel={handleTrackPointerEnd}>
                  <div><i style={{ left: `${powerPct}%` }} /></div>
                </div>
                <b>{powerPct}%</b>
              </>
            )}
          </div>
          <button type="button" className={styles.action} onClick={() => {
            if (aiming) {
              soundManager.play("buttonClick");
              onLockAim();
            } else {
              if (isMaxPower) haptics.impact();
              else haptics.place();
              onShoot();
            }
          }}>
            {aiming ? "Set Power" : "Hit Ball"}
            <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
              <path d="M3 10H17M11 4L17 10L11 16" stroke="currentColor" fill="none" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </>
      )}
    </div>
  );
}
