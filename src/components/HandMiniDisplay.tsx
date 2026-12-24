"use client";

import React, { useMemo } from "react";
import {
  HAND_SPOT_META,
  PlayerNoteEntry,
  StreetActionStep,
  StreetName,
  StreetSequences,
  VillainPosition,
  formatActionStep,
  getFirstActorForStreet,
} from "@/lib/poolAnalytics";

interface HandMiniDisplayProps {
  playerName: string;
  entry: PlayerNoteEntry;
  studyTitle?: string;
  studyNote?: string;
}

interface ParsedCard {
  rank: string;
  suit: "s" | "h" | "d" | "c";
}

const SUIT_STYLES: Record<
  ParsedCard["suit"],
  { symbol: string; textClass: string; borderClass: string; bgClass: string }
> = {
  s: {
    symbol: "♠",
    textClass: "text-slate-100",
    borderClass: "border-slate-600/80",
    bgClass: "bg-slate-900",
  },
  h: {
    symbol: "♥",
    textClass: "text-rose-400",
    borderClass: "border-rose-500/45",
    bgClass: "bg-rose-950/35",
  },
  d: {
    symbol: "♦",
    textClass: "text-sky-400",
    borderClass: "border-sky-500/45",
    bgClass: "bg-sky-950/35",
  },
  c: {
    symbol: "♣",
    textClass: "text-emerald-400",
    borderClass: "border-emerald-500/45",
    bgClass: "bg-emerald-950/35",
  },
};

function parseExactCards(raw?: string): ParsedCard[] {
  if (!raw) return [];
  const compact = raw.trim().replace(/\s+/g, "");
  if (!/^([AKQJT2-9][shdc]){1,5}$/i.test(compact)) return [];
  const out: ParsedCard[] = [];
  for (let i = 0; i < compact.length; i += 2) {
    out.push({
      rank: compact[i].toUpperCase(),
      suit: compact[i + 1].toLowerCase() as ParsedCard["suit"],
    });
  }
  return out;
}

function MiniPlayingCard({
  card,
  size = "md",
}: {
  card: ParsedCard;
  size?: "sm" | "md";
}) {
  const st = SUIT_STYLES[card.suit];
  const dims =
    size === "sm"
      ? "w-6 h-8 text-[11px] rounded"
      : "w-8 h-11 text-xs rounded-md";
  return (
    <div
      className={`${dims} ${st.bgClass} ${st.borderClass} border flex flex-col items-center justify-center leading-none font-mono font-black shadow-sm select-none shrink-0`}
    >
      <span className={st.textClass}>{card.rank}</span>
      <span className={`${st.textClass} text-[10px] mt-0.5`}>{st.symbol}</span>
    </div>
  );
}

function MiniCardBack() {
  return (
    <div className="w-6 h-8 rounded border border-slate-700/90 bg-gradient-to-br from-slate-800 to-slate-950 flex items-center justify-center shrink-0">
      <div className="w-3.5 h-5 rounded-xs border border-[#d4943a]/30 bg-[#d4943a]/10" />
    </div>
  );
}

interface AnnotatedStep {
  step: StreetActionStep;
  potPct: number | null;
}

interface PotSimulation {
  hasReliablePot: boolean;
  streetStartPot: Record<StreetName, number>;
  annotatedStreets: Record<StreetName, AnnotatedStep[]>;
  finalPot: number;
}

function simulateHandPot(
  streets: StreetSequences,
  heroPos?: VillainPosition,
  villainPos?: VillainPosition
): PotSimulation {
  const hasPf = streets.PF.length > 0;
  const annotated: Record<StreetName, AnnotatedStep[]> = {
    PF: [],
    F: [],
    T: [],
    R: [],
  };
  const streetStartPot: Record<StreetName, number> = {
    PF: 1.5,
    F: 0,
    T: 0,
    R: 0,
  };

  if (!hasPf) {
    (["F", "T", "R"] as StreetName[]).forEach((st) => {
      annotated[st] = streets[st].map((step) => ({ step, potPct: null }));
    });
    return {
      hasReliablePot: false,
      streetStartPot,
      annotatedStreets: annotated,
      finalPot: 0,
    };
  }

  // Preflop: comenzar con ciegas estándar (0.5bb SB + 1.0bb BB = 1.5bb)
  let pot = 1.5;
  const pfCommit = {
    H: heroPos === "SB" ? 0.5 : heroPos === "BB" ? 1.0 : 0,
    V: villainPos === "SB" ? 0.5 : villainPos === "BB" ? 1.0 : 0,
  };
  let pfCurrentMax = 1.0;

  for (const step of streets.PF) {
    const actor = step.actor;
    const prevCommit = pfCommit[actor];
    if (step.action === "LIMP") {
      const add = Math.max(0, 1.0 - prevCommit);
      pfCommit[actor] = Math.max(prevCommit, 1.0);
      pot += add;
    } else if (
      (step.action === "OR" || step.action === "R" || step.action === "AI") &&
      typeof step.sizeBb === "number" &&
      step.sizeBb > 0
    ) {
      const target = step.sizeBb;
      const add = Math.max(0, target - prevCommit);
      pfCommit[actor] = Math.max(prevCommit, target);
      pfCurrentMax = Math.max(pfCurrentMax, target);
      pot += add;
    } else if (step.action === "C") {
      const add = Math.max(0, pfCurrentMax - prevCommit);
      pfCommit[actor] = Math.max(prevCommit, pfCurrentMax);
      pot += add;
    }
    annotated.PF.push({ step, potPct: null });
  }

  // Postflop: Flop, Turn, River
  for (const st of ["F", "T", "R"] as StreetName[]) {
    streetStartPot[st] = Number(pot.toFixed(1));
    const commit = { H: 0, V: 0 };
    let currentBet = 0;

    for (const step of streets[st]) {
      const actor = step.actor;
      let potPct: number | null = null;

      if (
        (step.action === "B" || step.action === "R" || step.action === "AI") &&
        typeof step.sizeBb === "number" &&
        step.sizeBb > 0
      ) {
        const potBefore = pot;
        const add = Math.max(0, step.sizeBb - commit[actor]);
        if (potBefore > 0 && step.action === "B") {
          potPct = Math.round((step.sizeBb / potBefore) * 100);
        }
        commit[actor] = Math.max(commit[actor], step.sizeBb);
        currentBet = Math.max(currentBet, step.sizeBb);
        pot += add;
      } else if (step.action === "C") {
        const add = Math.max(0, currentBet - commit[actor]);
        commit[actor] = Math.max(commit[actor], currentBet);
        pot += add;
      }

      annotated[st].push({ step, potPct });
    }
  }

  return {
    hasReliablePot: true,
    streetStartPot,
    annotatedStreets: annotated,
    finalPot: Number(pot.toFixed(1)),
  };
}

const STREET_LABELS: Record<StreetName, string> = {
  PF: "Preflop",
  F: "Flop",
  T: "Turn",
  R: "River",
};

export default function HandMiniDisplay({
  playerName,
  entry,
  studyTitle,
  studyNote,
}: HandMiniDisplayProps) {
  const boardCards = useMemo(() => parseExactCards(entry.board), [entry.board]);
  const heroCards = useMemo(() => parseExactCards(entry.heroHand), [entry.heroHand]);
  const villainCards = useMemo(() => parseExactCards(entry.hand), [entry.hand]);

  const streets: StreetSequences = useMemo(
    () =>
      entry.streets ?? {
        PF: [],
        F: [],
        T: [],
        R: [],
      },
    [entry.streets]
  );

  const sim = useMemo(
    () => simulateHandPot(streets, entry.heroPosition, entry.position),
    [streets, entry.heroPosition, entry.position]
  );

  const activeStreets = (["PF", "F", "T", "R"] as StreetName[]).filter(
    (st) => streets[st] && streets[st].length > 0
  );

  const otherName = entry.otherPlayerName || "Hero";
  const otherShortActor =
    entry.otherPlayerName && entry.heroPosition ? entry.heroPosition : "H";
  const heroStack = entry.heroStackBb ?? entry.stackBb;
  const villainStack = entry.villainStackBb ?? entry.stackBb;

  const postflopFirst =
    entry.heroPosition && entry.position
      ? getFirstActorForStreet("F", entry.heroPosition, entry.position)
      : null;

  const flopCards = boardCards.slice(0, 3);
  const turnCard = boardCards[3] ?? null;
  const riverCard = boardCards[4] ?? null;

  const spotMeta =
    entry.spot && HAND_SPOT_META[entry.spot]
      ? HAND_SPOT_META[entry.spot]
      : HAND_SPOT_META.NONE;

  return (
    <div
      className="px-3 pb-3 pt-2 bg-slate-900/65 border-t border-slate-800/70 space-y-3"
      onClick={(e) => e.stopPropagation()}
    >
      {/* Mini Tapete Visual: Asiento Izquierdo · Board & Pozo · Asiento Villano */}
      <div className="relative rounded-xl border border-emerald-500/20 bg-gradient-to-b from-[#0f1d1b] via-[#0c1619] to-[#0b1117] px-3 py-3">
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
          {/* Asiento Hero / Otro rival */}
          <div className="sm:col-span-4 flex items-center justify-between gap-2 bg-slate-950/75 border border-sky-500/25 rounded-lg px-2.5 py-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-sky-500/15 border border-sky-500/35 flex items-center justify-center font-mono text-[11px] font-black text-sky-300 shrink-0">
                {entry.heroPosition || "H"}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold text-sky-200 truncate">
                    {otherName}
                  </span>
                  {postflopFirst && (
                    <span className="text-[9px] font-mono px-1 py-0.2 rounded bg-slate-900 text-slate-400 border border-slate-800 shrink-0">
                      {postflopFirst === "H" ? "OOP" : "IP"}
                    </span>
                  )}
                </div>
                <span className="text-[11px] font-mono text-slate-400 block">
                  {heroStack ? `${heroStack}bb` : "100bb"}
                </span>
              </div>
            </div>

            {heroCards.length > 0 ? (
              <div className="flex items-center gap-1 shrink-0">
                {heroCards.map((c, i) => (
                  <MiniPlayingCard key={`h-${i}`} card={c} size="sm" />
                ))}
              </div>
            ) : entry.heroHand ? (
              <span className="px-1.5 py-1 rounded bg-sky-950/60 border border-sky-500/40 font-mono text-[11px] font-bold text-sky-100 shrink-0">
                {entry.heroHand}
              </span>
            ) : null}
          </div>

          {/* Centro: Board (Naipes 4 colores) + Spot & Pozo */}
          <div className="sm:col-span-4 flex flex-col items-center justify-center gap-1.5">
            <div className="flex items-center gap-1.5 text-[10px] font-mono">
              <span className={`px-1.5 py-0.5 rounded font-bold border ${spotMeta.badgeClass}`}>
                {spotMeta.label}
              </span>
              {sim.hasReliablePot && sim.finalPot > 0 && (
                <span className="px-2 py-0.5 rounded bg-slate-950/80 border border-[#d4943a]/35 text-[#ecc488] font-bold">
                  Pot {sim.finalPot}bb
                </span>
              )}
            </div>

            {boardCards.length > 0 ? (
              <div className="flex items-center gap-1">
                <div className="flex items-center gap-1">
                  {flopCards.map((c, i) => (
                    <MiniPlayingCard key={`f-${i}`} card={c} />
                  ))}
                </div>
                {turnCard && (
                  <>
                    <span className="w-px h-7 bg-slate-700/70 mx-0.5" />
                    <MiniPlayingCard card={turnCard} />
                  </>
                )}
                {riverCard && (
                  <>
                    <span className="w-px h-7 bg-slate-700/70 mx-0.5" />
                    <MiniPlayingCard card={riverCard} />
                  </>
                )}
              </div>
            ) : entry.board ? (
              <span className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 font-mono text-xs font-bold text-slate-200">
                {entry.board}
              </span>
            ) : (
              <span className="text-[10px] text-slate-500 font-mono">Sin board</span>
            )}
          </div>

          {/* Asiento Villano + Naipes showdown o dorso */}
          <div className="sm:col-span-4 flex items-center justify-between gap-2 bg-slate-950/75 border border-amber-500/30 rounded-lg px-2.5 py-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-amber-500/15 border border-amber-500/40 flex items-center justify-center font-mono text-[11px] font-black text-amber-300 shrink-0">
                {entry.position || "V"}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold text-amber-200 truncate">
                    {playerName}
                  </span>
                  {postflopFirst && (
                    <span className="text-[9px] font-mono px-1 py-0.2 rounded bg-slate-900 text-slate-400 border border-slate-800 shrink-0">
                      {postflopFirst === "V" ? "OOP" : "IP"}
                    </span>
                  )}
                </div>
                <span className="text-[11px] font-mono text-slate-400 block">
                  {villainStack ? `${villainStack}bb` : "100bb"}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {villainCards.length > 0 ? (
                villainCards.map((c, i) => (
                  <MiniPlayingCard key={`v-${i}`} card={c} size="sm" />
                ))
              ) : entry.hand ? (
                <span className="px-1.5 py-1 rounded bg-[#1a222d] border border-[#d4943a]/50 font-mono text-[11px] font-bold text-[#f5efe4]">
                  {entry.hand}
                </span>
              ) : (
                <>
                  <MiniCardBack />
                  <MiniCardBack />
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Línea de tiempo visual calle por calle */}
      {activeStreets.length > 0 && (
        <div
          className={`grid gap-2 ${
            activeStreets.length === 1
              ? "grid-cols-1"
              : activeStreets.length === 2
              ? "grid-cols-1 sm:grid-cols-2"
              : activeStreets.length === 3
              ? "grid-cols-1 sm:grid-cols-3"
              : "grid-cols-2 sm:grid-cols-4"
          }`}
        >
          {activeStreets.map((st) => {
            const steps = sim.annotatedStreets[st];
            const startPot = sim.streetStartPot[st];
            return (
              <div
                key={st}
                className="bg-slate-950/90 border border-slate-800 rounded-lg p-2 space-y-1.5"
              >
                <div className="flex items-center justify-between text-[10px] font-mono border-b border-slate-800/80 pb-1">
                  <span className="font-bold uppercase tracking-wider text-slate-300">
                    {STREET_LABELS[st]}
                  </span>
                  {sim.hasReliablePot && st !== "PF" && startPot > 0 && (
                    <span className="text-slate-500">Pot {startPot}bb</span>
                  )}
                </div>

                <div className="space-y-1">
                  {steps.map(({ step, potPct }, idx) => {
                    const isVillain = step.actor === "V";
                    const actionText = formatActionStep(step).slice(2);
                    return (
                      <div
                        key={idx}
                        className={`flex items-center justify-between gap-1.5 px-2 py-1 rounded-md border text-[11px] font-mono ${
                          isVillain
                            ? "bg-amber-500/10 border-amber-500/30 text-amber-100"
                            : "bg-sky-500/10 border-sky-500/25 text-sky-100"
                        }`}
                      >
                        <span className="flex items-center gap-1.5">
                          <span
                            className={`text-[10px] font-bold ${
                              isVillain ? "text-amber-300" : "text-sky-300"
                            }`}
                          >
                            {isVillain ? entry.position || "V" : otherShortActor}
                          </span>
                          <span className="font-semibold">{actionText}</span>
                        </span>
                        {potPct !== null && (
                          <span className="text-[10px] text-slate-400">
                            {potPct}%
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Nota / Concepto de estudio asociado a la mano (Sala de Estudio) */}
      {(studyTitle?.trim() || studyNote?.trim()) && (
        <div className="rounded-lg bg-slate-950/85 border border-emerald-500/25 px-3 py-2 space-y-1">
          {studyTitle?.trim() && (
            <div className="text-xs font-semibold text-emerald-300">
              {studyTitle.trim()}
            </div>
          )}
          {studyNote?.trim() && (
            <p className="text-[11px] text-slate-300 leading-relaxed whitespace-pre-line">
              {studyNote.trim()}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
