"use client";

export interface WaterRippleBurstItem {
  id: number;
  xPercent: number;
  yPercent: number;
  color: string;
}

interface WaterRippleBurstProps {
  bursts?: readonly WaterRippleBurstItem[];
  onComplete?: (id: number) => void;
}

/**
 * Retained as a no-op compatibility stub so any external callers never break.
 * Board tactile feedback uses colorless transform recoil and frame micro-kicks only.
 */
export function WaterRippleBurst(_props: WaterRippleBurstProps) {
  void _props;
  return null;
}
