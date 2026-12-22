"use client";

import React, { useState, useEffect } from "react";
import {
  RANKS,
  getHandLabel,
  getHandCombos,
  PreflopScenario,
  HandFrequencies,
  getAll169Hands,
} from "@/data/pokerRanges";
import { RangeOverride, rangeToText, Frequencies } from "@/data/spots";
import {
  Edit3,
  Save,
  RotateCcw,
  Trash2,
  Check,
  Sliders,
} from "lucide-react";

interface RangeMatrix13x13Props {
  scenario: PreflopScenario;
  onSaveOverride?: (ov: RangeOverride) => void;
  onResetOverride?: () => void;
  isOverridden?: boolean;
  /** Optional spot selector / botonera rendered cleanly in the right column */
  spotControls?: React.ReactNode;
}

type MatrixViewMode = "GTO" | "PT4_HERO" | "DIFF";
type HandFilter = "ALL" | "PAIRS" | "SUITED" | "OFFSUIT" | "MIXED" | "LEAKS";

// Preset de Pinceles
export type BrushPreset =
  | "RAISE_100"
  | "CALL_100"
  | "ALLIN_100"
  | "ALLIN_50_RAISE_50"
  | "ALLIN_50_CALL_50"
  | "ALLIN_50_FOLD_50"
  | "RAISE_50_CALL_50"
  | "RAISE_50_FOLD_50"
  | "CALL_50_FOLD_50"
  | "CUSTOM"
  | "FOLD_100";

const PRESET_DEFINITIONS: Record<
  Exclude<BrushPreset, "CUSTOM">,
  {
    label: string;
    badgeStyle: string;
    apply: () => HandFrequencies;
  }
> = {
  // Puros (100%)
  RAISE_100: {
    label: "100% Raise",
    badgeStyle: "bg-rose-600 text-white border-rose-500",
    apply: () => ({ raise: 100, call: 0, allIn: 0, fold: 0 }),
  },
  CALL_100: {
    label: "100% Call",
    badgeStyle: "bg-emerald-600 text-white border-emerald-500",
    apply: () => ({ raise: 0, call: 100, allIn: 0, fold: 0 }),
  },
  ALLIN_100: {
    label: "100% All-In",
    badgeStyle: "bg-red-950 text-red-300 border-red-700",
    apply: () => ({ raise: 0, call: 0, allIn: 100, fold: 0 }),
  },

  // Combinaciones con All-In (50%)
  ALLIN_50_RAISE_50: {
    label: "50% All-In / 50% Raise",
    badgeStyle: "border-red-600 text-red-200 bg-slate-900",
    apply: () => ({ raise: 50, call: 0, allIn: 50, fold: 0 }),
  },
  ALLIN_50_CALL_50: {
    label: "50% All-In / 50% Call",
    badgeStyle: "border-amber-500 text-amber-200 bg-slate-900",
    apply: () => ({ raise: 0, call: 50, allIn: 50, fold: 0 }),
  },
  ALLIN_50_FOLD_50: {
    label: "50% All-In / 50% Fold",
    badgeStyle: "border-red-900 text-slate-300 bg-slate-950",
    apply: () => ({ raise: 0, call: 0, allIn: 50, fold: 50 }),
  },

  // Combinaciones Raise / Call / Fold (50%)
  RAISE_50_CALL_50: {
    label: "50% Raise / 50% Call",
    badgeStyle: "border-indigo-400 text-white bg-slate-900",
    apply: () => ({ raise: 50, call: 50, allIn: 0, fold: 0 }),
  },
  RAISE_50_FOLD_50: {
    label: "50% Raise / 50% Fold",
    badgeStyle: "border-rose-600/70 text-rose-300 bg-slate-950",
    apply: () => ({ raise: 50, call: 0, allIn: 0, fold: 50 }),
  },
  CALL_50_FOLD_50: {
    label: "50% Call / 50% Fold",
    badgeStyle: "border-emerald-600/70 text-emerald-300 bg-slate-950",
    apply: () => ({ raise: 0, call: 50, allIn: 0, fold: 50 }),
  },

  // Borrar
  FOLD_100: {
    label: "0% Borrar (Fold)",
    badgeStyle: "bg-slate-950 text-slate-400 border-slate-700",
    apply: () => ({ raise: 0, call: 0, allIn: 0, fold: 100 }),
  },
};

export default function RangeMatrix13x13({
  scenario,
  onSaveOverride,
  onResetOverride,
  isOverridden,
  spotControls,
}: RangeMatrix13x13Props) {
  const [viewMode, setViewMode] = useState<MatrixViewMode>("GTO");
  const [filter, setFilter] = useState<HandFilter>("ALL");
  const [selectedHand, setSelectedHand] = useState<string>("A5s");

  // Modo Editor
  const [isEditing, setIsEditing] = useState(false);
  const [localFreqs, setLocalFreqs] = useState<Frequencies>({});
  const [activeBrush, setActiveBrush] = useState<BrushPreset>("RAISE_100");
  const [isMouseDown, setIsMouseDown] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  // Pincel Personalizado Libre
  const [customAllIn, setCustomAllIn] = useState<number>(0);
  const [customRaise, setCustomRaise] = useState<number>(50);
  const [customCall, setCustomCall] = useState<number>(50);

  // Inicializar frecuencias al cambiar spot
  useEffect(() => {
    setLocalFreqs({ ...scenario.frequencies });
    setIsEditing(false);
  }, [scenario.id, scenario.frequencies]);

  // Manejar mouse up global
  useEffect(() => {
    const handleMouseUp = () => setIsMouseDown(false);
    window.addEventListener("mouseup", handleMouseUp);
    return () => window.removeEventListener("mouseup", handleMouseUp);
  }, []);

  function handleStartEditing() {
    setLocalFreqs({ ...scenario.frequencies });
    setIsEditing(true);
    setViewMode("GTO");
  }

  function handleCancelEditing() {
    setLocalFreqs({ ...scenario.frequencies });
    setIsEditing(false);
  }

  function handleSaveEditing() {
    if (!onSaveOverride) return;
    const ov: RangeOverride = {
      raise: rangeToText(localFreqs, "raise"),
      call: rangeToText(localFreqs, "call"),
      allIn: rangeToText(localFreqs, "allIn"),
    };
    onSaveOverride(ov);
    setIsEditing(false);
    setSaveSuccess(true);
    setTimeout(() => setSaveSuccess(false), 2000);
  }

  function handleClearAll() {
    if (window.confirm("¿Vaciar toda la tabla para empezar de cero?")) {
      const empty: Frequencies = {};
      for (const h of getAll169Hands()) {
        empty[h] = { raise: 0, call: 0, allIn: 0, fold: 100 };
      }
      setLocalFreqs(empty);
    }
  }

  function handleResetDefault() {
    if (window.confirm("¿Restablecer la tabla al rango original?")) {
      if (onResetOverride) onResetOverride();
      setIsEditing(false);
    }
  }

  // Generar las frecuencias actuales del pincel
  function getFrequenciesForBrush(preset: BrushPreset): HandFrequencies {
    if (preset === "CUSTOM") {
      let ai = Math.max(0, Math.min(100, customAllIn));
      let r = Math.max(0, Math.min(100 - ai, customRaise));
      let c = Math.max(0, Math.min(100 - ai - r, customCall));
      return {
        allIn: ai,
        raise: r,
        call: c,
        fold: Math.max(0, 100 - ai - r - c),
      };
    }
    return PRESET_DEFINITIONS[preset].apply();
  }

  // Aplicar pincel a una mano
  function applyBrushToHand(hand: string, preset = activeBrush) {
    if (!isEditing) return;
    const freqs = getFrequenciesForBrush(preset);

    setLocalFreqs((prev) => {
      const next = { ...prev };
      next[hand] = freqs;
      return next;
    });
  }

  // Modificar manualmente una mano en el inspector
  function setExactHandFrequencies(
    hand: string,
    allIn: number,
    raise: number,
    call: number
  ) {
    let ai = Math.max(0, Math.min(100, allIn));
    let r = Math.max(0, Math.min(100 - ai, raise));
    let c = Math.max(0, Math.min(100 - ai - r, call));
    const freqs: HandFrequencies = {
      allIn: ai,
      raise: r,
      call: c,
      fold: Math.max(0, 100 - ai - r - c),
    };

    setLocalFreqs((prev) => ({
      ...prev,
      [hand]: freqs,
    }));
  }

  function handleCellClick(hand: string) {
    setSelectedHand(hand);
    if (isEditing) {
      applyBrushToHand(hand);
    }
  }

  function handleCellMouseEnter(hand: string) {
    setSelectedHand(hand);
    if (isEditing && isMouseDown) {
      applyBrushToHand(hand);
    }
  }

  const currentFrequencies = isEditing ? localFreqs : scenario.frequencies;

  const activeGto = currentFrequencies[selectedHand] || {
    raise: 0,
    call: 0,
    allIn: 0,
    fold: 100,
  };
  function matchesFilter(
    hand: string,
    gto: HandFrequencies,
    hero: HandFrequencies
  ): boolean {
    if (filter === "ALL") return true;
    if (filter === "PAIRS") return hand.length === 2;
    if (filter === "SUITED") return hand.endsWith("s");
    if (filter === "OFFSUIT") return hand.endsWith("o");
    if (filter === "MIXED") {
      const played = (gto.raise || 0) + (gto.call || 0) + (gto.allIn || 0);
      return played > 0 && played < 100;
    }
    if (filter === "LEAKS") {
      const diffRaise = Math.abs(gto.raise - hero.raise);
      const diffCall = Math.abs(gto.call - hero.call);
      return diffRaise >= 20 || diffCall >= 20;
    }
    return true;
  }

  // Cálculo en vivo de combos y porcentajes
  let livePlayedCombos = 0;
  let liveRaiseCombos = 0;
  let liveCallCombos = 0;
  let liveAllInCombos = 0;

  for (const h of getAll169Hands()) {
    const f = currentFrequencies[h];
    if (f) {
      const c = getHandCombos(h);
      const r = f.raise || 0;
      const cl = f.call || 0;
      const ai = f.allIn || 0;

      liveRaiseCombos += (c * r) / 100;
      liveCallCombos += (c * cl) / 100;
      liveAllInCombos += (c * ai) / 100;
      livePlayedCombos += (c * (r + cl + ai)) / 100;
    }
  }

  const liveTotalPct = ((livePlayedCombos / 1326) * 100).toFixed(1);
  const liveRaisePct = ((liveRaiseCombos / 1326) * 100).toFixed(1);
  const liveCallPct = ((liveCallCombos / 1326) * 100).toFixed(1);
  const liveAllInPct = ((liveAllInCombos / 1326) * 100).toFixed(1);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      {/* Columna Izquierda: Matriz 13x13 ajustada al alto de la pantalla (cero scroll) */}
      <div className="lg:col-span-7 bg-[#151b23] border border-[#ece7dd]/10 rounded-xl p-3 space-y-2.5 flex flex-col items-center">
        {/* Franja superior compacta: Leyenda + Filtros */}
        <div className="w-full flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
          <div className="flex flex-wrap items-center gap-3">
            {(isEditing ? Number(liveAllInPct) > 0 : (scenario.gtoSummary.allInPct ?? 0) > 0) && (
              <div className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#881337] border border-red-700 inline-block" />
                <span className="text-[#ece7dd]/60">AI</span>
                <span className="text-white font-semibold">
                  {isEditing ? liveAllInPct : scenario.gtoSummary.allInPct ?? 0}%
                </span>
              </div>
            )}

            <div className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-rose-500 inline-block" />
              <span className="text-[#ece7dd]/60">Raise</span>
              <span className="text-white font-semibold">
                {isEditing ? liveRaisePct : scenario.gtoSummary.raisePct}%
              </span>
            </div>

            {(isEditing ? Number(liveCallPct) > 0 : scenario.gtoSummary.callPct > 0) && (
              <div className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500 inline-block" />
                <span className="text-[#ece7dd]/60">Call</span>
                <span className="text-white font-semibold">
                  {isEditing ? liveCallPct : scenario.gtoSummary.callPct}%
                </span>
              </div>
            )}

            <span className="text-[#d4943a]">
              {isEditing
                ? `${liveTotalPct}% (${Math.round(livePlayedCombos)}c)`
                : `${(100 - scenario.gtoSummary.foldPct).toFixed(1)}% (${scenario.gtoSummary.totalCombosPlayed}c)`}
            </span>
          </div>

          <div className="flex items-center gap-1">
            {(
              [
                { id: "ALL", label: "Todas" },
                { id: "PAIRS", label: "Pares" },
                { id: "SUITED", label: "Suited" },
                { id: "OFFSUIT", label: "Off" },
              ] as { id: HandFilter; label: string }[]
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={`px-2 py-0.5 rounded text-[10px] font-sans transition-colors ${
                  filter === f.id
                    ? "bg-[#ece7dd]/15 text-[#ece7dd] font-semibold"
                    : "text-[#ece7dd]/45 hover:text-[#ece7dd]"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Matriz 13x13 cuadrada que cabe completa en una sola pantalla */}
        <div
          className="grid grid-cols-13 gap-[2px] select-none w-full aspect-square max-w-[min(100%,calc(94vh-190px))]"
          onMouseDown={() => setIsMouseDown(true)}
        >
          {RANKS.map((_, rowIdx) =>
            RANKS.map((__, colIdx) => {
              const hand = getHandLabel(rowIdx, colIdx);
              const gto = currentFrequencies[hand] || {
                raise: 0,
                call: 0,
                allIn: 0,
                fold: 100,
              };
              const hero = scenario.pt4HeroFrequencies[hand] || {
                raise: 0,
                call: 0,
                allIn: 0,
                fold: 100,
              };
              const source = viewMode === "PT4_HERO" && !isEditing ? hero : gto;
              const isSelected = selectedHand === hand;
              const isVisible = matchesFilter(hand, gto, hero);

              const diffRaise = Math.abs(gto.raise - hero.raise);
              const diffCall = Math.abs(gto.call - hero.call);
              const hasDeviation = diffRaise >= 20 || diffCall >= 20;

              const r = source.raise || 0;
              const c = source.call || 0;
              const a = source.allIn || 0;
              const played = r + c + a;

              return (
                <button
                  key={hand}
                  type="button"
                  onClick={() => handleCellClick(hand)}
                  onMouseEnter={() => handleCellMouseEnter(hand)}
                  className={`relative rounded-[3px] overflow-hidden flex items-center justify-center leading-none transition-shadow ${
                    !isVisible ? "opacity-20 grayscale" : "opacity-100"
                  } ${
                    isSelected
                      ? "ring-1 ring-[#ece7dd] z-10"
                      : isEditing
                      ? "cursor-crosshair hover:ring-1 hover:ring-[#d4943a]"
                      : viewMode === "DIFF" && hasDeviation
                      ? "ring-1 ring-[#d4943a]"
                      : ""
                  }`}
                  style={{
                    background: `linear-gradient(to right,
                      #881337 0%,
                      #881337 ${a}%,
                      #e11d48 ${a}%,
                      #e11d48 ${a + r}%,
                      #10b981 ${a + r}%,
                      #10b981 ${a + r + c}%,
                      #161d27 ${a + r + c}%,
                      #161d27 100%)`,
                  }}
                >
                  <span
                    className={`text-[10px] sm:text-[11px] font-semibold tracking-tight ${
                      played > 15
                        ? "text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.55)]"
                        : "text-[#6c7686]"
                    }`}
                  >
                    {hand}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Columna Derecha: Botonera + Controles + Inspector compacto */}
      <div className="lg:col-span-5 flex flex-col gap-3">
        {spotControls}

        {/* Barra de Modo / Edición */}
        <div className="bg-[#151b23] border border-[#ece7dd]/10 rounded-xl p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {!isEditing ? (
              <>
                <div className="flex items-center gap-1 bg-[#0d1117] p-0.5 rounded-lg border border-[#ece7dd]/10">
                  <button
                    type="button"
                    onClick={() => setViewMode("GTO")}
                    className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors ${
                      viewMode === "GTO"
                        ? "bg-[#222c3a] text-[#ece7dd]"
                        : "text-[#ece7dd]/50 hover:text-[#ece7dd]"
                    }`}
                  >
                    {isOverridden ? "Custom" : "Rango"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode("PT4_HERO")}
                    className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors ${
                      viewMode === "PT4_HERO"
                        ? "bg-[#222c3a] text-[#ece7dd]"
                        : "text-[#ece7dd]/50 hover:text-[#ece7dd]"
                    }`}
                  >
                    PT4
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode("DIFF")}
                    className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors ${
                      viewMode === "DIFF"
                        ? "bg-[#d4943a] text-[#0d1117] font-semibold"
                        : "text-[#ece7dd]/50 hover:text-[#ece7dd]"
                    }`}
                  >
                    Leaks
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  {saveSuccess && (
                    <span className="text-[11px] text-[#6fd3d3] font-medium flex items-center gap-1">
                      <Check className="w-3 h-3" /> Guardado
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={handleStartEditing}
                    className="px-2.5 py-1 rounded-md text-[11px] font-medium bg-[#0d1117] hover:border-[#d4943a]/70 text-[#ece7dd]/85 border border-[#ece7dd]/15 transition-colors flex items-center gap-1.5"
                  >
                    <Edit3 className="w-3 h-3 text-[#d4943a]" />
                    <span>Editar</span>
                  </button>
                </div>
              </>
            ) : (
              <div className="w-full space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-[#d4943a]">
                    Modo Editor · Clic o arrastrá
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleClearAll}
                      className="p-1 rounded text-[#ece7dd]/50 hover:text-rose-400 border border-[#ece7dd]/10"
                      title="Vaciar tabla"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                    {isOverridden && onResetOverride && (
                      <button
                        type="button"
                        onClick={handleResetDefault}
                        className="p-1 rounded text-[#ece7dd]/50 hover:text-white border border-[#ece7dd]/10"
                        title="Restablecer original"
                      >
                        <RotateCcw className="w-3 h-3" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleCancelEditing}
                      className="px-2 py-1 rounded text-[11px] text-[#ece7dd]/65 hover:text-white bg-[#0d1117] border border-[#ece7dd]/12"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveEditing}
                      className="px-2.5 py-1 rounded text-[11px] font-semibold text-white bg-[#2e8b8b] hover:bg-[#359c9c] flex items-center gap-1"
                    >
                      <Save className="w-3 h-3" /> Guardar
                    </button>
                  </div>
                </div>

                {/* Pinceles compactos */}
                <div className="flex flex-wrap items-center gap-1 pt-1 border-t border-[#ece7dd]/8">
                  {(
                    [
                      "RAISE_100",
                      "CALL_100",
                      "ALLIN_100",
                      "RAISE_50_CALL_50",
                      "RAISE_50_FOLD_50",
                      "CALL_50_FOLD_50",
                      "ALLIN_50_RAISE_50",
                      "FOLD_100",
                    ] as Exclude<BrushPreset, "CUSTOM">[]
                  ).map((preset) => {
                    const cfg = PRESET_DEFINITIONS[preset];
                    const isSelected = activeBrush === preset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setActiveBrush(preset)}
                        className={`px-2 py-0.5 rounded text-[10px] font-medium border transition-colors ${
                          isSelected
                            ? "bg-[#222c3a] text-white border-[#d4943a]"
                            : "bg-[#0d1117] text-[#ece7dd]/65 border-[#ece7dd]/10 hover:text-white"
                        }`}
                      >
                        {cfg.label}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => setActiveBrush("CUSTOM")}
                    className={`px-2 py-0.5 rounded text-[10px] font-medium border flex items-center gap-1 ${
                      activeBrush === "CUSTOM"
                        ? "bg-[#222c3a] text-white border-[#d4943a]"
                        : "bg-[#0d1117] text-[#ece7dd]/65 border-[#ece7dd]/10 hover:text-white"
                    }`}
                  >
                    <Sliders className="w-2.5 h-2.5" /> %
                  </button>
                </div>

                {activeBrush === "CUSTOM" && (
                  <div className="bg-[#0d1117] p-2 rounded border border-[#ece7dd]/10 flex flex-wrap items-center gap-2.5 text-[11px]">
                    <label className="flex items-center gap-1 text-rose-300">
                      AI
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step={5}
                        value={customAllIn}
                        onChange={(e) =>
                          setCustomAllIn(Math.max(0, Math.min(100, Number(e.target.value))))
                        }
                        className="w-11 bg-[#151b23] border border-[#ece7dd]/15 rounded px-1 py-0.5 text-white font-mono"
                      />
                    </label>
                    <label className="flex items-center gap-1 text-rose-400">
                      R
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step={5}
                        value={customRaise}
                        onChange={(e) =>
                          setCustomRaise(Math.max(0, Math.min(100, Number(e.target.value))))
                        }
                        className="w-11 bg-[#151b23] border border-[#ece7dd]/15 rounded px-1 py-0.5 text-white font-mono"
                      />
                    </label>
                    <label className="flex items-center gap-1 text-emerald-400">
                      C
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step={5}
                        value={customCall}
                        onChange={(e) =>
                          setCustomCall(Math.max(0, Math.min(100, Number(e.target.value))))
                        }
                        className="w-11 bg-[#151b23] border border-[#ece7dd]/15 rounded px-1 py-0.5 text-white font-mono"
                      />
                    </label>
                    <span className="text-[#ece7dd]/45 font-mono">
                      F {Math.max(0, 100 - customAllIn - customRaise - customCall)}%
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Inspector compacto de la mano seleccionada */}
          <div className="pt-2.5 border-t border-[#ece7dd]/8 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-lg font-bold text-[#ece7dd] font-mono">
                  {selectedHand}
                </span>
                <span className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-[#0d1117] text-[#ece7dd]/60 border border-[#ece7dd]/10">
                  {getHandCombos(selectedHand)} combos
                </span>
              </div>
              <span className="font-mono text-[11px] text-[#ece7dd]/65">
                {activeGto.allIn ? `AI ${activeGto.allIn}% · ` : ""}
                R {activeGto.raise}% · C {activeGto.call}% · F {activeGto.fold}%
              </span>
            </div>

            <div className="w-full h-3.5 rounded overflow-hidden flex bg-[#0d1117] border border-[#ece7dd]/10">
              {(activeGto.allIn || 0) > 0 && (
                <div
                  style={{ width: `${activeGto.allIn}%` }}
                  className="bg-[#881337]"
                />
              )}
              {activeGto.raise > 0 && (
                <div
                  style={{ width: `${activeGto.raise}%` }}
                  className="bg-rose-500"
                />
              )}
              {activeGto.call > 0 && (
                <div
                  style={{ width: `${activeGto.call}%` }}
                  className="bg-emerald-500"
                />
              )}
              {activeGto.fold > 0 && (
                <div
                  style={{ width: `${activeGto.fold}%` }}
                  className="bg-[#161d27]"
                />
              )}
            </div>

            {/* Ajuste fino por mano solo en modo edición */}
            {isEditing && (
              <div className="pt-2 border-t border-[#ece7dd]/8 grid grid-cols-3 gap-2">
                <div>
                  <label className="text-[10px] text-rose-300 block mb-0.5 font-mono">
                    All-In %
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={5}
                    value={activeGto.allIn || 0}
                    onChange={(e) =>
                      setExactHandFrequencies(
                        selectedHand,
                        Number(e.target.value) || 0,
                        activeGto.raise,
                        activeGto.call
                      )
                    }
                    className="w-full bg-[#0d1117] border border-[#ece7dd]/15 rounded px-2 py-1 text-xs text-white font-mono"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-rose-400 block mb-0.5 font-mono">
                    Raise %
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={5}
                    value={activeGto.raise || 0}
                    onChange={(e) =>
                      setExactHandFrequencies(
                        selectedHand,
                        activeGto.allIn || 0,
                        Number(e.target.value) || 0,
                        activeGto.call
                      )
                    }
                    className="w-full bg-[#0d1117] border border-[#ece7dd]/15 rounded px-2 py-1 text-xs text-white font-mono"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-emerald-400 block mb-0.5 font-mono">
                    Call %
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={5}
                    value={activeGto.call || 0}
                    onChange={(e) =>
                      setExactHandFrequencies(
                        selectedHand,
                        activeGto.allIn || 0,
                        activeGto.raise,
                        Number(e.target.value) || 0
                      )
                    }
                    className="w-full bg-[#0d1117] border border-[#ece7dd]/15 rounded px-2 py-1 text-xs text-white font-mono"
                  />
                </div>
              </div>
            )}

            {/* Notas del spot (solo 1 línea limpia si hay y no está editando) */}
            {!isEditing && scenario.coachNotes?.[0] && (
              <p className="text-[11px] leading-relaxed text-[#ece7dd]/55 pt-1">
                {scenario.coachNotes[0]}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
