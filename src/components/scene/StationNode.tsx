"use client";

import React, { useState } from "react";
import { motion } from "framer-motion";
import { ArrowUpRight } from "lucide-react";
import { IST_SPRING, StationConfig, StationId } from "./sceneConfig";

export interface StationLiveSummary {
  badge?: string;
  badgeTone?: "live" | "amber" | "neutral";
  metricLabel?: string;
  metricValue?: string;
}

interface StationNodeProps {
  station: StationConfig;
  summary: StationLiveSummary;
  isDimmed: boolean;
  isSessionLive?: boolean;
  skipEntranceDelay?: boolean;
  onSelect: (id: StationId) => void;
  onHoverChange: (id: StationId | null) => void;
}

function StationIllustration({
  id,
  hovered,
  isLive,
}: {
  id: StationId;
  hovered: boolean;
  isLive?: boolean;
}) {
  switch (id) {
    case "session": {
      const accent = isLive ? "#2e8b8b" : "#d4943a";
      return (
        <svg viewBox="0 0 48 48" className="h-11 w-11 shrink-0" aria-hidden="true">
          {/* Outer architectural chronometer bezel */}
          <circle
            cx="24"
            cy="25"
            r="16"
            fill="none"
            stroke="#ece7dd"
            strokeOpacity="0.18"
            strokeWidth="1.2"
          />
          {/* Top crown stem */}
          <line x1="24" y1="5" x2="24" y2="9" stroke={accent} strokeWidth="1.4" strokeLinecap="round" />
          <line x1="20" y1="5" x2="28" y2="5" stroke={accent} strokeWidth="1.4" strokeLinecap="round" />
          {/* Cardinal dial ticks */}
          <g stroke="#ece7dd" strokeOpacity="0.4" strokeWidth="1.2" strokeLinecap="round">
            <line x1="24" y1="11.5" x2="24" y2="14" />
            <line x1="37.5" y1="25" x2="35" y2="25" />
            <line x1="24" y1="38.5" x2="24" y2="36" />
            <line x1="10.5" y1="25" x2="13" y2="25" />
          </g>
          {/* Active progress arc */}
          <motion.circle
            cx="24"
            cy="25"
            r="16"
            fill="none"
            stroke={accent}
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeDasharray="100.5"
            initial={false}
            animate={{
              strokeDashoffset: hovered ? 28 : isLive ? 42 : 68,
              opacity: hovered || isLive ? 0.95 : 0.45,
            }}
            transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
            style={{ transformOrigin: "24px 25px", rotate: -90 }}
          />
          {/* Minute hand */}
          <motion.line
            x1="24"
            y1="25"
            x2="24"
            y2="16.5"
            stroke="#ece7dd"
            strokeWidth="1.6"
            strokeLinecap="round"
            initial={false}
            animate={{ rotate: hovered ? 32 : 0 }}
            transition={{ type: "spring", stiffness: 220, damping: 22 }}
            style={{ transformOrigin: "24px 25px" }}
          />
          {/* Second hand ticks smoothly on hover */}
          <motion.line
            x1="24"
            y1="25"
            x2="32.5"
            y2="25"
            stroke={accent}
            strokeWidth="1.35"
            strokeLinecap="round"
            initial={false}
            animate={{ rotate: hovered ? 118 : isLive ? 48 : 15 }}
            transition={{ type: "spring", stiffness: 180, damping: 18 }}
            style={{ transformOrigin: "24px 25px" }}
          />
          <circle cx="24" cy="25" r="2" fill={accent} />
        </svg>
      );
    }

    case "cooldown": {
      // Stylized Turkish ince belli tea glass + rising architectural steam lines
      return (
        <svg viewBox="0 0 48 48" className="h-11 w-11 shrink-0" aria-hidden="true">
          {/* Saucer baseline */}
          <line
            x1="12"
            y1="40"
            x2="36"
            y2="40"
            stroke="#ece7dd"
            strokeOpacity="0.35"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
          {/* Ince belli tulip tea glass silhouette */}
          <path
            d="M 16.5 19 C 18.8 24, 19.2 27.5, 16.2 33 C 14.8 35.8, 16.4 38.8, 24 38.8 C 31.6 38.8, 33.2 35.8, 31.8 33 C 28.8 27.5, 29.2 24, 31.5 19 Z"
            fill="#1b232e"
            stroke="#ece7dd"
            strokeOpacity="0.52"
            strokeWidth="1.25"
            strokeLinejoin="round"
          />
          {/* Warm amber tea level inside glass */}
          <motion.path
            d="M 18.4 26.5 C 21 27.4, 27 27.4, 29.6 26.5 C 29.8 29.2, 31.8 32.8, 30.8 35.5 C 29.6 37.6, 18.4 37.6, 17.2 35.5 C 16.2 32.8, 18.2 29.2, 18.4 26.5 Z"
            fill="#d4943a"
            initial={false}
            animate={{ fillOpacity: hovered ? 0.36 : 0.22 }}
            transition={{ duration: 0.35 }}
          />
          {/* Rising steam ribbons animate on hover */}
          <motion.path
            d="M 19.5 15 C 18 12.2, 21 10, 19.5 7"
            fill="none"
            stroke="#d4943a"
            strokeWidth="1.25"
            strokeLinecap="round"
            initial={false}
            animate={{
              y: hovered ? -2.5 : 0,
              opacity: hovered ? 0.95 : 0.42,
              pathLength: hovered ? 1 : 0.65,
            }}
            transition={{ duration: 0.48, ease: "easeOut" }}
          />
          <motion.path
            d="M 24 14.5 C 22.5 11.4, 25.5 8.8, 24 5.5"
            fill="none"
            stroke="#ece7dd"
            strokeWidth="1.25"
            strokeLinecap="round"
            initial={false}
            animate={{
              y: hovered ? -3.2 : 0,
              opacity: hovered ? 0.85 : 0.35,
              pathLength: hovered ? 1 : 0.6,
            }}
            transition={{ duration: 0.55, delay: 0.05, ease: "easeOut" }}
          />
          <motion.path
            d="M 28.5 15 C 27 12.2, 30 10, 28.5 7"
            fill="none"
            stroke="#d4943a"
            strokeWidth="1.25"
            strokeLinecap="round"
            initial={false}
            animate={{
              y: hovered ? -2.2 : 0,
              opacity: hovered ? 0.9 : 0.38,
              pathLength: hovered ? 1 : 0.65,
            }}
            transition={{ duration: 0.5, delay: 0.1, ease: "easeOut" }}
          />
        </svg>
      );
    }

    case "hand-lab": {
      // Featured: Architectural drafting reticle framing two fanning poker cards
      return (
        <svg viewBox="0 0 56 52" className="h-12 w-12 shrink-0" aria-hidden="true">
          {/* Corner drafting brackets */}
          <g stroke="#d4943a" strokeOpacity={hovered ? "0.85" : "0.48"} strokeWidth="1.25" fill="none">
            <path d="M 6 14 L 6 7 L 13 7" />
            <path d="M 43 7 L 50 7 L 50 14" />
            <path d="M 6 38 L 6 45 L 13 45" />
            <path d="M 43 45 L 50 45 L 50 38" />
          </g>

          {/* Back card */}
          <motion.g
            initial={false}
            animate={{
              rotate: hovered ? -12 : -5,
              x: hovered ? -2.5 : 0,
            }}
            transition={{ type: "spring", stiffness: 260, damping: 24 }}
            style={{ transformOrigin: "26px 34px" }}
          >
            <rect
              x="16"
              y="12"
              width="17"
              height="24"
              rx="2.5"
              fill="#151b23"
              stroke="#ece7dd"
              strokeOpacity="0.45"
              strokeWidth="1.2"
            />
            <text
              x="20"
              y="21"
              fill="#ece7dd"
              fillOpacity="0.65"
              fontSize="7"
              fontFamily="var(--font-mono), monospace"
              fontWeight="600"
            >
              A
            </text>
          </motion.g>

          {/* Front card */}
          <motion.g
            initial={false}
            animate={{
              rotate: hovered ? 10 : 4,
              x: hovered ? 2.5 : 0,
            }}
            transition={{ type: "spring", stiffness: 260, damping: 24 }}
            style={{ transformOrigin: "30px 34px" }}
          >
            <rect
              x="23"
              y="14"
              width="17"
              height="24"
              rx="2.5"
              fill="#1b232e"
              stroke="#d4943a"
              strokeOpacity="0.88"
              strokeWidth="1.35"
            />
            {/* Minimalist geometric spade mark */}
            <path
              d="M 31.5 21.5 C 31.5 21.5, 27.5 25.5, 27.5 28 C 27.5 29.4, 28.7 30.2, 30 30.2 C 30.6 30.2, 31.1 29.9, 31.5 29.4 C 31.9 29.9, 32.4 30.2, 33 30.2 C 34.3 30.2, 35.5 29.4, 35.5 28 C 35.5 25.5, 31.5 21.5, 31.5 21.5 Z M 30.6 30.3 L 30.2 32.6 L 32.8 32.6 L 32.4 30.3 Z"
              fill="#d4943a"
            />
          </motion.g>

          {/* Analytical copper horizontal scan hairline */}
          <motion.line
            x1="11"
            y1="26"
            x2="45"
            y2="26"
            stroke="#d4943a"
            strokeWidth="1"
            strokeDasharray="2 2"
            initial={false}
            animate={{
              y: hovered ? 7 : -7,
              opacity: hovered ? 0.85 : 0.28,
            }}
            transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          />
        </svg>
      );
    }

    case "leaks": {
      // Precision EV vs Actual curve chart with animated drawing line
      return (
        <svg viewBox="0 0 48 48" className="h-11 w-11 shrink-0" aria-hidden="true">
          {/* Drafting axes */}
          <path
            d="M 9 11 L 9 37 L 40 37"
            fill="none"
            stroke="#ece7dd"
            strokeOpacity="0.28"
            strokeWidth="1.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Subtle grid hairlines */}
          <line x1="9" y1="20" x2="39" y2="20" stroke="#ece7dd" strokeOpacity="0.08" strokeDasharray="2 3" />
          <line x1="9" y1="28.5" x2="39" y2="28.5" stroke="#ece7dd" strokeOpacity="0.08" strokeDasharray="2 3" />

          {/* Baseline actual line */}
          <motion.path
            d="M 11 33 L 18 28 L 24 31 L 31 23 L 38 25"
            fill="none"
            stroke="#ece7dd"
            strokeOpacity="0.48"
            strokeWidth="1.3"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={false}
            animate={{ pathLength: hovered ? 1 : 0.82 }}
            transition={{ duration: 0.45, ease: "easeOut" }}
          />

          {/* Amber EV benchmark line draws sharply on hover */}
          <motion.path
            d="M 11 32 L 18 24 L 25 22 L 32 16 L 38 13"
            fill="none"
            stroke="#d4943a"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={false}
            animate={{ pathLength: hovered ? 1 : 0.55 }}
            transition={{ duration: 0.52, ease: [0.22, 1, 0.36, 1] }}
          />

          {/* Focal leak node */}
          <motion.circle
            cx="32"
            cy="16"
            r="2.4"
            fill="#d4943a"
            initial={false}
            animate={{ scale: hovered ? 1.35 : 0.9, opacity: hovered ? 1 : 0.6 }}
            transition={{ type: "spring", stiffness: 300, damping: 20 }}
            style={{ transformOrigin: "32px 16px" }}
          />
        </svg>
      );
    }

    case "preflop": {
      // Mini 4x4 range matrix + two tucked cards opening on hover
      const cells = [
        [1, 1, 1, 0.45],
        [0.65, 1, 0.5, 0.12],
        [0.2, 0.45, 0.9, 0.12],
        [0.12, 0.12, 0.18, 0.85],
      ];
      return (
        <svg viewBox="0 0 48 48" className="h-11 w-11 shrink-0" aria-hidden="true">
          {/* Two cards tucked behind top-right that fan open on hover */}
          <motion.rect
            x="24"
            y="8"
            width="12"
            height="16"
            rx="1.8"
            fill="#1b232e"
            stroke="#ece7dd"
            strokeOpacity="0.4"
            strokeWidth="1.1"
            initial={false}
            animate={{
              rotate: hovered ? -10 : 0,
              x: hovered ? -2 : 0,
              y: hovered ? -2 : 2,
              opacity: hovered ? 0.95 : 0.45,
            }}
            transition={{ type: "spring", stiffness: 260, damping: 22 }}
            style={{ transformOrigin: "30px 24px" }}
          />
          <motion.rect
            x="28"
            y="9"
            width="12"
            height="16"
            rx="1.8"
            fill="#1b232e"
            stroke="#d4943a"
            strokeOpacity="0.85"
            strokeWidth="1.2"
            initial={false}
            animate={{
              rotate: hovered ? 14 : 3,
              x: hovered ? 2.5 : 0,
              y: hovered ? -2.5 : 2,
              opacity: hovered ? 1 : 0.6,
            }}
            transition={{ type: "spring", stiffness: 260, damping: 22 }}
            style={{ transformOrigin: "30px 24px" }}
          />

          {/* 4x4 Range Matrix plate */}
          <rect
            x="9"
            y="16"
            width="24"
            height="24"
            rx="2.5"
            fill="#121821"
            stroke="#ece7dd"
            strokeOpacity="0.28"
            strokeWidth="1.15"
          />
          {cells.map((row, r) =>
            row.map((weight, c) => {
              const isDiag = r === c;
              const fill = weight >= 0.8 ? "#d4943a" : "#ece7dd";
              return (
                <motion.rect
                  key={`${r}-${c}`}
                  x={11.5 + c * 5}
                  y={18.5 + r * 5}
                  width="3.8"
                  height="3.8"
                  rx="0.7"
                  fill={fill}
                  initial={false}
                  animate={{
                    fillOpacity: hovered
                      ? Math.min(1, weight + (isDiag ? 0.15 : 0.1))
                      : weight * 0.72,
                  }}
                  transition={{ duration: 0.3, delay: (r + c) * 0.025 }}
                />
              );
            })
          )}
        </svg>
      );
    }

    case "study": {
      // Geometric GTO decision-tree compass branching into 3 tactical nodes
      return (
        <svg viewBox="0 0 48 48" className="h-11 w-11 shrink-0" aria-hidden="true">
          {/* Branches */}
          <motion.path
            d="M 11 24 C 19 24, 21 13, 33 13"
            fill="none"
            stroke="#d4943a"
            strokeWidth="1.45"
            strokeLinecap="round"
            initial={false}
            animate={{ pathLength: hovered ? 1 : 0.78, strokeOpacity: hovered ? 0.95 : 0.55 }}
            transition={{ duration: 0.42 }}
          />
          <motion.path
            d="M 11 24 L 33 24"
            fill="none"
            stroke="#ece7dd"
            strokeWidth="1.3"
            strokeLinecap="round"
            initial={false}
            animate={{ pathLength: hovered ? 1 : 0.85, strokeOpacity: hovered ? 0.75 : 0.35 }}
            transition={{ duration: 0.38, delay: 0.04 }}
          />
          <motion.path
            d="M 11 24 C 19 24, 21 35, 33 35"
            fill="none"
            stroke="#ece7dd"
            strokeWidth="1.2"
            strokeLinecap="round"
            initial={false}
            animate={{ pathLength: hovered ? 1 : 0.72, strokeOpacity: hovered ? 0.6 : 0.25 }}
            transition={{ duration: 0.45, delay: 0.08 }}
          />

          {/* Root decision diamond */}
          <rect
            x="7.5"
            y="20.5"
            width="7"
            height="7"
            rx="1"
            transform="rotate(45 11 24)"
            fill="#151b23"
            stroke="#d4943a"
            strokeWidth="1.4"
          />

          {/* Terminal action nodes */}
          <motion.circle
            cx="35.5"
            cy="13"
            r="3"
            fill="#d4943a"
            initial={false}
            animate={{ scale: hovered ? 1.25 : 0.95 }}
            transition={{ type: "spring", stiffness: 280, damping: 20 }}
            style={{ transformOrigin: "35.5px 13px" }}
          />
          <motion.circle
            cx="35.5"
            cy="24"
            r="2.5"
            fill="#1b232e"
            stroke="#ece7dd"
            strokeWidth="1.3"
            initial={false}
            animate={{ scale: hovered ? 1.2 : 1 }}
            transition={{ type: "spring", stiffness: 280, damping: 20 }}
            style={{ transformOrigin: "35.5px 24px" }}
          />
          <motion.circle
            cx="35.5"
            cy="35"
            r="2.2"
            fill="#1b232e"
            stroke="#ece7dd"
            strokeOpacity="0.6"
            strokeWidth="1.2"
            initial={false}
            animate={{ scale: hovered ? 1.15 : 0.95 }}
            transition={{ type: "spring", stiffness: 280, damping: 20 }}
            style={{ transformOrigin: "35.5px 35px" }}
          />
        </svg>
      );
    }
  }
}

export default function StationNode({
  station,
  summary,
  isDimmed,
  isSessionLive,
  skipEntranceDelay = false,
  onSelect,
  onHoverChange,
}: StationNodeProps) {
  const [hovered, setHovered] = useState(false);

  const isFeatured = Boolean(station.featured);
  const badgeTone = summary.badgeTone || "neutral";
  const entranceDelay = skipEntranceDelay ? 0 : station.entranceDelay;

  return (
    <motion.button
      type="button"
      layoutId={`station-card-${station.id}`}
      onClick={() => onSelect(station.id)}
      onMouseEnter={() => {
        setHovered(true);
        onHoverChange(station.id);
      }}
      onMouseLeave={() => {
        setHovered(false);
        onHoverChange(null);
      }}
      onFocus={() => {
        setHovered(true);
        onHoverChange(station.id);
      }}
      onBlur={() => {
        setHovered(false);
        onHoverChange(null);
      }}
      initial={skipEntranceDelay ? false : { opacity: 0, y: 18, scale: 0.96 }}
      animate={{
        opacity: isDimmed ? 0.25 : 1,
        y: hovered ? -5 : 0,
        scale: isDimmed ? 0.97 : 1,
      }}
      transition={{
        opacity: { duration: 0.3, delay: isDimmed ? 0 : entranceDelay },
        y: hovered
          ? { type: "spring", stiffness: 320, damping: 26 }
          : { ...IST_SPRING, delay: isDimmed ? 0 : entranceDelay },
        scale: { ...IST_SPRING, delay: isDimmed ? 0 : entranceDelay },
        layout: IST_SPRING,
      }}
      className={`group relative w-full text-left rounded-xl border bg-[#151b23] transition-colors duration-200 focus:outline-none focus-visible:ring-1 focus-visible:ring-[#d4943a] ${
        isFeatured
          ? "p-4 md:p-5 border-[#d4943a]/40 hover:border-[#d4943a]/85 shadow-[0_18px_40px_rgba(0,0,0,0.45)]"
          : "p-3.5 md:p-4 border-[#ece7dd]/12 hover:border-[#d4943a]/65 shadow-[0_12px_30px_rgba(0,0,0,0.38)]"
      }`}
    >
      {/* Top copper hairline accent */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-4 top-0 h-px transition-opacity duration-200 ${
          isFeatured
            ? "bg-gradient-to-r from-transparent via-[#d4943a]/80 to-transparent opacity-100"
            : "bg-gradient-to-r from-transparent via-[#d4943a]/70 to-transparent opacity-0 group-hover:opacity-100"
        }`}
      />

      {/* Corner architectural registration ticks on featured block */}
      {isFeatured && (
        <>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -top-px -left-px h-2.5 w-2.5 border-t border-l border-[#d4943a]"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -top-px -right-px h-2.5 w-2.5 border-t border-r border-[#d4943a]"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-px -left-px h-2.5 w-2.5 border-b border-l border-[#d4943a]/60"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-px -right-px h-2.5 w-2.5 border-b border-r border-[#d4943a]/60"
          />
        </>
      )}

      {/* Header row: station code + status pill */}
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <span className="font-mono text-[10px] tracking-[0.16em] text-[#ece7dd]/45 uppercase">
          {station.code}
        </span>

        <div className="flex items-center gap-1.5">
          {summary.badge && (
            <span
              className={`inline-flex items-center gap-1.5 rounded px-1.5 py-0.5 font-mono text-[10px] tracking-wide border ${
                badgeTone === "live"
                  ? "bg-[#2e8b8b]/15 text-[#6fd3d3] border-[#2e8b8b]/50"
                  : badgeTone === "amber"
                  ? "bg-[#d4943a]/14 text-[#e3ad5e] border-[#d4943a]/40"
                  : "bg-[#0d1117]/70 text-[#ece7dd]/65 border-[#ece7dd]/12"
              }`}
            >
              {badgeTone === "live" && (
                <span className="h-1.5 w-1.5 rounded-full bg-[#2e8b8b] animate-pulse" />
              )}
              {summary.badge}
            </span>
          )}
          <ArrowUpRight className="h-3.5 w-3.5 text-[#ece7dd]/30 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#d4943a]" />
        </div>
      </div>

      {/* Main row: custom animated vector illustration + editorial typography */}
      <div className="flex items-start gap-3">
        <StationIllustration id={station.id} hovered={hovered} isLive={isSessionLive} />

        <div className="min-w-0 flex-1">
          <h2
            className={`font-semibold tracking-tight text-[#ece7dd] leading-tight transition-colors group-hover:text-white ${
              isFeatured ? "text-base md:text-[17px]" : "text-sm md:text-[15px]"
            }`}
          >
            {station.title}
          </h2>
          <p className="mt-1 text-[11px] leading-snug text-[#ece7dd]/55 line-clamp-2">
            {station.subtitle}
          </p>
        </div>
      </div>

      {/* Footer telemetry bar */}
      {(summary.metricLabel || summary.metricValue) && (
        <div className="mt-3 pt-2.5 border-t border-[#ece7dd]/8 flex items-center justify-between gap-2 font-mono text-[10px]">
          <span className="text-[#ece7dd]/40 truncate uppercase tracking-wider">
            {summary.metricLabel}
          </span>
          <span
            className={`tabular-nums font-medium shrink-0 ${
              badgeTone === "live"
                ? "text-[#6fd3d3]"
                : isFeatured
                ? "text-[#d4943a]"
                : "text-[#ece7dd]/85"
            }`}
          >
            {summary.metricValue}
          </span>
        </div>
      )}
    </motion.button>
  );
}
