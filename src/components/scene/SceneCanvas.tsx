"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AnimatePresence,
  LayoutGroup,
  motion,
  useMotionValue,
  useSpring,
  useTransform,
} from "framer-motion";
import { Database, LogOut } from "lucide-react";
import { logoutAction } from "@/app/login/actions";
import IstanbulBackdrop from "./IstanbulBackdrop";
import StationNode, { StationLiveSummary } from "./StationNode";
import StationOverlay from "./StationOverlay";
import {
  FLOW_CONNECTIONS,
  STATION_MAP,
  STATIONS,
  StationId,
} from "./sceneConfig";

interface SceneCanvasProps {
  selectedStationId: StationId | null;
  activeSubViewId: string;
  onSelectStation: (id: StationId) => void;
  onCloseStation: () => void;
  onSelectSubView: (subViewId: string) => void;
  stationSummaries: Record<StationId, StationLiveSummary>;
  isSessionLive: boolean;
  liveClockCompact: string;
  dbLabel: string;
  dbHandsLabel: string;
  dbTone: "live" | "amber" | "neutral";
  userEmail?: string;
  onOpenDbModal: () => void;
  disableEscape?: boolean;
  renderStationContent: (stationId: StationId, subViewId: string) => React.ReactNode;
}

export default function SceneCanvas({
  selectedStationId,
  activeSubViewId,
  onSelectStation,
  onCloseStation,
  onSelectSubView,
  stationSummaries,
  isSessionLive,
  liveClockCompact,
  dbLabel,
  dbHandsLabel,
  dbTone,
  userEmail,
  onOpenDbModal,
  disableEscape,
  renderStationContent,
}: SceneCanvasProps) {
  const [hoveredStationId, setHoveredStationId] = useState<StationId | null>(null);
  const [isDesktop, setIsDesktop] = useState(true);
  const [hasCompletedIntro, setHasCompletedIntro] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    const update = () => setIsDesktop(mq.matches);
    update();
    mq.addEventListener("change", update);
    const introTimer = window.setTimeout(() => setHasCompletedIntro(true), 1200);
    return () => {
      mq.removeEventListener("change", update);
      window.clearTimeout(introTimer);
    };
  }, []);

  // Normalized cursor motion values (-1..1) with smooth architectural spring damping
  const rawMouseX = useMotionValue(0);
  const rawMouseY = useMotionValue(0);
  const smoothMouseX = useSpring(rawMouseX, { stiffness: 75, damping: 24, mass: 0.6 });
  const smoothMouseY = useSpring(rawMouseY, { stiffness: 75, damping: 24, mass: 0.6 });

  // Subtle foreground parallax for the station constellation + flow lines
  const stationsParallaxX = useTransform(smoothMouseX, [-1, 1], [-8, 8]);
  const stationsParallaxY = useTransform(smoothMouseY, [-1, 1], [-4, 4]);

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (selectedStationId) return;
      const nx = (e.clientX / window.innerWidth) * 2 - 1;
      const ny = (e.clientY / window.innerHeight) * 2 - 1;
      rawMouseX.set(Math.max(-1, Math.min(1, nx)));
      rawMouseY.set(Math.max(-1, Math.min(1, ny)));
    },
    [rawMouseX, rawMouseY, selectedStationId]
  );

  const handlePointerLeave = useCallback(() => {
    rawMouseX.set(0);
    rawMouseY.set(0);
  }, [rawMouseX, rawMouseY]);

  const selectedStation = selectedStationId ? STATION_MAP[selectedStationId] : null;
  const isOverlayOpen = Boolean(selectedStation);

  return (
    <div
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className="relative h-screen w-screen overflow-hidden bg-[#0d1117] text-[#ece7dd] select-none"
    >
      {/* Multi-layer architectural Istanbul twilight scene (100% vector SVG + 2.5D parallax) */}
      <IstanbulBackdrop
        mouseX={smoothMouseX}
        mouseY={smoothMouseY}
        isDimmed={isOverlayOpen}
        isSessionLive={isSessionLive}
      />

      {/* Minimal Editorial Header Marks (NO classic navbar / NO horizontal links) */}
      <motion.div
        animate={{ opacity: isOverlayOpen ? 0.15 : 1 }}
        transition={{ duration: 0.25 }}
        className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-start justify-between px-5 pt-4 sm:px-7 sm:pt-5"
      >
        {/* Left: IST Architectural Monogram */}
        <div className="pointer-events-auto flex items-center gap-3.5">
          <svg
            width="32"
            height="32"
            viewBox="0 0 36 36"
            aria-label="IST Monogram"
            className="shrink-0"
          >
            <rect
              x="1"
              y="1"
              width="34"
              height="34"
              rx="6"
              fill="#151b23"
              stroke="#d4943a"
              strokeOpacity="0.45"
              strokeWidth="1"
            />
            {/* Minimal crescent & architectural bridge arch */}
            <path
              d="M 18 7 A 9 9 0 1 0 25 22 A 7 7 0 1 1 18 7 Z"
              fill="#ece7dd"
              fillOpacity="0.85"
            />
            <path
              d="M 7 26 Q 18 19, 29 26"
              fill="none"
              stroke="#d4943a"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </svg>

          <div>
            <div className="flex items-center gap-2.5">
              <span className="text-base sm:text-lg font-bold tracking-[0.22em] text-[#ece7dd]">
                IST
              </span>
              <span className="h-3 w-px bg-[#ece7dd]/20" />
              <span className="font-mono text-[10px] tracking-[0.14em] text-[#d4943a] uppercase">
                6-Max Cash · 100bb
              </span>
            </div>
            <p className="hidden sm:block font-mono text-[10px] tracking-[0.08em] text-[#ece7dd]/42">
              ESTACIÓN ESPACIAL DE PÓKER · BÓSFORO
            </p>
          </div>
        </div>

        {/* Right: Discreet PT4 Telemetry + Live Session Pulse */}
        <div className="pointer-events-auto flex items-center gap-2.5">
          {isSessionLive && (
            <button
              type="button"
              onClick={() => onSelectStation("session")}
              className="inline-flex items-center gap-2 rounded-lg border border-[#2e8b8b]/50 bg-[#151b23]/90 px-3 py-1.5 font-mono text-[11px] tabular-nums text-[#7adada] transition-colors hover:border-[#2e8b8b]"
              title="Sesión en vivo activa"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-[#2e8b8b] animate-pulse" />
              <span>LIVE {liveClockCompact}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenDbModal}
            className="group flex items-center gap-2.5 rounded-lg border border-[#ece7dd]/12 bg-[#151b23]/90 px-3 py-1.5 text-left transition-colors hover:border-[#d4943a]/55"
            title="Configurar conexión PokerTracker 4"
          >
            <span
              className={`h-2 w-2 rounded-full shrink-0 ${
                dbTone === "live"
                  ? "bg-[#2e8b8b]"
                  : dbTone === "amber"
                  ? "bg-[#d4943a]"
                  : "bg-[#ece7dd]/40"
              }`}
            />
            <div className="hidden sm:block leading-tight">
              <span className="block text-[11px] font-medium text-[#ece7dd]/88">
                {dbLabel}
              </span>
              <span className="block font-mono text-[9px] text-[#ece7dd]/45 tabular-nums">
                {dbHandsLabel}
              </span>
            </div>
            <Database className="h-3.5 w-3.5 text-[#ece7dd]/45 group-hover:text-[#d4943a] transition-colors" />
          </button>

          {userEmail && (
            <form action={logoutAction} className="flex items-center">
              <button
                type="submit"
                className="group flex items-center gap-2 rounded-lg border border-[#ece7dd]/12 bg-[#151b23]/90 px-2.5 py-1.5 text-left transition-colors hover:border-rose-500/45"
                title={`Sesión iniciada como ${userEmail} — Cerrar sesión`}
              >
                <span className="hidden lg:inline max-w-[140px] truncate font-mono text-[10px] text-[#ece7dd]/65 group-hover:text-[#ece7dd]">
                  {userEmail}
                </span>
                <LogOut className="h-3.5 w-3.5 text-[#ece7dd]/45 group-hover:text-rose-300 transition-colors" />
              </button>
            </form>
          )}
        </div>
      </motion.div>

      <LayoutGroup>
        {isDesktop ? (
          /* DESKTOP SPATIAL CONSTELLATION (100vw x 100vh, no scroll, curved flow paths + 6 stations) */
          <motion.main
            style={{ x: stationsParallaxX, y: stationsParallaxY }}
            className="relative z-10 h-full w-full will-change-transform"
          >
            {/* Subtle Architectural Shore Axis Labels */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: isOverlayOpen ? 0 : 1 }}
              transition={{ duration: 0.6, delay: hasCompletedIntro ? 0 : 0.45 }}
              className="pointer-events-none absolute inset-x-0 top-[11.5%] flex items-center"
            >
              <div className="absolute left-[18.5%] -translate-x-1/2 flex items-center gap-2 font-mono text-[9.5px] tracking-[0.2em] text-[#ece7dd]/35 uppercase whitespace-nowrap">
                <span className="h-px w-4 bg-[#ece7dd]/20" />
                <span>Orilla Izquierda · Operativa</span>
                <span className="h-px w-4 bg-[#ece7dd]/20" />
              </div>
              <div className="absolute left-[50%] -translate-x-1/2 flex items-center gap-2 font-mono text-[9.5px] tracking-[0.2em] text-[#d4943a]/65 uppercase whitespace-nowrap">
                <span className="h-px w-5 bg-[#d4943a]/40" />
                <span>Eje Principal · Bósforo</span>
                <span className="h-px w-5 bg-[#d4943a]/40" />
              </div>
              <div className="absolute left-[81.5%] -translate-x-1/2 flex items-center gap-2 font-mono text-[9.5px] tracking-[0.2em] text-[#ece7dd]/35 uppercase whitespace-nowrap">
                <span className="h-px w-4 bg-[#ece7dd]/20" />
                <span>Orilla Derecha · Estudio</span>
                <span className="h-px w-4 bg-[#ece7dd]/20" />
              </div>
            </motion.div>

            {/* Curved Flow Connections Layer (locked to station normalized coordinates 1000x600) */}
            <svg
              viewBox="0 0 1000 600"
              preserveAspectRatio="none"
              aria-hidden="true"
              className={`pointer-events-none absolute inset-0 h-full w-full transition-opacity duration-300 ${
                isOverlayOpen ? "opacity-10" : "opacity-100"
              }`}
            >
              {FLOW_CONNECTIONS.map((conn) => {
                const isHighlighted =
                  hoveredStationId !== null &&
                  (conn.from === hoveredStationId || conn.to === hoveredStationId);
                const isLiveFlow =
                  isSessionLive && (conn.from === "session" || conn.to === "session");
                const pulseStroke = isLiveFlow ? "#2e8b8b" : "#d4943a";

                return (
                  <g key={conn.id}>
                    {/* Base architectural hairline curve */}
                    <motion.path
                      d={conn.path}
                      fill="none"
                      stroke={isHighlighted ? pulseStroke : "#ece7dd"}
                      strokeWidth={conn.primary ? 1.5 : 1}
                      strokeDasharray={conn.primary ? undefined : "3 5"}
                      vectorEffect="non-scaling-stroke"
                      initial={{ pathLength: 0, strokeOpacity: 0 }}
                      animate={{
                        pathLength: 1,
                        strokeOpacity: isHighlighted
                          ? 0.52
                          : conn.primary
                          ? 0.24
                          : 0.13,
                      }}
                      transition={{
                        pathLength: { duration: 1.05, delay: 0.45, ease: [0.22, 1, 0.36, 1] },
                        strokeOpacity: { duration: 0.25 },
                      }}
                    />

                    {/* Continuous subtle luminous pulse traveling along curve (strokeDashoffset) */}
                    <path
                      d={conn.path}
                      fill="none"
                      pathLength={100}
                      stroke={pulseStroke}
                      strokeWidth={conn.primary ? 2 : 1.4}
                      strokeLinecap="round"
                      strokeDasharray="11 89"
                      strokeOpacity={isHighlighted ? 0.92 : conn.primary ? 0.65 : 0.42}
                      vectorEffect="non-scaling-stroke"
                      className="ist-flow-pulse"
                      style={{
                        animationDuration: `${conn.pulseDuration}s`,
                        animationDelay: `-${conn.pulseDelay}s`,
                      }}
                    />
                  </g>
                );
              })}
            </svg>

            {/* 6 Positioned Spatial Station Blocks */}
            {STATIONS.map((station) => {
              const isFeatured = Boolean(station.featured);
              const isSelected = selectedStationId === station.id;
              return (
                <div
                  key={station.id}
                  style={{
                    left: `${station.xPct}%`,
                    top: `${station.yPct}%`,
                  }}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 ${
                    isFeatured
                      ? "w-[min(27vw,340px)] z-20"
                      : "w-[min(23.5vw,278px)] z-10"
                  }`}
                >
                  {!isSelected && (
                    <StationNode
                      station={station}
                      summary={stationSummaries[station.id]}
                      isDimmed={isOverlayOpen}
                      isSessionLive={station.id === "session" && isSessionLive}
                      skipEntranceDelay={hasCompletedIntro}
                      onSelect={onSelectStation}
                      onHoverChange={setHoveredStationId}
                    />
                  )}
                </div>
              );
            })}
          </motion.main>
        ) : (
          /* COMPACT MOBILE/TABLET FALLBACK (fits inside 100vh without vertical page overflow) */
          <main className="relative z-10 flex h-full w-full flex-col justify-center px-3.5 pt-16 pb-10">
            <div className="grid grid-cols-2 gap-2.5">
              {STATIONS.map((station) => {
                const isSelected = selectedStationId === station.id;
                return (
                  <div
                    key={station.id}
                    className={station.featured ? "col-span-2" : "col-span-1"}
                  >
                    {!isSelected && (
                      <StationNode
                        station={station}
                        summary={stationSummaries[station.id]}
                        isDimmed={isOverlayOpen}
                        isSessionLive={station.id === "session" && isSessionLive}
                        skipEntranceDelay={hasCompletedIntro}
                        onSelect={onSelectStation}
                        onHoverChange={setHoveredStationId}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </main>
        )}

        {/* Station Zoom Overlay */}
        <AnimatePresence>
          {selectedStation && (
            <StationOverlay
              key={selectedStation.id}
              station={selectedStation}
              activeSubViewId={activeSubViewId}
              onSelectSubView={onSelectSubView}
              onClose={onCloseStation}
              onJumpToStation={onSelectStation}
              onOpenDbModal={onOpenDbModal}
              disableEscape={disableEscape}
              isSessionLive={isSessionLive}
              liveClockCompact={liveClockCompact}
              dbLabel={dbLabel}
              dbTone={dbTone}
            >
              {renderStationContent(selectedStation.id, activeSubViewId)}
            </StationOverlay>
          )}
        </AnimatePresence>
      </LayoutGroup>
    </div>
  );
}
