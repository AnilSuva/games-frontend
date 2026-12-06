"use client";

import Link from "next/link";
import type { GameMetadata } from "@/platform/registry/types";
import { soundManager } from "@/platform/audio";
import {
  enterFullscreen,
  resetManualFullscreenExit,
} from "@/platform/fullscreen/fullscreenManager";
import {
  ChainReactionLogoSvg,
  MiniGolfDuelLogoSvg,
  UnoNoMercyLogoSvg,
} from "./GameLogoSvgs";

interface GameCardProps {
  game: GameMetadata;
  className?: string;
}

/**
 * Clean, tactile geometric miniature illustrations for each game.
 * Simple, elegant, vector-based, no glowing gradients.
 */
function GameIllustration({ id }: { id: string }) {
  switch (id) {
    case "tic-tac-toe":
      return (
        <div className="w-full h-24 rounded-lg bg-[#faf9f6] border border-[#eeece6] flex items-center justify-center p-3">
          <div className="grid grid-cols-3 gap-1.5 w-16 h-16">
            <div className="rounded bg-[#eeece6] flex items-center justify-center text-[10px] font-bold text-[#e0530a]">X</div>
            <div className="rounded bg-[#eeece6]" />
            <div className="rounded bg-[#eeece6] flex items-center justify-center text-[10px] font-bold text-[#2563eb]">O</div>
            <div className="rounded bg-[#eeece6]" />
            <div className="rounded bg-[#eeece6] flex items-center justify-center text-[10px] font-bold text-[#e0530a]">X</div>
            <div className="rounded bg-[#eeece6]" />
            <div className="rounded bg-[#eeece6] flex items-center justify-center text-[10px] font-bold text-[#2563eb]">O</div>
            <div className="rounded bg-[#eeece6]" />
            <div className="rounded bg-[#eeece6]" />
          </div>
        </div>
      );
    case "brick-blast":
      return (
        <div className="w-full h-24 rounded-lg bg-[#faf9f6] border border-[#eeece6] flex flex-col items-center justify-between p-3.5">
          <div className="grid grid-cols-4 gap-1.5 w-24">
            <div className="h-2 rounded-sm bg-[#e0530a]/80" />
            <div className="h-2 rounded-sm bg-[#e0530a]/80" />
            <div className="h-2 rounded-sm bg-[#e0530a]/80" />
            <div className="h-2 rounded-sm bg-[#e0530a]/80" />
            <div className="h-2 rounded-sm bg-[#2563eb]/80" />
            <div className="h-2 rounded-sm bg-[#2563eb]/80" />
            <div className="h-2 rounded-sm bg-[#2563eb]/80" />
            <div className="h-2 rounded-sm bg-[#2563eb]/80" />
          </div>
          <div className="w-2.5 h-2.5 rounded-full bg-[#1c1917]" />
          <div className="w-12 h-1.5 rounded-full bg-[#1c1917]" />
        </div>
      );
    case "connect-four":
      return (
        <div className="w-full h-24 rounded-lg bg-[#faf9f6] border border-[#eeece6] flex items-center justify-center p-3">
          <div className="grid grid-cols-4 gap-1.5 w-20">
            <div className="w-3.5 h-3.5 rounded-full bg-[#eeece6]" />
            <div className="w-3.5 h-3.5 rounded-full bg-[#eeece6]" />
            <div className="w-3.5 h-3.5 rounded-full bg-[#e0530a]" />
            <div className="w-3.5 h-3.5 rounded-full bg-[#eeece6]" />
            <div className="w-3.5 h-3.5 rounded-full bg-[#eeece6]" />
            <div className="w-3.5 h-3.5 rounded-full bg-[#2563eb]" />
            <div className="w-3.5 h-3.5 rounded-full bg-[#e0530a]" />
            <div className="w-3.5 h-3.5 rounded-full bg-[#eeece6]" />
          </div>
        </div>
      );
    case "spin-wheel":
      return (
        <div className="flex h-24 w-full items-center justify-center rounded-lg border border-[#eeece6] bg-[#faf9f6]">
          <div className="relative h-16 w-16 rounded-full border-[3px] border-white shadow-sm" style={{ background: "conic-gradient(#F3B768 0deg 45deg,#99C7C4 45deg 90deg,#E78C72 90deg 135deg,#A8B7D8 135deg 180deg,#E6C777 180deg 225deg,#9CBF91 225deg 270deg,#D7A3B6 270deg 315deg,#B5A7D5 315deg)" }}>
            <span className="absolute -top-1 left-1/2 h-0 w-0 -translate-x-1/2 border-x-[5px] border-t-[9px] border-x-transparent border-t-[#1c1917]" />
            <span className="absolute left-1/2 top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-[#1c1917]" />
          </div>
        </div>
      );
    case "chess":
      return (
        <div className="w-full h-24 rounded-lg bg-[#faf9f6] border border-[#eeece6] flex items-center justify-center">
          <svg className="w-8 h-8 text-[#1c1917]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v3m-3-1.5h6M9 9h6l1 4H8l1-4zm-1 4v5h8v-5m-10 5h12v2H6v-2z" />
          </svg>
        </div>
      );
    case "checkers":
      return (
        <div className="w-full h-24 rounded-lg bg-[#faf9f6] border border-[#eeece6] flex items-center justify-center gap-2">
          <div className="w-6 h-6 rounded-full border-2 border-[#e0530a] bg-[#fff7ed] flex items-center justify-center text-[10px] font-bold text-[#e0530a]">●</div>
          <div className="w-6 h-6 rounded-full border-2 border-[#2563eb] bg-[#eff6ff] flex items-center justify-center text-[10px] font-bold text-[#2563eb]">●</div>
        </div>
      );
    case "wall-maze":
      return (
        <div className="w-full h-24 rounded-lg bg-[#faf9f6] border border-[#eeece6] flex items-center justify-center p-2">
          <svg className="w-auto h-20 max-w-full" viewBox="0 0 80 68" fill="none">
            <rect x="10" y="6" width="60" height="56" rx="6" fill="#e7e2d8" stroke="#d6d0c4" strokeWidth="1.2" />
            <rect x="14" y="10" width="15" height="14" rx="2.5" fill="#fffaf4" />
            <rect x="32.5" y="10" width="15" height="14" rx="2.5" fill="#fffaf4" />
            <rect x="51" y="10" width="15" height="14" rx="2.5" fill="#fffaf4" />
            <rect x="14" y="27" width="15" height="14" rx="2.5" fill="#ffffff" />
            <rect x="32.5" y="27" width="15" height="14" rx="2.5" fill="#ffffff" />
            <rect x="51" y="27" width="15" height="14" rx="2.5" fill="#ffffff" />
            <rect x="14" y="44" width="15" height="14" rx="2.5" fill="#f6f9ff" />
            <rect x="32.5" y="44" width="15" height="14" rx="2.5" fill="#f6f9ff" />
            <rect x="51" y="44" width="15" height="14" rx="2.5" fill="#f6f9ff" />
            <rect x="14" y="24" width="33.5" height="3" rx="1.5" fill="#1c1917" />
            <rect x="47.5" y="27" width="3.5" height="31" rx="1.75" fill="#1c1917" />
            <circle cx="40" cy="51" r="5" fill="#e0530a" stroke="#ffffff" strokeWidth="1.5" />
            <circle cx="40" cy="17" r="5" fill="#2563eb" stroke="#ffffff" strokeWidth="1.5" />
          </svg>
        </div>
      );
    case "dots-and-boxes":
      return (
        <div className="w-full h-24 rounded-lg bg-[#faf9f6] border border-[#eeece6] flex items-center justify-center p-3">
          <svg className="w-20 h-20" viewBox="0 0 60 60" fill="none">
            <rect x="12" y="12" width="18" height="18" rx="2" fill="#e0530a" fillOpacity="0.25" stroke="#e0530a" strokeWidth="1" />
            <rect x="30" y="30" width="18" height="18" rx="2" fill="#2563eb" fillOpacity="0.25" stroke="#2563eb" strokeWidth="1" />
            <line x1="12" y1="12" x2="30" y2="12" stroke="#e0530a" strokeWidth="2.5" strokeLinecap="round" />
            <line x1="30" y1="12" x2="48" y2="12" stroke="#eeece6" strokeWidth="1.5" strokeDasharray="2 2" strokeLinecap="round" />
            <line x1="12" y1="30" x2="30" y2="30" stroke="#e0530a" strokeWidth="2.5" strokeLinecap="round" />
            <line x1="30" y1="30" x2="48" y2="30" stroke="#2563eb" strokeWidth="2.5" strokeLinecap="round" />
            <line x1="12" y1="48" x2="30" y2="48" stroke="#eeece6" strokeWidth="1.5" strokeDasharray="2 2" strokeLinecap="round" />
            <line x1="30" y1="48" x2="48" y2="48" stroke="#2563eb" strokeWidth="2.5" strokeLinecap="round" />
            <line x1="12" y1="12" x2="12" y2="30" stroke="#e0530a" strokeWidth="2.5" strokeLinecap="round" />
            <line x1="30" y1="12" x2="30" y2="30" stroke="#e0530a" strokeWidth="2.5" strokeLinecap="round" />
            <line x1="48" y1="12" x2="48" y2="30" stroke="#eeece6" strokeWidth="1.5" strokeDasharray="2 2" strokeLinecap="round" />
            <line x1="12" y1="30" x2="12" y2="48" stroke="#eeece6" strokeWidth="1.5" strokeDasharray="2 2" strokeLinecap="round" />
            <line x1="30" y1="30" x2="30" y2="48" stroke="#2563eb" strokeWidth="2.5" strokeLinecap="round" />
            <line x1="48" y1="30" x2="48" y2="48" stroke="#2563eb" strokeWidth="2.5" strokeLinecap="round" />
            {[12, 30, 48].map((y) =>
              [12, 30, 48].map((x) => (
                <circle key={`${x}-${y}`} cx={x} cy={y} r="2.5" fill="#1c1917" />
              ))
            )}
          </svg>
        </div>
      );
    case "ping-pong":
      return (
        <div className="w-full h-24 rounded-lg bg-[#faf9f6] border border-[#eeece6] flex items-center justify-center p-2">
          <svg className="w-auto h-20 max-w-full" viewBox="0 0 96 72" fill="none">
            {/* Table Surface Base */}
            <rect x="14" y="58" width="68" height="6" rx="3" fill="#7ac84c" stroke="#1c1917" strokeWidth="2.2" />
            <line x1="48" y1="58" x2="48" y2="64" stroke="#ffffff" strokeWidth="1.75" />

            {/* Net */}
            <rect x="44" y="47" width="8" height="12" rx="1.5" fill="#ffffff" stroke="#1c1917" strokeWidth="2" />
            <line x1="48" y1="47" x2="48" y2="59" stroke="#1c1917" strokeWidth="1" strokeOpacity="0.35" />
            <line x1="44" y1="53" x2="52" y2="53" stroke="#1c1917" strokeWidth="1" strokeOpacity="0.35" />

            {/* Blue Paddle (Left) */}
            <g transform="translate(29, 34) rotate(-18)">
              <rect x="-3" y="10" width="6" height="15" rx="2" fill="#1f2937" stroke="#1c1917" strokeWidth="2.2" />
              <circle cx="0" cy="0" r="14" fill="#2563eb" stroke="#1c1917" strokeWidth="2.5" />
              <circle cx="-4" cy="-4" r="5" fill="#ffffff" fillOpacity="0.28" />
            </g>

            {/* Orange Paddle (Right) */}
            <g transform="translate(67, 34) rotate(18)">
              <rect x="-3" y="10" width="6" height="15" rx="2" fill="#1f2937" stroke="#1c1917" strokeWidth="2.2" />
              <circle cx="0" cy="0" r="14" fill="#e0530a" stroke="#1c1917" strokeWidth="2.5" />
              <circle cx="-4" cy="-4" r="5" fill="#ffffff" fillOpacity="0.28" />
            </g>

            {/* Ball & Rally Arc */}
            <path d="M 29 22 Q 48 4 67 22" fill="none" stroke="#1c1917" strokeWidth="1.75" strokeDasharray="3 2.5" strokeOpacity="0.35" />
            <line x1="41" y1="8" x2="38" y2="6" stroke="#1c1917" strokeWidth="1.5" strokeLinecap="round" strokeOpacity="0.35" />
            <line x1="55" y1="8" x2="58" y2="6" stroke="#1c1917" strokeWidth="1.5" strokeLinecap="round" strokeOpacity="0.35" />
            <circle cx="48" cy="16" r="5.5" fill="#ffffff" stroke="#1c1917" strokeWidth="2.2" />
            <circle cx="46.5" cy="14.5" r="1.5" fill="#ffffff" />
          </svg>
        </div>
      );
    case "knife-thrower":
      return (
        <div className="w-full h-24 rounded-lg bg-[#faf9f6] border border-[#eeece6] flex items-center justify-center p-2">
          <svg className="w-auto h-20 max-w-full" viewBox="0 0 96 72" fill="none">
            {/* Embedded Knife Left (Orange) */}
            <g transform="translate(35, 17) rotate(-45)">
              <polygon points="-2.5,-3 2.5,-3 0,6" fill="#e2e8f0" stroke="#1c1917" strokeWidth="1.8" />
              <rect x="-4.5" y="-5" width="9" height="2" rx="0.5" fill="#1c1917" />
              <rect x="-2.2" y="-14" width="4.4" height="9" rx="1" fill="#e0530a" stroke="#1c1917" strokeWidth="1.8" />
              <line x1="-2" y1="-10" x2="2" y2="-10" stroke="#1c1917" strokeWidth="1" />
              <circle cx="0" cy="-15" r="1.6" fill="#94a3b8" stroke="#1c1917" strokeWidth="1.5" />
            </g>

            {/* Embedded Knife Right (Blue) */}
            <g transform="translate(61, 17) rotate(45)">
              <polygon points="-2.5,-3 2.5,-3 0,6" fill="#e2e8f0" stroke="#1c1917" strokeWidth="1.8" />
              <rect x="-4.5" y="-5" width="9" height="2" rx="0.5" fill="#1c1917" />
              <rect x="-2.2" y="-14" width="4.4" height="9" rx="1" fill="#2563eb" stroke="#1c1917" strokeWidth="1.8" />
              <line x1="-2" y1="-10" x2="2" y2="-10" stroke="#1c1917" strokeWidth="1" />
              <circle cx="0" cy="-15" r="1.6" fill="#94a3b8" stroke="#1c1917" strokeWidth="1.5" />
            </g>

            {/* Wood Target Disk */}
            <circle cx="48" cy="29" r="18" fill="#78350f" stroke="#1c1917" strokeWidth="2.4" />
            <circle cx="48" cy="29" r="15" fill="#fde68a" stroke="#b45309" strokeWidth="1.2" />
            <circle cx="48" cy="29" r="11" fill="none" stroke="#d97706" strokeWidth="1.2" strokeDasharray="6 2 9 2" />
            <circle cx="48" cy="29" r="6.5" fill="none" stroke="#b45309" strokeWidth="1.2" />
            <circle cx="48" cy="29" r="3.2" fill="#ef4444" stroke="#1c1917" strokeWidth="1.5" />
            <circle cx="47" cy="28" r="0.8" fill="#ffffff" />

            {/* Flying Knife from Bottom */}
            <line x1="42" y1="53" x2="42" y2="65" stroke="#1c1917" strokeWidth="1.5" strokeLinecap="round" strokeOpacity="0.3" strokeDasharray="3 2" />
            <line x1="54" y1="53" x2="54" y2="65" stroke="#1c1917" strokeWidth="1.5" strokeLinecap="round" strokeOpacity="0.3" strokeDasharray="3 2" />
            <polygon points="48,43 51,53 45,53" fill="#f8fafc" stroke="#1c1917" strokeWidth="2" strokeLinejoin="round" />
            <line x1="48" y1="44" x2="48" y2="53" stroke="#cbd5e1" strokeWidth="1.2" />
            <rect x="43.5" y="53" width="9" height="2" rx="0.5" fill="#1c1917" />
            <rect x="45.8" y="55" width="4.4" height="10" rx="1" fill="#e0530a" stroke="#1c1917" strokeWidth="2" />
            <line x1="46" y1="59" x2="50" y2="59" stroke="#1c1917" strokeWidth="1" />
            <line x1="46" y1="62" x2="50" y2="62" stroke="#1c1917" strokeWidth="1" />
            <circle cx="48" cy="66.5" r="1.8" fill="#94a3b8" stroke="#1c1917" strokeWidth="1.6" />
          </svg>
        </div>
      );
    case "dodge-arena":
      return (
        <div className="w-full h-24 rounded-lg bg-[#0f172a] border border-[#334155] flex items-center justify-center p-2 relative overflow-hidden">
          <svg className="w-auto h-20 max-w-full" viewBox="0 0 96 72" fill="none">
            {/* Arena Grid */}
            <rect x="8" y="6" width="80" height="60" rx="8" fill="#111827" stroke="#334155" strokeWidth="1.5" />
            <line x1="8" y1="36" x2="88" y2="36" stroke="#1e293b" strokeWidth="1" strokeDasharray="4 3" />
            <line x1="48" y1="6" x2="48" y2="66" stroke="#1e293b" strokeWidth="1" strokeDasharray="4 3" />

            {/* Falling Strike Hazard Telegraph */}
            <circle cx="48" cy="36" r="14" fill="#ef4444" fillOpacity="0.2" stroke="#ef4444" strokeWidth="1.2" strokeDasharray="3 2" />
            <circle cx="48" cy="36" r="7" stroke="#f59e0b" strokeWidth="1.2" />
            <line x1="42" y1="36" x2="54" y2="36" stroke="#ef4444" strokeWidth="1" />
            <line x1="48" y1="30" x2="48" y2="42" stroke="#ef4444" strokeWidth="1" />

            {/* Sweeping Laser Beam at Top */}
            <line x1="10" y1="18" x2="86" y2="18" stroke="#ef4444" strokeWidth="2.5" strokeOpacity="0.8" />
            <line x1="10" y1="18" x2="86" y2="18" stroke="#ffffff" strokeWidth="1" strokeOpacity="0.9" />

            {/* Blue Player (Top-Right) */}
            <circle cx="72" cy="26" r="5" fill="#3b82f6" stroke="#ffffff" strokeWidth="1.2" />
            <circle cx="73" cy="27" r="1.5" fill="#ffffff" />

            {/* Orange Player (Bottom-Left) */}
            <circle cx="24" cy="48" r="5" fill="#f97316" stroke="#ffffff" strokeWidth="1.2" />
            <circle cx="23" cy="47" r="1.5" fill="#ffffff" />

            {/* Bouncing Hazard Orb */}
            <circle cx="32" cy="24" r="3.5" fill="#d97706" stroke="#fef08a" strokeWidth="1" />
          </svg>
        </div>
      );
    case "star-catcher":
      return (
        <div className="w-full h-24 rounded-lg bg-[#090d16] border border-[#1e293b] flex items-center justify-center p-2 relative overflow-hidden">
          <svg className="w-auto h-20 max-w-full" viewBox="0 0 96 72" fill="none">
            {/* Background stars */}
            <circle cx="16" cy="18" r="1" fill="#ffffff" fillOpacity="0.6" />
            <circle cx="82" cy="14" r="1.2" fill="#ffffff" fillOpacity="0.7" />
            <circle cx="24" cy="56" r="1" fill="#ffffff" fillOpacity="0.5" />
            <circle cx="80" cy="58" r="0.8" fill="#ffffff" fillOpacity="0.6" />
            <circle cx="50" cy="8" r="1" fill="#ffffff" fillOpacity="0.4" />

            {/* Glowing Golden Star in Center */}
            <g transform="translate(48, 36)">
              <circle cx="0" cy="0" r="10" fill="#f59e0b" fillOpacity="0.25" />
              <polygon
                points="0,-10 3,-3 10,-2 5,3 6,10 0,6 -6,10 -5,3 -10,-2 -3,-3"
                fill="#fbbf24"
                stroke="#d97706"
                strokeWidth="1.2"
              />
              <circle cx="0" cy="0" r="2.5" fill="#fffbeb" />
            </g>

            {/* Blue Spaceship (Top-Left soaring toward star) */}
            <g transform="translate(26, 22) rotate(38)">
              {/* Twin thruster flames */}
              <polygon points="-8,-3 -14,-3 -11,0" fill="#38bdf8" />
              <polygon points="-8,3 -14,3 -11,0" fill="#38bdf8" />
              {/* Hull */}
              <polygon points="12,0 -8,9 -4,0 -8,-9" fill="#2563eb" stroke="#1e293b" strokeWidth="1.5" />
              <polygon points="2,0 -4,3 -2,0 -4,-3" fill="#bfdbfe" />
            </g>

            {/* Orange Spaceship (Bottom-Right soaring toward star) */}
            <g transform="translate(70, 50) rotate(-142)">
              {/* Twin thruster flames */}
              <polygon points="-8,-3 -14,-3 -11,0" fill="#f97316" />
              <polygon points="-8,3 -14,3 -11,0" fill="#f97316" />
              {/* Hull */}
              <polygon points="12,0 -8,9 -4,0 -8,-9" fill="#e0530a" stroke="#1e293b" strokeWidth="1.5" />
              <polygon points="2,0 -4,3 -2,0 -4,-3" fill="#fed7aa" />
            </g>
          </svg>
        </div>
      );
    case "typing-race":
      return (
        <div className="w-full h-24 rounded-lg bg-[#0b1120] border border-[#1e293b] flex items-center justify-center p-2 relative overflow-hidden">
          <svg className="w-auto h-20 max-w-full" viewBox="0 0 96 72" fill="none">
            {/* Asphalt lanes */}
            <rect x="0" y="8" width="96" height="26" fill="#0f172a" />
            <rect x="0" y="38" width="96" height="26" fill="#0f172a" />
            <line x1="0" y1="36" x2="96" y2="36" stroke="#334155" strokeWidth="2" strokeDasharray="6 4" />
            {/* Checkered Finish Line on Right */}
            <g transform="translate(86, 8)">
              <rect x="0" y="0" width="4" height="6" fill="#ffffff" />
              <rect x="4" y="0" width="4" height="6" fill="#000000" />
              <rect x="0" y="6" width="4" height="6" fill="#000000" />
              <rect x="4" y="6" width="4" height="6" fill="#ffffff" />
              <rect x="0" y="12" width="4" height="6" fill="#ffffff" />
              <rect x="4" y="12" width="4" height="6" fill="#000000" />
              <rect x="0" y="18" width="4" height="6" fill="#000000" />
              <rect x="4" y="18" width="4" height="6" fill="#ffffff" />
              <rect x="0" y="24" width="4" height="6" fill="#ffffff" />
              <rect x="4" y="24" width="4" height="6" fill="#000000" />
              <rect x="0" y="30" width="4" height="6" fill="#000000" />
              <rect x="4" y="30" width="4" height="6" fill="#ffffff" />
              <rect x="0" y="36" width="4" height="6" fill="#ffffff" />
              <rect x="4" y="36" width="4" height="6" fill="#000000" />
              <rect x="0" y="42" width="4" height="6" fill="#000000" />
              <rect x="4" y="42" width="4" height="6" fill="#ffffff" />
              <rect x="0" y="48" width="4" height="6" fill="#ffffff" />
              <rect x="4" y="48" width="4" height="6" fill="#000000" />
            </g>
            {/* Orange Car (Top Lane) */}
            <g transform="translate(56, 17)">
              <polygon points="-8,4 -14,4 -10,0" fill="#fbbf24" />
              <rect x="-6" y="-3" width="22" height="10" rx="3" fill="#ea580c" stroke="#f97316" strokeWidth="1" />
              <rect x="4" y="-1" width="7" height="6" rx="1.5" fill="#1e293b" />
              <rect x="-4" y="-5" width="4" height="2" fill="#0f172a" />
              <rect x="10" y="-5" width="4" height="2" fill="#0f172a" />
              <rect x="-4" y="7" width="4" height="2" fill="#0f172a" />
              <rect x="10" y="7" width="4" height="2" fill="#0f172a" />
            </g>
            {/* Blue Car (Bottom Lane) */}
            <g transform="translate(36, 47)">
              <polygon points="-8,4 -14,4 -10,0" fill="#38bdf8" />
              <rect x="-6" y="-3" width="22" height="10" rx="3" fill="#2563eb" stroke="#3b82f6" strokeWidth="1" />
              <rect x="4" y="-1" width="7" height="6" rx="1.5" fill="#1e293b" />
              <rect x="-4" y="-5" width="4" height="2" fill="#0f172a" />
              <rect x="10" y="-5" width="4" height="2" fill="#0f172a" />
              <rect x="-4" y="7" width="4" height="2" fill="#0f172a" />
              <rect x="10" y="7" width="4" height="2" fill="#0f172a" />
            </g>
            {/* Typing letter indicator */}
            <rect x="8" y="27" width="16" height="16" rx="3" fill="#1e293b" stroke="#38bdf8" strokeWidth="1" />
            <text x="16" y="39" textAnchor="middle" fill="#38bdf8" fontSize="10" fontWeight="bold" fontFamily="monospace">W</text>
          </svg>
        </div>
      );
    case "light-fingers":
      return (
        <div className="w-full h-24 rounded-lg bg-[#faf9f6] border border-[#eeece6] flex items-center justify-center p-2 relative overflow-hidden">
          <svg className="w-auto h-20 max-w-full" viewBox="0 0 96 72" fill="none">
            {/* Top Vault Bar (Blue) */}
            <rect x="18" y="4" width="60" height="6" rx="2" fill="#1e293b" />
            <rect x="22" y="8" width="52" height="2" fill="#2563eb" />

            {/* Bottom Vault Bar (Orange) */}
            <rect x="18" y="62" width="60" height="6" rx="2" fill="#1e293b" />
            <rect x="22" y="62" width="52" height="2" fill="#e0530a" />

            {/* Blue Arm from Top */}
            <line x1="38" y1="10" x2="38" y2="24" stroke="#2563eb" strokeWidth="2.5" strokeLinecap="round" />
            <circle cx="38" cy="25" r="4.5" fill="#1e293b" stroke="#2563eb" strokeWidth="1.5" />

            {/* Orange Arm from Bottom */}
            <line x1="58" y1="62" x2="58" y2="48" stroke="#e0530a" strokeWidth="2.5" strokeLinecap="round" />
            <circle cx="58" cy="47" r="4.5" fill="#1e293b" stroke="#e0530a" strokeWidth="1.5" />

            {/* Cash Banknote in Center */}
            <rect x="32" y="27" width="32" height="18" rx="2.5" fill="#15803d" stroke="#14532d" strokeWidth="1.5" />
            <rect x="34" y="29" width="28" height="14" rx="1.5" fill="none" stroke="#86efac" strokeWidth="0.8" />
            <circle cx="48" cy="36" r="4.5" fill="#166534" stroke="#86efac" strokeWidth="0.8" />
            <text x="48" y="39.5" textAnchor="middle" fill="#f0fdf4" fontSize="8" fontWeight="bold">$</text>

            {/* Gold Coin Left */}
            <circle cx="25" cy="38" r="7.5" fill="#f59e0b" stroke="#b45309" strokeWidth="1.5" />
            <circle cx="25" cy="38" r="5" fill="#fbbf24" stroke="#fde047" strokeWidth="0.8" />
            <text x="25" y="41" textAnchor="middle" fill="#78350f" fontSize="7" fontWeight="bold">1</text>

            {/* Gold Coin Right */}
            <circle cx="71" cy="34" r="7.5" fill="#f59e0b" stroke="#b45309" strokeWidth="1.5" />
            <circle cx="71" cy="34" r="5" fill="#fbbf24" stroke="#fde047" strokeWidth="0.8" />
            <text x="71" y="37" textAnchor="middle" fill="#78350f" fontSize="7" fontWeight="bold">1</text>
          </svg>
        </div>
      );
    case "chain-reaction":
      return (
        <div className="w-full h-24 rounded-lg bg-[#faf9f6] border border-[#eeece6] flex items-center justify-center p-2">
          <ChainReactionLogoSvg className="w-auto h-20 max-w-full" />
        </div>
      );
    case "mini-golf-duel":
      return (
        <div className="w-full h-24 rounded-lg bg-[#faf9f6] border border-[#eeece6] flex items-center justify-center p-2">
          <MiniGolfDuelLogoSvg className="w-auto h-20 max-w-full" />
        </div>
      );
    case "uno-no-mercy":
      return (
        <div className="w-full h-24 rounded-lg bg-[#faf9f6] border border-[#eeece6] flex items-center justify-center p-2">
          <UnoNoMercyLogoSvg className="w-auto h-20 max-w-full" />
        </div>
      );
    default:
      return (
        <div className="w-full h-24 rounded-lg bg-[#faf9f6] border border-[#eeece6] flex items-center justify-center text-[#9c978e]">
          <svg className="w-7 h-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5}>
            <rect x="4" y="6" width="16" height="12" rx="3" />
            <line x1="8" y1="12" x2="11" y2="12" />
            <line x1="9.5" y1="10.5" x2="9.5" y2="13.5" />
            <circle cx="15.5" cy="12" r="1" fill="currentColor" />
          </svg>
        </div>
      );
  }
}

export function GameCard({ game, className = "" }: GameCardProps) {
  const isAvailable = game.status === "available";
  const href = `/games/${game.id}`;

  const CardWrapper = isAvailable ? Link : "div";
  const wrapperProps = isAvailable
    ? {
        href,
        onClick: () => {
          soundManager.play("buttonClick");
          resetManualFullscreenExit();
          void enterFullscreen();
        },
        className:
          `group flex flex-col justify-between p-4 sm:p-5 rounded-xl bg-white border border-[#e6e3dc] hover:border-[#1c1917] hover:shadow-sm transition-all duration-150 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1c1917] ${className}`.trim(),
      }
    : {
        className:
          `flex flex-col justify-between p-4 sm:p-5 rounded-xl bg-[#faf9f6] border border-[#eeece6] opacity-65 cursor-not-allowed select-none ${className}`.trim(),
      };

  return (
    // @ts-expect-error dynamic polymorphic link or div
    <CardWrapper {...wrapperProps} aria-label={`${game.title} - ${isAvailable ? "Play" : "Coming Soon"}`}>
      <div>
        {/* Simple tactile illustration */}
        <GameIllustration id={game.id} />

        {/* Metadata & Title */}
        <div className="mt-3.5 flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-[#6b665f] tracking-wide">
            {game.category === "board" ? "Board Game" : game.category === "arcade" ? "Arcade" : "Random Royale"}
          </span>

          {!isAvailable ? (
            <span className="text-[11px] font-normal text-[#9c978e]">
              Coming soon
            </span>
          ) : (
            <span className="text-[11px] font-medium text-[#1c1917] group-hover:underline">
              Play →
            </span>
          )}
        </div>

        <h3 className="mt-1 text-base font-semibold text-[#1c1917] tracking-tight">
          {game.title}
        </h3>

        <p className="mt-1 text-xs text-[#6b665f] line-clamp-2 leading-relaxed font-normal">
          {game.shortDescription}
        </p>
      </div>

      {/* Subtle footer */}
      <div className="mt-4 pt-3 border-t border-[#f0eee9] flex items-center justify-between text-[11px] text-[#9c978e]">
        <span>{game.id === "spin-wheel" ? "Random selection" : game.engine === "react-dom" ? "Turn-based" : "2D Physics"}</span>
        <span className="flex items-center gap-1">
          {game.supportedModes.includes("pvp-bot") && <span>• Solo Bot</span>}
          {game.supportedModes.includes("local-2p") && <span>• 2-Player</span>}
          {game.id === "uno-no-mercy" && <span>• 2-6 Online</span>}
        </span>
      </div>
    </CardWrapper>
  );
}
