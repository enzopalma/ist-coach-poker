"use client";

import React, { useMemo } from "react";
import { Position, PreflopScenario, ScenarioCategory } from "@/data/pokerRanges";
import { CATEGORY_META, CATEGORY_ORDER, POSITIONS } from "@/data/spots";

interface QuickSpotBarProps {
  spots: PreflopScenario[];
  activeId: string;
  importedIds: Set<string>;
  onSelect: (id: string) => void;
  compact?: boolean;
}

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

  const categorySpots = useMemo(
    () => spots.filter((s) => s.category === active.category),
    [spots, active.category]
  );

  const heroCategorySpots = useMemo(
    () => categorySpots.filter((s) => s.heroPos === active.heroPos),
    [categorySpots, active.heroPos]
  );

  function selectCategory(cat: ScenarioCategory) {
    const inCat = spots.filter((s) => s.category === cat);
    if (inCat.length === 0) return;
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

  const btnBase = compact
    ? "px-1.5 py-1 rounded text-[11px] font-medium"
    : "px-2.5 py-1.5 rounded-md text-xs font-medium";

  const labelWidth = compact ? "w-10 text-[10px]" : "w-14 text-[11px]";

  return (
    <div className={compact ? "space-y-1" : "space-y-1.5"}>
      {/* Fila 1: Acción */}
      <div className="flex items-center gap-1.5">
        <span
          className={`${labelWidth} shrink-0 font-mono uppercase tracking-wider text-[#ece7dd]/40`}
        >
          Spot
        </span>
        <div className="grid grid-cols-6 gap-1 flex-1">
          {CATEGORY_ORDER.map((cat) => {
            const meta = CATEGORY_META[cat];
            const isActive = active.category === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => selectCategory(cat)}
                className={`${btnBase} border transition-colors flex items-center justify-center truncate ${
                  isActive
                    ? "bg-[#d4943a] text-[#0d1117] border-[#d4943a] font-semibold"
                    : "bg-[#0d1117] text-[#ece7dd]/65 border-[#ece7dd]/10 hover:border-[#ece7dd]/30 hover:text-[#ece7dd]"
                }`}
              >
                <span className="truncate">{meta.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Fila 2: Tu Posición */}
      <div className="flex items-center gap-1.5">
        <span
          className={`${labelWidth} shrink-0 font-mono uppercase tracking-wider text-[#ece7dd]/40`}
        >
          Hero
        </span>
        <div className="grid grid-cols-6 gap-1 flex-1">
          {POSITIONS.map((pos) => {
            const validSpots = categorySpots.filter((s) => s.heroPos === pos);
            const disabled = validSpots.length === 0;
            const isActive = active.heroPos === pos;

            return (
              <button
                key={pos}
                type="button"
                disabled={disabled}
                onClick={() => selectHero(pos)}
                className={`${btnBase} border transition-colors flex items-center justify-center ${
                  disabled
                    ? "bg-transparent text-[#ece7dd]/15 border-transparent cursor-not-allowed"
                    : isActive
                    ? "bg-[#ece7dd] text-[#0d1117] border-[#ece7dd] font-semibold"
                    : "bg-[#0d1117] text-[#ece7dd]/75 border-[#ece7dd]/10 hover:border-[#ece7dd]/30 hover:text-[#ece7dd]"
                }`}
              >
                {pos}
              </button>
            );
          })}
        </div>
      </div>

      {/* Fila 3: Contra quién */}
      {activeMeta.hasVillain && (
        <div className="flex items-center gap-1.5">
          <span
            className={`${labelWidth} shrink-0 font-mono uppercase tracking-wider text-[#ece7dd]/40`}
          >
            Vs
          </span>
          <div className="grid grid-cols-6 gap-1 flex-1">
            {POSITIONS.map((vPos) => {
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
                      ? "bg-transparent text-[#ece7dd]/15 border-transparent cursor-not-allowed"
                      : isActive
                      ? "bg-[#222c3a] text-[#ece7dd] border-[#d4943a]/85 font-semibold"
                      : "bg-[#0d1117] text-[#ece7dd]/75 border-[#ece7dd]/10 hover:border-[#ece7dd]/30 hover:text-[#ece7dd]"
                  }`}
                >
                  <span>{vPos}</span>
                  {isImported && !disabled && (
                    <span className="h-1.5 w-1.5 rounded-full bg-[#2e8b8b] shrink-0" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
