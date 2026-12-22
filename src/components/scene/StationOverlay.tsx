"use client";

import React, { useEffect } from "react";
import { motion } from "framer-motion";
import { ArrowLeft, Database } from "lucide-react";
import { IST_SPRING, StationConfig, StationId } from "./sceneConfig";

interface StationOverlayProps {
  station: StationConfig;
  activeSubViewId: string;
  onSelectSubView: (subViewId: string) => void;
  onClose: () => void;
  onJumpToStation: (id: StationId) => void;
  onOpenDbModal: () => void;
  /** Disable ESC close when a nested dialog is open */
  disableEscape?: boolean;
  /** Live session mini indicator in header */
  isSessionLive: boolean;
  liveClockCompact: string;
  /** PT4 connection status label */
  dbLabel: string;
  dbTone: "live" | "amber" | "neutral";
  children: React.ReactNode;
}

export default function StationOverlay({
  station,
  activeSubViewId,
  onSelectSubView,
  onClose,
  onJumpToStation,
  onOpenDbModal,
  disableEscape = false,
  isSessionLive,
  liveClockCompact,
  dbLabel,
  dbTone,
  children,
}: StationOverlayProps) {
  // Close overlay with ESC key
  useEffect(() => {
    if (disableEscape) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [disableEscape, onClose]);

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-2.5 sm:p-4 md:p-6">
      {/* Lightweight architectural scrim (opacity only — no animated DOM blur for 60fps) */}
      <motion.div
        aria-hidden="true"
        onClick={onClose}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.24, ease: "easeOut" }}
        className="fixed inset-0 bg-[#0d1117]/82"
      />

      {/* Expanded station workspace morphing via shared layoutId */}
      <motion.section
        role="dialog"
        aria-modal="true"
        aria-label={station.title}
        layoutId={`station-card-${station.id}`}
        transition={IST_SPRING}
        className="relative z-10 flex h-full max-h-[94vh] w-full max-w-[1440px] flex-col overflow-hidden rounded-2xl border border-[#ece7dd]/15 bg-[#0f141c] shadow-[0_28px_80px_rgba(0,0,0,0.72)]"
      >
        {/* Copper architectural hairline across top */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#d4943a]/70 to-transparent"
        />

        {/* Compact Editorial Header */}
        <header className="shrink-0 border-b border-[#ece7dd]/10 bg-[#151b23] px-4 py-3 sm:px-6 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 sm:gap-4 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="group inline-flex items-center gap-2 rounded-lg border border-[#ece7dd]/14 bg-[#0d1117] px-3 py-1.5 text-xs font-medium text-[#ece7dd]/85 transition-colors hover:border-[#d4943a]/70 hover:text-[#ece7dd]"
            >
              <ArrowLeft className="h-3.5 w-3.5 text-[#d4943a] transition-transform duration-150 group-hover:-translate-x-0.5" />
              <span>Volver a IST</span>
              <kbd className="hidden sm:inline-block ml-1 rounded border border-[#ece7dd]/15 bg-[#151b23] px-1.5 py-0.5 font-mono text-[9px] text-[#ece7dd]/45">
                ESC
              </kbd>
            </button>

            <div className="h-5 w-px bg-[#ece7dd]/10 hidden sm:block" />

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-mono text-[10px] tracking-[0.16em] text-[#d4943a] uppercase">
                  {station.code}
                </span>
                <span className="text-[10px] font-mono text-[#ece7dd]/35 hidden md:inline">
                  · {station.shoreLabel}
                </span>
              </div>
              <h1 className="text-sm sm:text-base font-semibold text-[#ece7dd] truncate leading-tight">
                {station.title}
              </h1>
            </div>
          </div>

          {/* Contextual Sub-views (if station hosts companion module) + Live Telemetry */}
          <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
            {station.subViews && station.subViews.length > 1 && (
              <div className="flex items-center rounded-lg border border-[#ece7dd]/10 bg-[#0d1117] p-0.5">
                {station.subViews.map((sv) => {
                  const active = sv.id === activeSubViewId;
                  return (
                    <button
                      key={sv.id}
                      type="button"
                      onClick={() => onSelectSubView(sv.id)}
                      className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        active
                          ? "bg-[#1c2430] text-[#ece7dd] border border-[#d4943a]/40"
                          : "text-[#ece7dd]/50 hover:text-[#ece7dd]/85 border border-transparent"
                      }`}
                    >
                      {sv.label}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Live session clock quick-jump if active while inspecting another station */}
            {isSessionLive && station.id !== "session" && (
              <button
                type="button"
                onClick={() => onJumpToStation("session")}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#2e8b8b]/45 bg-[#2e8b8b]/12 px-2.5 py-1.5 font-mono text-[11px] tabular-nums text-[#76dada] hover:bg-[#2e8b8b]/20 transition-colors"
                title="Volver a la sesión en vivo"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-[#2e8b8b] animate-pulse" />
                <span>{liveClockCompact}</span>
              </button>
            )}

            {/* Discreet PT4 database pill */}
            <button
              type="button"
              onClick={onOpenDbModal}
              className="inline-flex items-center gap-2 rounded-lg border border-[#ece7dd]/10 bg-[#0d1117] px-2.5 py-1.5 text-[11px] text-[#ece7dd]/70 hover:border-[#d4943a]/50 hover:text-[#ece7dd] transition-colors"
              title="Configurar conexión con PokerTracker 4"
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  dbTone === "live"
                    ? "bg-[#2e8b8b]"
                    : dbTone === "amber"
                    ? "bg-[#d4943a]"
                    : "bg-[#ece7dd]/40"
                }`}
              />
              <span className="font-mono text-[10px] hidden sm:inline">{dbLabel}</span>
              <Database className="h-3.5 w-3.5 text-[#ece7dd]/45" />
            </button>
          </div>
        </header>

        {/* Scrollable Station Content Body */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 6 }}
          transition={{ duration: 0.24, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
          className="flex-1 overflow-y-auto px-4 py-5 sm:px-6 lg:px-8"
        >
          {children}
        </motion.div>
      </motion.section>
    </div>
  );
}
