"use client";

import React, { useEffect, useMemo } from "react";
import { Position, PreflopScenario, ScenarioCategory } from "@/data/pokerRanges";
import { CATEGORY_META, CATEGORY_ORDER, POSITIONS } from "@/data/spots";

interface QuickSpotBarProps {
  spots: PreflopScenario[];
  activeId: string;
  importedIds: Set<string>;
  onSelect: (id: string) => void;
  compact?: boolean;
}

const CAT_HOTKEYS = ["q", "w", "e", "r", "t", "y"];
const HERO_HOTKEYS = ["1", "2", "3", "4", "5", "6"];
const VILLAIN_HOTKEYS = ["a", "s", "d", "f", "g", "h"];

export default function QuickSpotBar({
  spots,
  activeId,
  importedIds,
  onSelect,
  compact = false,
}: QuickSpotBarProps) {
  const active = useMemo(
    () => spots.find((s) => s.id === activeId) || spots[0],
    [spots, activeId]
  );

  const activeMeta = CATEGORY_META[active.category];

  // Spots belonging to the currently selected category
  const categorySpots = useMemo(
    () => spots.filter((s) => s.category === active.category),
    [spots, active.category]
  );

  // Spots belonging to active category + active hero position
  const heroCategorySpots = useMemo(
    () => categorySpots.filter((s) => s.heroPos === active.heroPos),
    [categorySpots, active.heroPos]
  );

  function selectCategory(cat: ScenarioCategory) {
    const inCat = spots.filter((s) => s.category === cat);
    if (inCat.length === 0) return;
    // Try preserving hero + villain, then hero, then first valid spot
    const exact = inCat.find(
      (s) => s.heroPos === active.heroPos && s.villainPos === active.villainPos
    );
    const sameHero = inCat.find((s) => s.heroPos === active.heroPos);
    const next = exact || sameHero || inCat[0];
    if (next) onSelect(next.id);
  }

  function selectHero(pos: Position) {
    const inCatHero = categorySpots.filter((s) => s.heroPos === pos);
    if (inCatHero.length === 0) return;
    const sameVillain = inCatHero.find((s) => s.villainPos === active.villainPos);
    const next = sameVillain || inCatHero[0];
    if (next) onSelect(next.id);
  }

  function selectVillain(vPos: Position) {
    const match = heroCategorySpots.find((s) => s.villainPos === vPos);
    if (match) onSelect(match.id);
  }

  // Ultra-fast session hotkeys:
  // Q-Y = Acción (RFI / Vs Open / Vs 3B / Vs 4B / Squeeze / Vs Limp)
  // 1-6 = Tu posición (UTG..BB)
  // A-H = Posición rival (UTG..BB)
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target?.isContentEditable ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey
      ) {
        return;
      }

      const k = e.key.toLowerCase();

      const catIdx = CAT_HOTKEYS.indexOf(k);
      if (catIdx >= 0) {
        const cat = CATEGORY_ORDER[catIdx];
        if (cat) {
          e.preventDefault();
          selectCategory(cat);
        }
        return;
      }

      const heroIdx = HERO_HOTKEYS.indexOf(k);
      if (heroIdx >= 0) {
        const pos = POSITIONS[heroIdx];
        if (pos) {
          e.preventDefault();
          selectHero(pos);
        }
        return;
      }

      if (activeMeta.hasVillain) {
        const villainIdx = VILLAIN_HOTKEYS.indexOf(k);
        if (villainIdx >= 0) {
          const vPos = POSITIONS[villainIdx];
          if (vPos) {
            e.preventDefault();
            selectVillain(vPos);
          }
        }
      }
    }

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const btnBase = compact
    ? "px-2 py-1 rounded text-[11px] font-medium"
    : "px-2.5 py-1.5 rounded-md text-xs font-medium";

  const labelWidth = compact ? "w-12 text-[10px]" : "w-16 text-[11px]";

  return (
    <div className={compact ? "space-y-1.5" : "space-y-2"}>
      {/* Fila 1: Situación / Acción */}
      <div className="flex items-center gap-1.5">
        <span
          className={`${labelWidth} shrink-0 font-mono uppercase tracking-wider text-[#ece7dd]/45`}
        >
          Acción
        </span>
        <div className="grid grid-cols-6 gap-1 flex-1">
          {CATEGORY_ORDER.map((cat, idx) => {
            const meta = CATEGORY_META[cat];
            const isActive = active.category === cat;
            const hasImportedInCat = spots.some(
              (s) => s.category === cat && importedIds.has(s.id)
            );
            return (
              <button
                key={cat}
                type="button"
                onClick={() => selectCategory(cat)}
                className={`${btnBase} border transition-colors flex items-center justify-center gap-1 truncate ${
                  isActive
                    ? "bg-[#d4943a] text-[#0d1117] border-[#d4943a] font-semibold"
                    : "bg-[#0d1117] text-[#ece7dd]/70 border-[#ece7dd]/12 hover:border-[#d4943a]/55 hover:text-[#ece7dd]"
                }`}
                title={`${meta.label} (Tecla ${meta.hotkey})`}
              >
                <span className="truncate">{meta.shortLabel}</span>
                {hasImportedInCat && !isActive && (
                  <span className="h-1.5 w-1.5 rounded-full bg-[#2e8b8b] shrink-0" />
                )}
                {!compact && (
                  <span
                    className={`hidden sm:inline font-mono text-[9px] ${
                      isActive ? "text-[#0d1117]/65" : "text-[#ece7dd]/30"
                    }`}
                  >
                    {CAT_HOTKEYS[idx].toUpperCase()}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Fila 2: Tu Posición */}
      <div className="flex items-center gap-1.5">
        <span
          className={`${labelWidth} shrink-0 font-mono uppercase tracking-wider text-[#ece7dd]/45`}
        >
          Hero
        </span>
        <div className="grid grid-cols-6 gap-1 flex-1">
          {POSITIONS.map((pos, idx) => {
            const validSpots = categorySpots.filter((s) => s.heroPos === pos);
            const disabled = validSpots.length === 0;
            const isActive = active.heroPos === pos;
            const hasImported = validSpots.some((s) => importedIds.has(s.id));

            return (
              <button
                key={pos}
                type="button"
                disabled={disabled}
                onClick={() => selectHero(pos)}
                className={`${btnBase} border transition-colors flex items-center justify-center gap-1 ${
                  disabled
                    ? "bg-[#0d1117]/40 text-[#ece7dd]/18 border-[#ece7dd]/5 cursor-not-allowed"
                    : isActive
                    ? "bg-[#ece7dd] text-[#0d1117] border-[#ece7dd] font-semibold"
                    : "bg-[#0d1117] text-[#ece7dd]/75 border-[#ece7dd]/12 hover:border-[#d4943a]/55 hover:text-[#ece7dd]"
                }`}
                title={disabled ? `${pos} no disponible en ${activeMeta.shortLabel}` : `Hero en ${pos} (Tecla ${idx + 1})`}
              >
                <span>{pos}</span>
                {hasImported && !isActive && !disabled && (
                  <span className="h-1.5 w-1.5 rounded-full bg-[#2e8b8b] shrink-0" />
                )}
                <span
                  className={`font-mono text-[9px] ${
                    disabled
                      ? "opacity-25"
                      : isActive
                      ? "text-[#0d1117]/60"
                      : "text-[#ece7dd]/30"
                  }`}
                >
                  {idx + 1}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Fila 3: Contra quién (solo en spots con rival definido) */}
      {activeMeta.hasVillain && (
        <div className="flex items-center gap-1.5">
          <span
            className={`${labelWidth} shrink-0 font-mono uppercase tracking-wider text-[#ece7dd]/45`}
          >
            Vs
          </span>
          <div className="grid grid-cols-6 gap-1 flex-1">
            {POSITIONS.map((vPos, idx) => {
              const spot = heroCategorySpots.find((s) => s.villainPos === vPos);
              const disabled = !spot;
              const isActive = Boolean(spot && spot.id === active.id);
              const isImported = Boolean(spot && importedIds.has(spot.id));

              return (
                <button
                  key={vPos}
                  type="button"
                  disabled={disabled}
                  onClick={() => selectVillain(vPos)}
                  className={`${btnBase} border transition-colors flex items-center justify-center gap-1 ${
                    disabled
                      ? "bg-[#0d1117]/40 text-[#ece7dd]/18 border-[#ece7dd]/5 cursor-not-allowed"
                      : isActive
                      ? "bg-[#1f2a37] text-[#ece7dd] border-[#d4943a] font-semibold ring-1 ring-[#d4943a]/35"
                      : "bg-[#0d1117] text-[#ece7dd]/75 border-[#ece7dd]/12 hover:border-[#d4943a]/55 hover:text-[#ece7dd]"
                  }`}
                  title={
                    disabled
                      ? `Sin spot vs ${vPos}`
                      : `${active.heroPos} vs ${vPos} (Tecla ${VILLAIN_HOTKEYS[idx].toUpperCase()})`
                  }
                >
                  <span>{vPos}</span>
                  {isImported && !disabled && (
                    <span className="h-1.5 w-1.5 rounded-full bg-[#2e8b8b] shrink-0" />
                  )}
                  <span
                    className={`font-mono text-[9px] ${
                      disabled
                        ? "opacity-25"
                        : isActive
                        ? "text-[#d4943a]"
                        : "text-[#ece7dd]/30"
                    }`}
                  >
                    {VILLAIN_HOTKEYS[idx].toUpperCase()}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
