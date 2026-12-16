"use client";

import { useEffect, useRef } from "react";
import { SPIN_MOTION_CONFIG, SPIN_WHEEL_CONFIG, WHEEL_COLORS } from "../config";
import { createSpinMotion } from "../logic/spinMotion";
import {
  countSegmentBoundaryCrossings,
  nextSpinTickNumber,
} from "../logic/boundaryCrossings";
import { soundManager } from "@/platform/audio";
import { haptics } from "@/platform/haptics/haptics";
import { pointOnCircle } from "../logic/wheelGeometry";
import type { Participant, WheelSegment } from "../types";

interface WheelDisplayProps {
  participants: Participant[];
  segments: WheelSegment[];
  rotation: number;
  spinDuration: number;
  isSpinning: boolean;
  winnerId?: string;
  onSpin: () => void;
  onSpinEnd: (propertyName: string) => void;
}

export function WheelDisplay({
  participants,
  segments,
  rotation,
  spinDuration,
  isSpinning,
  winnerId,
  onSpin,
  onSpinEnd,
}: WheelDisplayProps) {
  const wheelRef = useRef<SVGSVGElement>(null);
  const pointerRef = useRef<HTMLDivElement>(null);
  const visualRotation = useRef(0);
  // Stable ref so the RAF loop always calls the current handler without
  // needing onSpinEnd in the animation effect's dependency array.
  const onSpinEndRef = useRef(onSpinEnd);
  useEffect(() => { onSpinEndRef.current = onSpinEnd; });

  useEffect(() => {
    void soundManager.preloadSpinTicks();
  }, []);

  useEffect(() => {
    const wheel = wheelRef.current;
    const pointer = pointerRef.current;
    if (!wheel) return;

    if (!isSpinning) {
      visualRotation.current = rotation;
      wheel.style.transform = `rotate(${rotation}deg)`;
      if (pointer) {
        pointer.style.transform = "translateX(-50%) rotate(0deg)";
      }
      return;
    }

    const startRotation = visualRotation.current;
    const rotationDelta = rotation - startRotation;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const duration = reducedMotion
      ? SPIN_MOTION_CONFIG.reducedMotionDurationMs
      : spinDuration;
    const motion = createSpinMotion(duration);
    wheel.style.willChange = "transform";
    let frame = 0;
    let startTime: number | null = null;
    let previousRotation = startRotation;
    let nextTickNumber = 1;
    let animationCompleted = false;
    let flapperAngle = 0;
    let lastHapticMs = -Infinity;

    let lastTime: number | null = null;

    const animate = (time: number) => {
      if (startTime === null) startTime = time;
      const frameDeltaSec = lastTime !== null
        ? Math.max(0.001, Math.min(0.05, (time - lastTime) / 1000))
        : 0.016;
      lastTime = time;

      const progress = Math.min(1, (time - startTime) / duration);
      const currentRotation = progress === 1
        ? rotation
        : startRotation + rotationDelta * motion.positionAt(progress);
      wheel.style.transform = `rotate(${currentRotation}deg)`;

      const crossings = countSegmentBoundaryCrossings(
        previousRotation,
        currentRotation,
        participants.length
      );
      for (let crossing = 0; crossing < crossings; crossing += 1) {
        const timeOffsetSec = crossings > 1 ? (crossing / crossings) * frameDeltaSec : 0;
        soundManager.playSpinTick(nextTickNumber, timeOffsetSec);
        nextTickNumber = nextSpinTickNumber(nextTickNumber);
      }

      if (crossings > 0 && !reducedMotion) {
        flapperAngle = -Math.min(26, 15 + crossings * 3.5);
        if (time - lastHapticMs >= 45) {
          haptics.tap();
          lastHapticMs = time;
        }
      } else {
        flapperAngle *= Math.pow(0.0005, frameDeltaSec);
        if (Math.abs(flapperAngle) < 0.25) flapperAngle = 0;
      }

      if (pointer) {
        pointer.style.transform = `translateX(-50%) rotate(${reducedMotion ? 0 : flapperAngle.toFixed(2)}deg)`;
      }
      previousRotation = currentRotation;

      if (progress < 1) {
        frame = window.requestAnimationFrame(animate);
      } else {
        animationCompleted = true;
        visualRotation.current = rotation;
        wheel.style.willChange = "auto";
        if (pointer) {
          pointer.style.transform = "translateX(-50%) rotate(0deg)";
        }
        onSpinEndRef.current("transform");
      }
    };

    frame = window.requestAnimationFrame(animate);
    return () => {
      window.cancelAnimationFrame(frame);
      if (!animationCompleted) soundManager.stopSpinTicks();
      wheel.style.willChange = "auto";
      if (pointer) {
        pointer.style.transform = "translateX(-50%) rotate(0deg)";
      }
    };
  }, [isSpinning, participants.length, rotation, spinDuration]);

  const buttonAriaLabel = isSpinning
    ? "Wheel spinning"
    : participants.length
      ? "Spin the wheel"
      : "Add participants to spin the wheel";
  const labelFontSize = participants.length <= 4 ? 22 : participants.length <= 8 ? 18 : participants.length <= 12 ? 15 : 13;
  const labelLength = participants.length <= 4 ? 14 : participants.length <= 8 ? 10 : participants.length <= 12 ? 7 : 5;

  return (
    <div className="relative aspect-square w-[min(94vw,calc(100dvh-12rem),760px)] max-w-full">
      {/* Top pointer flapper indicator with mechanical pivot deflection */}
      <div
        ref={pointerRef}
        className="pointer-events-none absolute left-1/2 -top-2 z-20 origin-[50%_7px]"
        style={{ transform: "translateX(-50%) rotate(0deg)" }}
        aria-hidden="true"
      >
        <svg width="30" height="36" viewBox="0 0 30 36" className="drop-shadow-md">
          <path
            d="M 5 6 Q 15 0 25 6 L 15 34 Z"
            fill="#1c1917"
            stroke="#ffffff"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <circle cx="15" cy="9" r="3.5" fill="#f7f6f2" />
        </svg>
      </div>

      <button
        type="button"
        onClick={() => {
          haptics.tap();
          onSpin();
        }}
        disabled={participants.length === 0 || isSpinning}
        aria-label={buttonAriaLabel}
        className="block w-full rounded-full disabled:cursor-not-allowed focus-visible:outline-offset-4 cursor-pointer"
      >
        <svg
          viewBox="0 0 500 500"
          ref={wheelRef}
          role="img"
          aria-label={`Wheel with ${participants.length} participant segments`}
          className="spin-wheel-svg block h-auto w-full overflow-visible rounded-full border-[6px] border-white bg-[#e8e4dc] shadow-[0_10px_28px_rgba(28,25,23,0.14)]"
          style={{
            transform: "rotate(0deg)",
          }}
        >
          {/* Outer tactile bezel track */}
          <circle
            cx="250"
            cy="250"
            r="242"
            fill="none"
            stroke="#d2cecd"
            strokeWidth="2"
          />
{participants.length === 0 ? (
                <g>
                  <circle cx="250" cy="250" r="240" fill="#eeece6" />
                  <circle
                    cx="250"
                    cy="250"
                    r="205"
                    fill="none"
                    stroke="#d2cecd"
                    strokeDasharray="4 8"
                  />
                  <text
                    x="250"
                    y="300"
                    textAnchor="middle"
                    className="fill-[#6b665f] text-[18px]"
                  >
                    Add names
                  </text>
                  <text
                    x="250"
                    y="325"
                    textAnchor="middle"
                    className="fill-[#9c978e] text-[12px]"
                  >
                    to build your wheel
                  </text>
                </g>
          ) : participants.length === 1 ? (
            <g>
              <circle cx="250" cy="250" r="240" fill={WHEEL_COLORS[0]} />
              <text
                x="250"
                y="194"
                textAnchor="middle"
                fontSize="22"
                fontWeight="700"
                stroke="white"
                strokeWidth="3"
                paintOrder="stroke"
                className="fill-[#292521]"
              >
                {participants[0].name.length > 18
                  ? `${participants[0].name.slice(0, 17)}…`
                  : participants[0].name}
              </text>
            </g>
          ) : (
            segments.map((segment) => (
              <g key={segment.id}>
                <path
                  d={segment.path}
                  fill={winnerId === segment.id ? "#f3c76b" : segment.color}
                  stroke={winnerId === segment.id ? "#1c1917" : "white"}
                  strokeWidth={winnerId === segment.id ? 4 : 2}
                />
                {participants.length <= SPIN_WHEEL_CONFIG.maxVisibleLabels && (
                  <text
                    x="250"
                    y="82"
                    transform={`rotate(${segment.angle + 90} 250 250)`}
                    textAnchor="middle"
                    fontSize={labelFontSize}
                    fontWeight="700"
                    stroke="white"
                    strokeWidth="2.5"
                    strokeLinejoin="round"
                    paintOrder="stroke"
                    className="fill-[#292521]"
                  >
                    {segment.name.length > labelLength
                      ? `${segment.name.slice(0, labelLength - 1)}…`
                      : segment.name}
                  </text>
                )}
              </g>
            ))
          )}
          {/* Crisp metallic boundary pegs along bezel rim */}
          {participants.length >= 2 &&
            Array.from({ length: participants.length }).map((_, pegIndex) => {
              const pegAngle = (pegIndex * 360) / participants.length - 90;
              const peg = pointOnCircle(235, pegAngle, SPIN_WHEEL_CONFIG.centerCoord);
              return (
                <circle
                  key={`peg-${pegIndex}`}
                  cx={peg.x}
                  cy={peg.y}
                  r="4"
                  fill="#ffffff"
                  stroke="#1c1917"
                  strokeWidth="1.8"
                />
              );
            })}
          {/* Wheel center hub */}
          <circle
            cx="250"
            cy="250"
            r="24"
            fill="#fff"
            stroke="#1c1917"
            strokeWidth="3"
          />
          <circle cx="250" cy="250" r="7" fill="#1c1917" />
        </svg>
      </button>
    </div>
  );
}
