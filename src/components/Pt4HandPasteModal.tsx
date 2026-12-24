"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, Check, ClipboardPaste, Edit2, Plus, Users, X } from "lucide-react";
import {
  HAND_SPOT_META,
  PlayerNoteEntry,
  StreetName,
  StreetSequences,
  formatActionStep,
  getFirstActorForStreet,
} from "@/lib/poolAnalytics";
import { ParsedPt4HandCandidate, parsePt4HandText } from "@/lib/pt4HandParser";
import { renderCardsFourColor } from "@/components/HandTickerComposer";

interface Pt4HandPasteModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Si se abre desde la ficha de un jugador puntual, prioriza a ese jugador */
  preferredVillainName?: string;
  /** Guarda la mano directamente en uno o ambos jugadores (devuelve el nick principal para abrir su ficha) */
  onQuickSave: (items: Array<{ playerName: string; entry: PlayerNoteEntry }>) => void;
  /** Opcional: carga los datos parseados en el editor secuencial del jugador actual */
  onLoadIntoComposer?: (candidate: ParsedPt4HandCandidate) => void;
}

function candidateToNoteEntry(c: ParsedPt4HandCandidate, suffix = ""): PlayerNoteEntry {
  const firstPostflop = getFirstActorForStreet("F", c.heroPosition, c.villainPosition);
  const effectiveStack = Math.min(c.heroStackBb, c.villainStackBb);
  return {
    id: `pt4hand-${Date.now()}-${Math.random().toString(36).slice(2, 6)}${suffix}`,
    createdAt: new Date().toISOString(),
    category: c.villainHand ? "SHOWDOWN" : "GENERAL",
    text: c.summaryText,
    spot: c.spot,
    stackBb: effectiveStack,
    heroStackBb: c.heroStackBb,
    villainStackBb: c.villainStackBb,
    heroPosition: c.heroPosition,
    position: c.villainPosition,
    ...(c.otherIsHero ? {} : { otherPlayerName: c.otherPlayerName }),
    ipOop: firstPostflop === "V" ? "OOP" : "IP",
    ...(c.board ? { board: c.board } : {}),
    ...(c.heroHand ? { heroHand: c.heroHand } : {}),
    ...(c.villainHand ? { hand: c.villainHand } : {}),
    streets: c.streets,
  };
}

function renderPreviewStreets(streets: StreetSequences, otherLabel: string) {
  const active = (["PF", "F", "T", "R"] as StreetName[]).filter(
    (st) => streets[st] && streets[st].length > 0
  );
  return (
    <span className="inline-flex items-center gap-2 font-mono text-[11px]">
      {active.map((st, sIdx) => (
        <span key={st} className="inline-flex items-center gap-1 shrink-0">
          {sIdx > 0 && <span className="text-slate-700 mr-1">│</span>}
          <span className="text-slate-500 font-bold">{st}:</span>
          {streets[st].map((step, i) => (
            <span key={i} className="inline-flex items-center gap-0.5">
              {i > 0 && <span className="text-slate-600 mx-0.5">→</span>}
              <span
                className={
                  step.actor === "V"
                    ? "text-amber-300 font-bold"
                    : "text-sky-300 font-bold"
                }
              >
                {step.actor === "V" ? "V" : otherLabel}
              </span>
              <span className="text-slate-200">{formatActionStep(step).slice(2)}</span>
            </span>
          ))}
        </span>
      ))}
    </span>
  );
}

export default function Pt4HandPasteModal({
  isOpen,
  onClose,
  preferredVillainName,
  onQuickSave,
  onLoadIntoComposer,
}: Pt4HandPasteModalProps) {
  const [rawText, setRawText] = useState<string>("");
  const [selectedTarget, setSelectedTarget] = useState<string>("");
  const [saveBoth, setSaveBoth] = useState<boolean>(false);
  const [clipboardError, setClipboardError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setRawText("");
    setSelectedTarget("");
    setSaveBoth(false);
    setClipboardError(null);
    setTimeout(() => textareaRef.current?.focus(), 20);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  const parsed = useMemo(() => {
    if (!rawText.trim()) return null;
    return parsePt4HandText(rawText, preferredVillainName);
  }, [rawText, preferredVillainName]);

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

  const canSaveBoth = useMemo(() => {
    if (!parsed || !parsed.ok || !candidate) return false;
    return !candidate.otherIsHero && parsed.involvedPlayers.length >= 2;
  }, [parsed, candidate]);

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
    if (!parsed || !parsed.ok || !candidate) return;

    if (saveBoth && canSaveBoth) {
      const otherCandidate = parsed.buildForVillain(candidate.otherPlayerName);
      const items: Array<{ playerName: string; entry: PlayerNoteEntry }> = [
        {
          playerName: candidate.targetVillainName,
          entry: candidateToNoteEntry(candidate, "-a"),
        },
      ];
      if (otherCandidate) {
        items.push({
          playerName: otherCandidate.targetVillainName,
          entry: candidateToNoteEntry(otherCandidate, "-b"),
        });
      }
      onQuickSave(items);
      onClose();
      return;
    }

    onQuickSave([
      {
        playerName: candidate.targetVillainName,
        entry: candidateToNoteEntry(candidate),
      },
    ]);
    onClose();
  }

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-800 bg-slate-950/70 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ClipboardPaste className="w-4 h-4 text-[#d4943a]" />
            <div>
              <h2 className="text-sm font-bold text-white">
                Pegar Mano desde PokerTracker 4
              </h2>
              <p className="text-[11px] text-slate-400">
                Pegá el texto de la mano y la app carga spot, stacks, posiciones, board y secuencia automáticamente.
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

          {/* Resultado del parseo */}
          {parsed && !parsed.ok && (
            <div className="bg-rose-500/10 border border-rose-500/35 rounded-xl p-3 flex items-start gap-2 text-xs text-rose-200">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{parsed.error}</span>
            </div>
          )}

          {parsed && parsed.ok && candidate && (
            <div className="bg-slate-950 border border-emerald-500/35 rounded-xl p-3.5 space-y-3">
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

              {/* Selector de jugador destino */}
              <div className="space-y-1.5">
                <span className="text-[11px] text-slate-400 flex items-center gap-1">
                  <Users className="w-3.5 h-3.5 text-slate-500" />
                  <span>¿En la ficha de qué jugador guardar esta mano?</span>
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {parsed.involvedPlayers
                    .filter((name) => !parsed.heroName || name !== parsed.heroName)
                    .map((name) => {
                      const seat = parsed.seats.find((s) => s.playerName === name);
                      const isSel = !saveBoth && selectedTarget === name;
                      return (
                        <button
                          key={name}
                          type="button"
                          onClick={() => {
                            setSaveBoth(false);
                            setSelectedTarget(name);
                          }}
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

                  {canSaveBoth && (
                    <button
                      type="button"
                      onClick={() => setSaveBoth(true)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors ${
                        saveBoth
                          ? "bg-indigo-500/20 text-indigo-200 border-indigo-500/50"
                          : "bg-slate-900 text-slate-400 border-slate-800 hover:text-white"
                      }`}
                    >
                      Guardar en ambos
                    </button>
                  )}
                </div>
              </div>

              {/* Vista previa exacta del ticker de 1 renglón */}
              <div className="bg-slate-900 border border-slate-800 rounded-lg px-3 py-2.5 space-y-1">
                <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold block">
                  Así quedará en el ticker de {saveBoth ? "ambos jugadores" : candidate.targetVillainName}:
                </span>
                <div className="flex items-center gap-2 text-xs overflow-x-auto pb-0.5">
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold border shrink-0 ${HAND_SPOT_META[candidate.spot].badgeClass}`}
                  >
                    {HAND_SPOT_META[candidate.spot].label}
                  </span>
                  <span className="text-[10px] font-mono shrink-0">
                    <span className="text-sky-300 font-semibold">
                      {candidate.heroPosition}({candidate.heroStackBb}bb)
                    </span>
                    <span className="text-slate-600 mx-1">v</span>
                    <span className="text-amber-300 font-semibold">
                      {candidate.villainPosition}({candidate.villainStackBb}bb)
                    </span>
                  </span>
                  {candidate.board && (
                    <span className="px-1.5 py-0.5 rounded bg-slate-950 border border-slate-800 text-[11px] shrink-0">
                      {renderCardsFourColor(candidate.board)}
                    </span>
                  )}
                  {candidate.villainHand && (
                    <span className="px-1.5 py-0.5 rounded bg-[#1a222d] border border-[#d4943a]/45 text-[11px] shrink-0">
                      {renderCardsFourColor(candidate.villainHand)}
                    </span>
                  )}
                  {renderPreviewStreets(
                    candidate.streets,
                    candidate.otherIsHero ? "H" : candidate.heroPosition
                  )}
                </div>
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

          {onLoadIntoComposer && candidate && !saveBoth && (
            <button
              type="button"
              onClick={() => {
                onLoadIntoComposer(candidate);
                onClose();
              }}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 transition-colors"
            >
              <Edit2 className="w-3.5 h-3.5" />
              <span>Cargar en editor</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleConfirmSave}
            disabled={!candidate}
            className="px-4 py-1.5 rounded-lg bg-[#d4943a] hover:bg-[#e0a24a] disabled:opacity-35 text-slate-950 font-bold text-xs inline-flex items-center gap-1.5 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>
              {saveBoth && canSaveBoth
                ? "Guardar en ambos jugadores"
                : candidate
                ? `Asentar en ${candidate.targetVillainName}`
                : "Asentar mano"}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
