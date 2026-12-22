"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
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
import { Edit3, Home, RotateCcw, Save, Upload } from "lucide-react";

type MiniBrush = "RAISE_100" | "CALL_100" | "ALLIN_100" | "RAISE_50_CALL_50" | "RAISE_50_FOLD_50" | "FOLD_100";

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
  const [hoveredHand, setHoveredHand] = useState<string>("AKs");
  const [isImportOpen, setIsImportOpen] = useState(false);

  // Compact inline paint editor
  const [isEditing, setIsEditing] = useState(false);
  const [activeBrush, setActiveBrush] = useState<MiniBrush>("RAISE_100");
  const [localFreqs, setLocalFreqs] = useState<Frequencies>({});
  const [isMouseDown, setIsMouseDown] = useState(false);

  // Load overrides & last spot + sync across windows via storage event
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
  const activeHandFreq = displayedFreqs[hoveredHand] || {
    raise: 0,
    call: 0,
    allIn: 0,
    fold: 100,
  };

  // Live summary when editing, static summary otherwise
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
      {/* Slim Architectural Top Bar */}
      <header className="shrink-0 border-b border-[#ece7dd]/10 bg-[#151b23] px-3 py-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <IstLogo size={24} />
          <div className="min-w-0 leading-tight">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-semibold text-[#ece7dd] truncate">
                {activeSpot.title}
              </span>
              {isOverridden && (
                <span className="rounded bg-[#2e8b8b]/20 border border-[#2e8b8b]/45 px-1 py-0.2 font-mono text-[9px] text-[#7adada] shrink-0">
                  Custom
                </span>
              )}
            </div>
            <span className="block font-mono text-[10px] text-[#d4943a] truncate">
              {activeSpot.sizing}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {!isEditing ? (
            <>
              <button
                type="button"
                onClick={() => setIsEditing(true)}
                className="inline-flex items-center gap-1 rounded border border-[#ece7dd]/14 bg-[#0d1117] px-2 py-1 text-[10px] font-medium text-[#ece7dd]/75 hover:border-[#d4943a]/60 hover:text-[#ece7dd] transition-colors"
                title="Pintar / editar celdas"
              >
                <Edit3 className="h-3 w-3 text-[#d4943a]" />
                <span>Editar</span>
              </button>
              <button
                type="button"
                onClick={() => setIsImportOpen(true)}
                className="inline-flex items-center gap-1 rounded border border-[#ece7dd]/14 bg-[#0d1117] px-2 py-1 text-[10px] font-medium text-[#ece7dd]/75 hover:border-[#d4943a]/60 hover:text-[#ece7dd] transition-colors"
                title="Importar rango en texto"
              >
                <Upload className="h-3 w-3" />
              </button>
              <Link
                href="/"
                className="inline-flex items-center justify-center rounded border border-[#ece7dd]/14 bg-[#0d1117] p-1 text-[#ece7dd]/55 hover:border-[#d4943a]/60 hover:text-[#ece7dd] transition-colors"
                title="Abrir pantalla principal IST"
              >
                <Home className="h-3.5 w-3.5" />
              </Link>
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
                  className="inline-flex items-center gap-1 rounded border border-[#ece7dd]/14 bg-[#0d1117] px-2 py-1 text-[10px] text-[#ece7dd]/70 hover:text-white"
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
                className="rounded border border-[#ece7dd]/14 bg-[#0d1117] px-2 py-1 text-[10px] text-[#ece7dd]/70 hover:text-white"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSaveEdit}
                className="inline-flex items-center gap-1 rounded bg-[#2e8b8b] px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-[#359c9c]"
              >
                <Save className="h-3 w-3" />
                <span>Guardar</span>
              </button>
            </>
          )}
        </div>
      </header>

      {/* Ultra-Fast Botonera */}
      <section className="shrink-0 border-b border-[#ece7dd]/10 bg-[#121720] px-3 py-2">
        <QuickSpotBar
          spots={spots}
          activeId={activeSpot.id}
          importedIds={new Set(Object.keys(overrides))}
          onSelect={setSelectedId}
          compact
        />

        {/* Compact Brush Strip when editing */}
        {isEditing && (
          <div className="mt-2 pt-2 border-t border-[#ece7dd]/10 flex flex-wrap items-center gap-1">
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

      {/* Compact Action Frequency Bar */}
      <div className="shrink-0 px-3 py-1.5 flex items-center justify-between gap-2 text-[11px] font-mono border-b border-[#ece7dd]/8 bg-[#0d1117]">
        <div className="flex items-center gap-3">
          {(summary.allInPct ?? 0) > 0 && (
            <span className="flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#881337] border border-rose-700 inline-block" />
              <span className="text-[#ece7dd]/65">All-In</span>
              <strong className="text-white">{summary.allInPct}%</strong>
            </span>
          )}
          {summary.raisePct > 0 && (
            <span className="flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm bg-rose-500 inline-block" />
              <span className="text-[#ece7dd]/65">{meta.raiseActionName}</span>
              <strong className="text-white">{summary.raisePct}%</strong>
            </span>
          )}
          {summary.callPct > 0 && (
            <span className="flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500 inline-block" />
              <span className="text-[#ece7dd]/65">Call</span>
              <strong className="text-white">{summary.callPct}%</strong>
            </span>
          )}
        </div>
        <span className="text-[#d4943a] text-[10px]">
          {(100 - summary.foldPct).toFixed(1)}% ({summary.totalCombosPlayed}c)
        </span>
      </div>

      {/* Main 13x13 Square Matrix — fills available compact window height cleanly */}
      <main className="flex-1 min-h-0 flex items-center justify-center p-2">
        <div
          className="grid grid-cols-13 gap-[2px] w-full h-full max-w-[min(100%,calc(100vh-225px))] aspect-square"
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
              const isSelected = hoveredHand === hand;
              const isPair = rowIdx === colIdx;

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
                  className={`relative rounded-[3px] border flex items-center justify-center leading-none transition-transform ${
                    isSelected
                      ? "border-white ring-1 ring-white z-10 scale-[1.06]"
                      : isEditing
                      ? "cursor-crosshair border-slate-800 hover:border-[#d4943a]"
                      : isPair
                      ? "border-slate-600/80"
                      : "border-slate-800/80"
                  }`}
                  style={{
                    background: `linear-gradient(to right,
                      #881337 0%,
                      #881337 ${a}%,
                      #e11d48 ${a}%,
                      #e11d48 ${a + r}%,
                      #10b981 ${a + r}%,
                      #10b981 ${a + r + c}%,
                      #111827 ${a + r + c}%,
                      #111827 100%)`,
                  }}
                >
                  <span
                    className={`text-[9px] sm:text-[10px] font-bold tracking-tight ${
                      played > 15 ? "text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.65)]" : "text-slate-500"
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

      {/* Bottom 1-line Hand Readout + Hotkeys */}
      <footer className="shrink-0 border-t border-[#ece7dd]/10 bg-[#151b23] px-3 py-1.5 flex items-center justify-between gap-2 font-mono text-[10px]">
        <div className="flex items-center gap-2.5 min-w-0 truncate">
          <span className="font-bold text-[#ece7dd] text-xs">{hoveredHand}</span>
          {(activeHandFreq.allIn || 0) > 0 && (
            <span className="text-rose-300">AI {activeHandFreq.allIn}%</span>
          )}
          {activeHandFreq.raise > 0 && (
            <span className="text-rose-400">R {activeHandFreq.raise}%</span>
          )}
          {activeHandFreq.call > 0 && (
            <span className="text-emerald-400">C {activeHandFreq.call}%</span>
          )}
          <span className="text-[#ece7dd]/45">F {activeHandFreq.fold}%</span>
          <span className="text-[#ece7dd]/35 hidden sm:inline">
            · {getHandCombos(hoveredHand)}c
          </span>
        </div>
        <span className="text-[#ece7dd]/35 shrink-0 hidden sm:inline">
          Q-Y Acción · 1-6 Hero · A-H Vs
        </span>
      </footer>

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
