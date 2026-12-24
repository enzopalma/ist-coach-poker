"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  ClipboardPaste,
  Edit2,
  Layers,
  Plus,
  Users,
  X,
} from "lucide-react";
import {
  PlayerNoteEntry,
  getFirstActorForStreet,
} from "@/lib/poolAnalytics";
import { ParsedPt4HandCandidate, parsePt4HandText } from "@/lib/pt4HandParser";
import {
  STUDY_GENERAL_SPOT_ID,
  STUDY_SPOT_OPTIONS,
  StudyHandRecord,
  inferStudySpotIdFromHand,
  normalizeStudySpotId,
} from "@/lib/studyHands";
import HandMiniDisplay from "@/components/HandMiniDisplay";

interface StudyHandPasteModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Si se abre desde un spot puntual de la Sala de Estudio, preselecciona ese spot */
  defaultStudySpotId?: string;
  onSaveStudyHand: (hand: StudyHandRecord) => void;
  onLoadIntoComposer?: (hand: StudyHandRecord) => void;
}

function buildStudyHandRecord(params: {
  candidate: ParsedPt4HandCandidate;
  studySpotId: string;
  title: string;
  studyNote: string;
}): StudyHandRecord {
  const { candidate, studySpotId, title, studyNote } = params;
  const nowIso = new Date().toISOString();
  const id = `studyhand-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const firstPostflop = getFirstActorForStreet(
    "F",
    candidate.heroPosition,
    candidate.villainPosition
  );
  const effectiveStack = Math.min(candidate.heroStackBb, candidate.villainStackBb);

  const entry: PlayerNoteEntry = {
    id,
    createdAt: nowIso,
    category: candidate.villainHand ? "SHOWDOWN" : "GENERAL",
    text: candidate.summaryText,
    spot: candidate.spot,
    stackBb: effectiveStack,
    heroStackBb: candidate.heroStackBb,
    villainStackBb: candidate.villainStackBb,
    heroPosition: candidate.heroPosition,
    position: candidate.villainPosition,
    ...(candidate.otherIsHero ? {} : { otherPlayerName: candidate.otherPlayerName }),
    ipOop: firstPostflop === "V" ? "OOP" : "IP",
    ...(candidate.board ? { board: candidate.board } : {}),
    ...(candidate.heroHand ? { heroHand: candidate.heroHand } : {}),
    ...(candidate.villainHand ? { hand: candidate.villainHand } : {}),
    streets: candidate.streets,
  };

  return {
    id,
    studySpotId: normalizeStudySpotId(studySpotId),
    title: title.trim(),
    studyNote: studyNote.trim(),
    villainLabel: candidate.targetVillainName || "Villano",
    entry,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export default function StudyHandPasteModal({
  isOpen,
  onClose,
  defaultStudySpotId,
  onSaveStudyHand,
  onLoadIntoComposer,
}: StudyHandPasteModalProps) {
  const [rawText, setRawText] = useState<string>("");
  const [selectedTarget, setSelectedTarget] = useState<string>("");
  const [studySpotId, setStudySpotId] = useState<string>(
    defaultStudySpotId ? normalizeStudySpotId(defaultStudySpotId) : STUDY_GENERAL_SPOT_ID
  );
  const [autoDetectedSpot, setAutoDetectedSpot] = useState<boolean>(false);
  const [title, setTitle] = useState<string>("");
  const [studyNote, setStudyNote] = useState<string>("");
  const [clipboardError, setClipboardError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setRawText("");
    setSelectedTarget("");
    setStudySpotId(
      defaultStudySpotId ? normalizeStudySpotId(defaultStudySpotId) : STUDY_GENERAL_SPOT_ID
    );
    setAutoDetectedSpot(false);
    setTitle("");
    setStudyNote("");
    setClipboardError(null);
    setTimeout(() => textareaRef.current?.focus(), 20);
  }, [isOpen, defaultStudySpotId]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [isOpen, onClose]);

  const parsed = useMemo(() => {
    if (!rawText.trim()) return null;
    return parsePt4HandText(rawText);
  }, [rawText]);

  useEffect(() => {
    if (parsed && parsed.ok) {
      setSelectedTarget((prev) =>
        prev && parsed.seats.some((s) => s.playerName === prev)
          ? prev
          : parsed.defaultVillainName
      );
    }
  }, [parsed]);

  const candidate = useMemo(() => {
    if (!parsed || !parsed.ok) return null;
    const target = selectedTarget || parsed.defaultVillainName;
    return parsed.buildForVillain(target);
  }, [parsed, selectedTarget]);

  // Si no viene un spot fijo desde la vista padre, sugerir el spot automáticamente al pegar
  useEffect(() => {
    if (!candidate || defaultStudySpotId) return;
    const inferred = inferStudySpotIdFromHand({
      spot: candidate.spot,
      heroPosition: candidate.heroPosition,
      villainPosition: candidate.villainPosition,
      streets: candidate.streets,
    });
    setStudySpotId(inferred);
    setAutoDetectedSpot(inferred !== STUDY_GENERAL_SPOT_ID);
  }, [candidate, defaultStudySpotId]);

  const previewRecord = useMemo(() => {
    if (!candidate) return null;
    return buildStudyHandRecord({
      candidate,
      studySpotId,
      title,
      studyNote,
    });
  }, [candidate, studySpotId, title, studyNote]);

  async function handlePasteFromClipboard() {
    setClipboardError(null);
    try {
      const txt = await navigator.clipboard.readText();
      if (!txt || !txt.trim()) {
        setClipboardError("El portapapeles está vacío. Copiá primero la mano desde PT4.");
        return;
      }
      setRawText(txt);
    } catch {
      setClipboardError("El navegador bloqueó el portapapeles. Pegá con Ctrl+V en el cuadro.");
      textareaRef.current?.focus();
    }
  }

  function handleConfirmSave() {
    if (!candidate) return;
    const record = buildStudyHandRecord({
      candidate,
      studySpotId,
      title,
      studyNote,
    });
    onSaveStudyHand(record);
    onClose();
  }

  function handleLoadInEditor() {
    if (!candidate || !onLoadIntoComposer) return;
    const record = buildStudyHandRecord({
      candidate,
      studySpotId,
      title,
      studyNote,
    });
    onLoadIntoComposer(record);
    onClose();
  }

  if (!isOpen) return null;

  const nonHeroInvolved =
    parsed && parsed.ok
      ? parsed.involvedPlayers.filter(
          (name) => !parsed.heroName || name !== parsed.heroName
        )
      : [];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-800 bg-slate-950/70 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ClipboardPaste className="w-4 h-4 text-[#d4943a]" />
            <div>
              <h2 className="text-sm font-bold text-white">
                Pegar Mano de Ejemplo desde PokerTracker 4
              </h2>
              <p className="text-[11px] text-slate-400">
                Pegá el texto de la mano y la Sala de Estudio extrae cartas, stacks, posiciones, board y secuencia automáticamente.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 space-y-3.5 overflow-y-auto">
          {/* Botón rápido portapapeles + Textarea */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-slate-400">
                Copiá la mano en PT4 (<em>Copy Hand Text</em>) y pegala acá:
              </span>
              <div className="flex items-center gap-2">
                {rawText && (
                  <button
                    type="button"
                    onClick={() => setRawText("")}
                    className="text-[11px] text-slate-400 hover:text-white"
                  >
                    Limpiar
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handlePasteFromClipboard()}
                  className="px-2.5 py-1 rounded-lg bg-[#d4943a]/15 hover:bg-[#d4943a]/25 border border-[#d4943a]/45 text-[#ecc488] text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors"
                >
                  <ClipboardPaste className="w-3.5 h-3.5" />
                  <span>Pegar del portapapeles</span>
                </button>
              </div>
            </div>

            <textarea
              ref={textareaRef}
              rows={5}
              value={rawText}
              onChange={(e) => {
                setRawText(e.target.value);
                setClipboardError(null);
              }}
              placeholder="PokerStars Hand #263095393511: Hold'em No Limit ($0.05/$0.10 USD)..."
              className="w-full bg-slate-950 border border-slate-800 focus:border-[#d4943a]/70 rounded-xl p-3 text-[11px] font-mono text-slate-200 placeholder:text-slate-600 focus:outline-none resize-y"
            />

            {clipboardError && (
              <p className="text-[11px] text-amber-300">{clipboardError}</p>
            )}
          </div>

          {/* Error de parseo */}
          {parsed && !parsed.ok && (
            <div className="bg-rose-500/10 border border-rose-500/35 rounded-xl p-3 flex items-start gap-2 text-xs text-rose-200">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{parsed.error}</span>
            </div>
          )}

          {/* Resultado parseado + opciones de estudio + vista previa gráfica */}
          {parsed && parsed.ok && candidate && previewRecord && (
            <div className="bg-slate-950 border border-emerald-500/35 rounded-xl p-3.5 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-1.5 text-emerald-300 font-semibold">
                  <Check className="w-4 h-4" />
                  <span>
                    Mano detectada{parsed.stakeLabel ? ` (${parsed.stakeLabel})` : ""}
                    {!candidate.otherIsHero ? " · Mano observada (sin Hero)" : ""}
                  </span>
                </div>
                {parsed.handId && (
                  <span className="text-[10px] font-mono text-slate-500">
                    #{parsed.handId}
                  </span>
                )}
              </div>

              {/* Si hubo más de 1 rival involucrado, permitir elegir el rival principal */}
              {nonHeroInvolved.length > 1 && (
                <div className="space-y-1.5">
                  <span className="text-[11px] text-slate-400 flex items-center gap-1">
                    <Users className="w-3.5 h-3.5 text-slate-500" />
                    <span>Rival principal del ejemplo:</span>
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {nonHeroInvolved.map((name) => {
                      const seat = parsed.seats.find((s) => s.playerName === name);
                      const isSel = selectedTarget === name;
                      return (
                        <button
                          key={name}
                          type="button"
                          onClick={() => setSelectedTarget(name)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors ${
                            isSel
                              ? "bg-amber-500/20 text-amber-200 border-amber-500/50"
                              : "bg-slate-900 text-slate-300 border-slate-800 hover:text-white"
                          }`}
                        >
                          {name}
                          {seat && (
                            <span className="ml-1 text-[10px] font-mono text-slate-400">
                              ({seat.position} · {seat.stackBb}bb)
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Spot de Estudio + Título + Nota opcional */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[11px] text-slate-400 font-medium flex items-center justify-between gap-1 mb-1">
                    <span className="inline-flex items-center gap-1">
                      <Layers className="w-3 h-3 text-emerald-400" />
                      <span>Spot de estudio</span>
                    </span>
                    {autoDetectedSpot && (
                      <span className="text-[9px] font-mono text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-1.5 py-0.2 rounded">
                        Auto-detectado
                      </span>
                    )}
                  </label>
                  <select
                    value={studySpotId}
                    onChange={(e) => {
                      setStudySpotId(e.target.value);
                      setAutoDetectedSpot(false);
                    }}
                    className="w-full bg-slate-900 border border-slate-800 focus:border-emerald-500/60 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none"
                  >
                    {STUDY_SPOT_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-[11px] text-slate-400 font-medium block mb-1">
                    Título / Concepto que ilustra (opcional)
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Ej: C-Bet 33% flop seco + Overbet turn"
                    className="w-full bg-slate-900 border border-slate-800 focus:border-emerald-500/60 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder:text-slate-600 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] text-slate-400 font-medium block mb-1">
                  Nota / Conclusión de estudio (opcional)
                </label>
                <textarea
                  rows={2}
                  value={studyNote}
                  onChange={(e) => setStudyNote(e.target.value)}
                  placeholder="Ej: Rival capado en turn blanco, presionamos pares medios con overbet polarizado..."
                  className="w-full bg-slate-900 border border-slate-800 focus:border-emerald-500/60 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder:text-slate-600 focus:outline-none resize-y"
                />
              </div>

              {/* Vista previa gráfica directa */}
              <div className="rounded-xl overflow-hidden border border-slate-800">
                <HandMiniDisplay
                  playerName={previewRecord.villainLabel}
                  entry={previewRecord.entry}
                  studyTitle={previewRecord.title}
                  studyNote={previewRecord.studyNote}
                />
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-800 bg-slate-950/60 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg text-xs text-slate-400 hover:text-white transition-colors"
          >
            Cancelar
          </button>

          {onLoadIntoComposer && candidate && (
            <button
              type="button"
              onClick={handleLoadInEditor}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 transition-colors"
            >
              <Edit2 className="w-3.5 h-3.5" />
              <span>Editar antes de guardar</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleConfirmSave}
            disabled={!candidate}
            className="px-4 py-1.5 rounded-lg bg-[#d4943a] hover:bg-[#e0a24a] disabled:opacity-35 text-slate-950 font-bold text-xs inline-flex items-center gap-1.5 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Guardar mano de ejemplo</span>
          </button>
        </div>
      </div>
    </div>
  );
}
