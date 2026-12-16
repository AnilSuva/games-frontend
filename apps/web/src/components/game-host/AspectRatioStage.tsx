"use client";

import type React from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { computeFittedStageSize, type StageSize } from "./stageSizing";

export interface AspectRatioStageProps {
  /** Logical world aspect ratio (WORLD_W / WORLD_H) */
  aspectRatio: number;
  /** Optional className on the outer flex-1 measuring container */
  className?: string;
  /** Optional className on the fitted inner stage wrapper */
  frameClassName?: string;
  /** Optional inline styles merged onto the fitted inner stage wrapper */
  frameStyle?: React.CSSProperties;
  /** Optional zero-layout inset border/ring overlay rendered on top of stage edges */
  borderOverlayClassName?: string;
  /** Optional upper width bound in px (desktop comfort) */
  maxWidth?: number;
  /** Optional upper height bound in px */
  maxHeight?: number;
  /** Invoked when fitted pixel dimensions change (e.g. for Phaser Scale.refresh) */
  onStageResize?: (size: StageSize) => void;
  onPointerDown?: React.PointerEventHandler<HTMLDivElement>;
  children: React.ReactNode;
}

/**
 * Pixel-exact, responsive game stage that maximizes playfield dimensions within
 * its available container while locking the game's logical world aspect ratio.
 */
export function AspectRatioStage({
  aspectRatio,
  className = "",
  frameClassName = "",
  frameStyle,
  borderOverlayClassName,
  maxWidth,
  maxHeight,
  onStageResize,
  onPointerDown,
  children,
}: AspectRatioStageProps) {
  const outerRef = useRef<HTMLDivElement | null>(null);
  const [stageSize, setStageSize] = useState<StageSize>({ width: 0, height: 0 });
  const lastReportedRef = useRef<StageSize>({ width: 0, height: 0 });
  const onStageResizeRef = useRef(onStageResize);
  useEffect(() => {
    onStageResizeRef.current = onStageResize;
  }, [onStageResize]);

  const measureAndFit = useCallback(() => {
    const outer = outerRef.current;
    if (!outer) return;

    const rawW = outer.clientWidth;
    const rawH = outer.clientHeight;
    const boundedW = maxWidth !== undefined ? Math.min(rawW, maxWidth) : rawW;
    const boundedH = maxHeight !== undefined ? Math.min(rawH, maxHeight) : rawH;
    const fitted = computeFittedStageSize(boundedW, boundedH, aspectRatio);

    if (
      fitted.width !== lastReportedRef.current.width ||
      fitted.height !== lastReportedRef.current.height
    ) {
      lastReportedRef.current = fitted;
      setStageSize(fitted);
      if (fitted.width > 0 && fitted.height > 0) {
        window.requestAnimationFrame(() => {
          onStageResizeRef.current?.(fitted);
        });
      }
    }
  }, [aspectRatio, maxHeight, maxWidth]);

  useEffect(() => {
    const outer = outerRef.current;
    if (!outer) return;

    let rafId: number | null = window.requestAnimationFrame(() => {
      rafId = null;
      measureAndFit();
    });

    const scheduleMeasure = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        measureAndFit();
      });
    };

    const resizeObserver =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => measureAndFit())
        : null;
    resizeObserver?.observe(outer);

    window.addEventListener("resize", scheduleMeasure);
    window.addEventListener("orientationchange", scheduleMeasure);
    document.addEventListener("fullscreenchange", scheduleMeasure);
    document.addEventListener("webkitfullscreenchange", scheduleMeasure);

    return () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      resizeObserver?.disconnect();
      window.removeEventListener("resize", scheduleMeasure);
      window.removeEventListener("orientationchange", scheduleMeasure);
      document.removeEventListener("fullscreenchange", scheduleMeasure);
      document.removeEventListener("webkitfullscreenchange", scheduleMeasure);
    };
  }, [measureAndFit]);

  const hasMeasured = stageSize.width > 0 && stageSize.height > 0;
  const resolvedFrameStyle: React.CSSProperties = hasMeasured
    ? {
        width: `${stageSize.width}px`,
        height: `${stageSize.height}px`,
        ...frameStyle,
      }
    : {
        aspectRatio: String(aspectRatio),
        maxWidth: "100%",
        maxHeight: "100%",
        width: "100%",
        ...frameStyle,
      };

  return (
    <div
      ref={outerRef}
      className={`flex-1 min-h-0 w-full h-full flex items-center justify-center overflow-hidden ${className}`.trim()}
    >
      <div
        onPointerDown={onPointerDown}
        className={`relative shrink-0 ${frameClassName}`.trim()}
        style={resolvedFrameStyle}
      >
        {children}
        {borderOverlayClassName ? (
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 rounded-[inherit] ${borderOverlayClassName}`}
          />
        ) : null}
      </div>
    </div>
  );
}
