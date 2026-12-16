"use client";

import type React from "react";
import { haptics } from "@/platform/haptics/haptics";
import { useTapRipple, type TapRippleItem } from "./useTapRipple";

interface TapRippleLayerProps {
  ripples: readonly TapRippleItem[];
  onRemove: (id: number) => void;
  /** CSS color string for the expanding water-ripple ring. */
  color?: string;
}

/**
 * Pointer-transparent overlay rendering active GPU-composited tap ripples inside
 * any relative overflow-hidden container or button.
 */
export function TapRippleLayer({
  ripples,
  onRemove,
  color = "rgba(28, 25, 23, 0.16)",
}: TapRippleLayerProps) {
  if (ripples.length === 0) return null;

  return (
    <span
      className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]"
      aria-hidden="true"
    >
      {ripples.map((ripple) => (
        <span
          key={ripple.id}
          onAnimationEnd={() => onRemove(ripple.id)}
          className="tactile-tap-ripple pointer-events-none absolute rounded-full"
          style={{
            left: `${ripple.x}px`,
            top: `${ripple.y}px`,
            width: `${ripple.size}px`,
            height: `${ripple.size}px`,
            background: `radial-gradient(circle, ${color} 0%, transparent 70%)`,
          }}
        />
      ))}
    </span>
  );
}

export interface TactileSurfaceProps extends React.HTMLAttributes<HTMLElement> {
  as?: "div" | "button";
  type?: "button" | "submit" | "reset";
  disabled?: boolean;
  rippleColor?: string;
  hapticCue?: "tap" | "place" | "none";
  children: React.ReactNode;
}

/**
 * Reusable interactive surface that spawns pointer-centered water ripples and
 * triggers optional mobile haptics on pointer-down.
 */
export function TactileSurface({
  as = "div",
  type = "button",
  disabled = false,
  rippleColor = "rgba(28, 25, 23, 0.2)",
  hapticCue = "tap",
  className = "",
  onPointerDown,
  children,
  ...rest
}: TactileSurfaceProps) {
  const { ripples, spawnRipple, removeRipple } = useTapRipple(disabled);

  const handlePointerDown = (event: React.PointerEvent<HTMLElement>) => {
    if (!disabled) {
      spawnRipple(event);
      if (hapticCue === "tap") {
        haptics.tap();
      } else if (hapticCue === "place") {
        haptics.place();
      }
    }
    onPointerDown?.(event);
  };

  if (as === "button") {
    return (
      <button
        type={type}
        disabled={disabled}
        onPointerDown={handlePointerDown as React.PointerEventHandler<HTMLButtonElement>}
        className={`relative overflow-hidden ${className}`.trim()}
        {...(rest as React.ButtonHTMLAttributes<HTMLButtonElement>)}
      >
        <TapRippleLayer ripples={ripples} onRemove={removeRipple} color={rippleColor} />
        {children}
      </button>
    );
  }

  return (
    <div
      onPointerDown={handlePointerDown as React.PointerEventHandler<HTMLDivElement>}
      className={`relative overflow-hidden ${className}`.trim()}
      {...(rest as React.HTMLAttributes<HTMLDivElement>)}
    >
      <TapRippleLayer ripples={ripples} onRemove={removeRipple} color={rippleColor} />
      {children}
    </div>
  );
}
