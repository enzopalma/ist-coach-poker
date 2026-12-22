"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  ALL_SPOTS,
  CATEGORY_META,
  Frequencies,
  OVERRIDES_KEY,
  RangeOverride,
  applyOverride,
  rangeToText,
} from "@/data/spots";
import {
  HandFrequencies,
  RANKS,
  getAll169Hands,
  getHandCombos,
  getHandLabel,
} from "@/data/pokerRanges";
import QuickSpotBar from "@/components/QuickSpotBar";
import RangeImportModal from "@/components/RangeImportModal";
import IstLogo from "@/components/scene/IstLogo";
import { Edit3, RotateCcw, Save, Upload } from "lucide-react";

type MiniBrush =
  | "RAISE_100"
  | "CALL_100"
  | "ALLIN_100"
  | "RAISE_50_CALL_50"
  | "RAISE_50_FOLD_50"
  | "FOLD_100";

const MINI_BRUSHES: { id: MiniBrush; label: string; dot: string; freqs: HandFrequencies }[] = [
  { id: "RAISE_100", label: "Raise", dot: "bg-rose-500", freqs: { raise: 100, call: 0, allIn: 0, fold: 0 } },
  { id: "CALL_100", label: "Call", dot: "bg-emerald-500", freqs: { raise: 0, call: 100, allIn: 0, fold: 0 } },
  { id: "ALLIN_100", label: "All-In", dot: "bg-red-900 border border-red-500", freqs: { raise: 0, call: 0, allIn: 100, fold: 0 } },
  { id: "RAISE_50_CALL_50", label: "50 R/C", dot: "bg-amber-400", freqs: { raise: 50, call: 50, allIn: 0, fold: 0 } },
  { id: "RAISE_50_FOLD_50", label: "50 R/F", dot: "bg-rose-400/60", freqs: { raise: 50, call: 0, allIn: 0, fold: 50 } },
  { id: "FOLD_100", label: "Fold", dot: "bg-slate-800 border border-slate-600", freqs: { raise: 0, call: 0, allIn: 0, fold: 100 } },
];

interface CompactRangeVisorProps {
  initialSpotId?: string;
}

export default function CompactRangeVisor({ initialSpotId }: CompactRangeVisorProps) {
  const [selectedId, setSelectedId] = useState<string>(() => {
    if (initialSpotId && ALL_SPOTS.some((s) => s.id === initialSpotId)) {
      return initialSpotId;
    }
    return "BTN_RFI";
  });
  const [overrides, setOverrides] = useState<Record<string, RangeOverride>>({});
  const [hoveredHand, setHoveredHand] = useState<string | null>(null);
  const [isImportOpen, setIsImportOpen] = useState(false);

  // Compact inline paint editor
  const [isEditing, setIsEditing] = useState(false);
  const [activeBrush, setActiveBrush] = useState<MiniBrush>("RAISE_100");
  const [localFreqs, setLocalFreqs] = useState<Frequencies>({});
  const [isMouseDown, setIsMouseDown] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(OVERRIDES_KEY);
      if (saved) setOverrides(JSON.parse(saved));
      if (!initialSpotId) {
        const last = localStorage.getItem("ist-coach-last-spot");
        if (last && ALL_SPOTS.some((s) => s.id === last)) {
          setSelectedId(last);
        }
      }
    } catch {
      /* ignore */
    }

    function onStorage(e: StorageEvent) {
      if (e.key === OVERRIDES_KEY) {
        try {
          setOverrides(e.newValue ? JSON.parse(e.newValue) : {});
        } catch {
          /* ignore */
        }
      }
    }
    const onMouseUp = () => setIsMouseDown(false);
    window.addEventListener("storage", onStorage);
    window.addEventListener("mouseup", onMouseUp);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("mouseup", onMouseUp);
    };
  }, [initialSpotId]);

  useEffect(() => {
    try {
      localStorage.setItem("ist-coach-last-spot", selectedId);
    } catch {
      /* ignore */
    }
  }, [selectedId]);

  const spots = useMemo(
    () => ALL_SPOTS.map((s) => (overrides[s.id] ? applyOverride(s, overrides[s.id]) : s)),
    [overrides]
  );

  const activeSpot = useMemo(
    () => spots.find((s) => s.id === selectedId) || spots[0],
    [spots, selectedId]
  );

  useEffect(() => {
    setLocalFreqs({ ...activeSpot.frequencies });
    setIsEditing(false);
  }, [activeSpot.id, activeSpot.frequencies]);

  function persistOverrides(next: Record<string, RangeOverride>) {
    setOverrides(next);
    try {
      localStorage.setItem(OVERRIDES_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  }

  function applyBrush(hand: string) {
    const brush = MINI_BRUSHES.find((b) => b.id === activeBrush);
    if (!brush) return;
    setLocalFreqs((prev) => ({ ...prev, [hand]: { ...brush.freqs } }));
  }

  function handleSaveEdit() {
    const ov: RangeOverride = {
      raise: rangeToText(localFreqs, "raise"),
      call: rangeToText(localFreqs, "call"),
      allIn: rangeToText(localFreqs, "allIn"),
    };
    persistOverrides({ ...overrides, [activeSpot.id]: ov });
    setIsEditing(false);
  }

  const displayedFreqs = isEditing ? localFreqs : activeSpot.frequencies;
  const hoveredFreq = hoveredHand
    ? displayedFreqs[hoveredHand] || { raise: 0, call: 0, allIn: 0, fold: 100 }
    : null;

  const summary = useMemo(() => {
    if (!isEditing) return activeSpot.gtoSummary;
    let rC = 0,
      cC = 0,
      aC = 0,
      fC = 0;
    for (const h of getAll169Hands()) {
      const f = localFreqs[h];
      if (!f) continue;
      const cb = getHandCombos(h);
      aC += (cb * (f.allIn || 0)) / 100;
      rC += (cb * (f.raise || 0)) / 100;
      cC += (cb * (f.call || 0)) / 100;
      fC += (cb * (f.fold || 0)) / 100;
    }
    return {
      raisePct: Number(((rC / 1326) * 100).toFixed(1)),
      callPct: Number(((cC / 1326) * 100).toFixed(1)),
      allInPct: Number(((aC / 1326) * 100).toFixed(1)),
      foldPct: Number(((fC / 1326) * 100).toFixed(1)),
      totalCombosPlayed: Math.round(rC + cC + aC),
    };
  }, [isEditing, activeSpot.gtoSummary, localFreqs]);

  const meta = CATEGORY_META[activeSpot.category];
  const isOverridden = Boolean(overrides[activeSpot.id]);

  return (
    <div className="h-screen w-screen overflow-hidden bg-[#0d1117] text-[#ece7dd] flex flex-col select-none">
      {/* Ultra-slim Top Bar */}
      <header className="shrink-0 border-b border-[#ece7dd]/8 bg-[#131820] px-2.5 py-1.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <IstLogo size={20} />
          <span className="text-xs font-semibold text-[#ece7dd] truncate">
            {activeSpot.title}
          </span>
          <span className="font-mono text-[10px] text-[#d4943a]/90 shrink-0 hidden sm:inline">
            {activeSpot.sizing}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {!isEditing ? (
            <>
              <button
                type="button"
                onClick={() => setIsEditing(true)}
                className="inline-flex items-center gap-1 rounded border border-[#ece7dd]/12 bg-[#0d1117] px-2 py-0.5 text-[10px] text-[#ece7dd]/70 hover:border-[#d4943a]/60 hover:text-[#ece7dd] transition-colors"
              >
                <Edit3 className="h-3 w-3 text-[#d4943a]" />
                <span>Editar</span>
              </button>
              <button
                type="button"
                onClick={() => setIsImportOpen(true)}
                className="inline-flex items-center justify-center rounded border border-[#ece7dd]/12 bg-[#0d1117] p-1 text-[#ece7dd]/60 hover:border-[#d4943a]/60 hover:text-[#ece7dd] transition-colors"
                title="Importar rango"
              >
                <Upload className="h-3 w-3" />
              </button>
            </>
          ) : (
            <>
              {isOverridden && (
                <button
                  type="button"
                  onClick={() => {
                    const next = { ...overrides };
                    delete next[activeSpot.id];
                    persistOverrides(next);
                    setIsEditing(false);
                  }}
                  className="inline-flex items-center justify-center rounded border border-[#ece7dd]/12 bg-[#0d1117] p-1 text-[#ece7dd]/65 hover:text-white"
                  title="Restablecer original"
                >
                  <RotateCcw className="h-3 w-3" />
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setLocalFreqs({ ...activeSpot.frequencies });
                  setIsEditing(false);
                }}
                className="rounded border border-[#ece7dd]/12 bg-[#0d1117] px-2 py-0.5 text-[10px] text-[#ece7dd]/70 hover:text-white"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSaveEdit}
                className="inline-flex items-center gap-1 rounded bg-[#2e8b8b] px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-[#359c9c]"
              >
                <Save className="h-3 w-3" />
                <span>Guardar</span>
              </button>
            </>
          )}
        </div>
      </header>

      {/* Clean Compact Botonera */}
      <section className="shrink-0 border-b border-[#ece7dd]/8 bg-[#10151d] px-2.5 py-1.5">
        <QuickSpotBar
          spots={spots}
          activeId={activeSpot.id}
          importedIds={new Set(Object.keys(overrides))}
          onSelect={setSelectedId}
          compact
        />

        {isEditing && (
          <div className="mt-1.5 pt-1.5 border-t border-[#ece7dd]/8 flex flex-wrap items-center gap-1">
            {MINI_BRUSHES.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => setActiveBrush(b.id)}
                className={`px-2 py-0.5 rounded text-[10px] font-medium border flex items-center gap-1 transition-colors ${
                  activeBrush === b.id
                    ? "bg-[#1f2937] text-white border-[#d4943a]"
                    : "bg-[#0d1117] text-[#ece7dd]/65 border-[#ece7dd]/10 hover:text-white"
                }`}
              >
                <span className={`h-2 w-2 rounded-sm ${b.dot}`} />
                <span>{b.label}</span>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Single Quiet Summary & Hover Readout Strip (zero footer needed) */}
      <div className="shrink-0 px-2.5 py-1 flex items-center justify-between gap-2 text-[11px] font-mono bg-[#0d1117]">
        <div className="flex items-center gap-2.5">
          {(summary.allInPct ?? 0) > 0 && (
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-sm bg-[#881337] inline-block" />
              <span className="text-[#ece7dd]/55">AI</span>
              <strong className="text-[#ece7dd]">{summary.allInPct}%</strong>
            </span>
          )}
          {summary.raisePct > 0 && (
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-sm bg-rose-500 inline-block" />
              <span className="text-[#ece7dd]/55">{meta.raiseActionName}</span>
              <strong className="text-[#ece7dd]">{summary.raisePct}%</strong>
            </span>
          )}
          {summary.callPct > 0 && (
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-sm bg-emerald-500 inline-block" />
              <span className="text-[#ece7dd]/55">Call</span>
              <strong className="text-[#ece7dd]">{summary.callPct}%</strong>
            </span>
          )}
        </div>

        {/* Inline hover detail without taking extra vertical space */}
        <div className="flex items-center gap-2 text-[10px] text-[#ece7dd]/60">
          {hoveredHand && hoveredFreq ? (
            <>
              <span className="font-bold text-[#ece7dd]">{hoveredHand}</span>
              {(hoveredFreq.allIn || 0) > 0 && (
                <span className="text-rose-300">AI {hoveredFreq.allIn}%</span>
              )}
              {hoveredFreq.raise > 0 && (
                <span className="text-rose-400">R {hoveredFreq.raise}%</span>
              )}
              {hoveredFreq.call > 0 && (
                <span className="text-emerald-400">C {hoveredFreq.call}%</span>
              )}
              {hoveredFreq.fold > 0 && hoveredFreq.fold < 100 && (
                <span className="text-[#ece7dd]/40">F {hoveredFreq.fold}%</span>
              )}
              {hoveredFreq.fold === 100 && (
                <span className="text-[#ece7dd]/40">Fold</span>
              )}
            </>
          ) : (
            <span className="text-[#d4943a]/85">
              {(100 - summary.foldPct).toFixed(1)}%
            </span>
          )}
        </div>
      </div>

      {/* Main 13x13 Matrix — Maximum Clarity & Screen Share */}
      <main
        className="flex-1 min-h-0 flex items-center justify-center px-2 pb-2 pt-0.5"
        onMouseLeave={() => setHoveredHand(null)}
      >
        <div
          className="grid grid-cols-13 gap-[2px] w-full h-full max-w-[min(100%,calc(100vh-158px))] aspect-square"
          onMouseDown={() => setIsMouseDown(true)}
        >
          {RANKS.map((_, rowIdx) =>
            RANKS.map((__, colIdx) => {
              const hand = getHandLabel(rowIdx, colIdx);
              const f = displayedFreqs[hand] || {
                raise: 0,
                call: 0,
                allIn: 0,
                fold: 100,
              };
              const a = f.allIn || 0;
              const r = f.raise || 0;
              const c = f.call || 0;
              const played = a + r + c;
              const isHovered = hoveredHand === hand;

              return (
                <button
                  key={hand}
                  type="button"
                  onClick={() => {
                    setHoveredHand(hand);
                    if (isEditing) applyBrush(hand);
                  }}
                  onMouseEnter={() => {
                    setHoveredHand(hand);
                    if (isEditing && isMouseDown) applyBrush(hand);
                  }}
                  className={`relative rounded-[3px] flex items-center justify-center leading-none transition-shadow ${
                    isHovered
                      ? "ring-1 ring-[#ece7dd] z-10"
                      : isEditing
                      ? "cursor-crosshair"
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
                    className={`text-[11px] sm:text-xs font-semibold tracking-tight ${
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
      </main>

      <RangeImportModal
        isOpen={isImportOpen}
        spot={activeSpot}
        isImported={isOverridden}
        onClose={() => setIsImportOpen(false)}
        onSave={(ov) => persistOverrides({ ...overrides, [activeSpot.id]: ov })}
        onReset={() => {
          const next = { ...overrides };
          delete next[activeSpot.id];
          persistOverrides(next);
        }}
      />
    </div>
  );
}
