"use client";

import type { CSSProperties } from "react";
import type { Participant } from "../types";

interface WinnerDisplayProps {
  winner: Participant | null;
  isSpinning: boolean;
}

const CONFETTI_BURST = [
  { tx: "-72px", ty: "-34px", rot: "-42deg", color: "#e0530a", delay: "0ms" },
  { tx: "-44px", ty: "-48px", rot: "55deg", color: "#2563eb", delay: "25ms" },
  { tx: "-18px", ty: "-54px", rot: "-24deg", color: "#f59e0b", delay: "40ms" },
  { tx: "18px", ty: "-54px", rot: "38deg", color: "#16a34a", delay: "20ms" },
  { tx: "44px", ty: "-48px", rot: "-60deg", color: "#e0530a", delay: "45ms" },
  { tx: "72px", ty: "-34px", rot: "48deg", color: "#2563eb", delay: "15ms" },
  { tx: "-60px", ty: "18px", rot: "30deg", color: "#f59e0b", delay: "35ms" },
  { tx: "60px", ty: "18px", rot: "-35deg", color: "#16a34a", delay: "30ms" },
];

export function WinnerDisplay({ winner, isSpinning }: WinnerDisplayProps) {
  return (
    <div className="mt-1 min-h-8 shrink-0 text-center lg:mt-4 lg:min-h-16" aria-live="polite" role="status">
      {winner && !isSpinning && (
        <div
          key={winner.id}
          className="relative inline-block rounded-2xl border border-[#e6e3dc] bg-white px-5 py-2 shadow-sm animate-in fade-in zoom-in-95 duration-300"
        >
          {CONFETTI_BURST.map((piece, idx) => {
            const style = {
              backgroundColor: piece.color,
              animationDelay: piece.delay,
              "--confetti-tx": piece.tx,
              "--confetti-ty": piece.ty,
              "--confetti-rot": piece.rot,
            } as CSSProperties;
            return (
              <span
                key={idx}
                aria-hidden="true"
                className="confetti-burst-piece pointer-events-none absolute left-1/2 top-1/2 h-2 w-1.5 rounded-[1px]"
                style={style}
              />
            );
          })}
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#b35d35] lg:text-[11px]">
            Winner
          </p>
          <p className="max-w-[76vw] truncate text-sm font-semibold tracking-tight text-[#1c1917] sm:text-base lg:mt-0.5 lg:text-3xl">
            {winner.name}
          </p>
        </div>
      )}
      {isSpinning && (
        <p className="text-[11px] font-medium text-[#6b665f] lg:pt-4 lg:text-sm">
          The wheel is spinning…
        </p>
      )}
    </div>
  );
}
