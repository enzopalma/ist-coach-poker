"use client";

import React, { useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  ClipboardPaste,
  Copy,
  Edit2,
  Plus,
  RotateCcw,
  StickyNote,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import HandMiniDisplay from "@/components/HandMiniDisplay";
import {
  HAND_SPOT_META,
  HandActor,
  HandSpotType,
  PlayerNoteEntry,
  StreetActionKind,
  StreetActionStep,
  StreetName,
  StreetSequences,
  VILLAIN_POSITIONS,
  VillainPosition,
  buildStructuredLineText,
  createEmptyStreets,
  formatActionStep,
  formatStreetsSummary,
  getFirstActorForStreet,
} from "@/lib/poolAnalytics";

const HAND_SPOT_ORDER: HandSpotType[] = ["SRP", "3BP", "ROLL", "4BP", "BWB", "LIMP"];

const STREET_META: Record<StreetName, { label: string; short: string }> = {
  PF: { label: "Preflop", short: "PF" },
  F: { label: "Flop", short: "F" },
  T: { label: "Turn", short: "T" },
  R: { label: "River", short: "R" },
};

const SUIT_META: Record<string, { symbol: string; name: string; className: string }> = {
  s: { symbol: "♠", name: "Picas", className: "text-slate-100" },
  h: { symbol: "♥", name: "Corazones", className: "text-rose-400" },
  d: { symbol: "♦", name: "Diamantes", className: "text-sky-400" },
  c: { symbol: "♣", name: "Tréboles", className: "text-emerald-400" },
};

const NEXT_STREET: Record<StreetName, StreetName | null> = {
  PF: "F",
  F: "T",
  T: "R",
  R: null,
};

/**
 * Renderiza tokens de cartas (ej. "Ks7d2c 9h", "As4s", "Ks 7d 2c") con palos en 4 colores.
 */
export function renderCardsFourColor(raw: string): React.ReactNode {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const compact = trimmed.replace(/\s+/g, "");
  // Detectar secuencia de cartas rank+suit (1 a 5 cartas)
  if (/^([AKQJT2-9][shdc]){1,5}$/i.test(compact)) {
    const cards: Array<{ rank: string; suit: string }> = [];
    for (let i = 0; i < compact.length; i += 2) {
      cards.push({
        rank: compact[i].toUpperCase(),
        suit: compact[i + 1].toLowerCase(),
      });
    }
    return (
      <span className="inline-flex items-center gap-1 font-mono font-bold tracking-tight">
        {cards.map((c, idx) => {
          const suit = SUIT_META[c.suit];
          return (
            <span key={idx} className={suit.className}>
              {c.rank}
              {suit.symbol}
            </span>
          );
        })}
      </span>
    );
  }

  return <span className="font-mono font-bold tracking-tight">{trimmed}</span>;
}

type StreetTurnState =
  | { status: "CLOSED"; reason: "STREET_DONE" | "FOLD" | "ALLIN_CALL" }
  | {
      status: "WAITING";
      actor: HandActor;
      mode: "PF_OPEN" | "PF_FACING_LIMP" | "OPEN" | "FACING_BET" | "FACING_ALLIN";
    };

function computeStreetState(
  street: StreetName,
  steps: StreetActionStep[],
  heroPos: VillainPosition,
  villainPos: VillainPosition
): StreetTurnState {
  const firstActor = getFirstActorForStreet(street, heroPos, villainPos);
  const other = (a: HandActor): HandActor => (a === "H" ? "V" : "H");

  if (steps.length === 0) {
    return {
      status: "WAITING",
      actor: firstActor,
      mode: street === "PF" ? "PF_OPEN" : "OPEN",
    };
  }

  const last = steps[steps.length - 1];
  const prev = steps.length >= 2 ? steps[steps.length - 2] : null;

  if (last.action === "F") {
    return { status: "CLOSED", reason: "FOLD" };
  }
  if (last.action === "C") {
    if (prev?.action === "AI") {
      return { status: "CLOSED", reason: "ALLIN_CALL" };
    }
    return { status: "CLOSED", reason: "STREET_DONE" };
  }
  if (last.action === "X") {
    if (street === "PF") {
      return { status: "CLOSED", reason: "STREET_DONE" };
    }
    if (prev?.action === "X") {
      return { status: "CLOSED", reason: "STREET_DONE" };
    }
    return { status: "WAITING", actor: other(last.actor), mode: "OPEN" };
  }
  if (last.action === "LIMP") {
    return { status: "WAITING", actor: other(last.actor), mode: "PF_FACING_LIMP" };
  }
  if (last.action === "AI") {
    return { status: "WAITING", actor: other(last.actor), mode: "FACING_ALLIN" };
  }
  // OR, B, R
  return { status: "WAITING", actor: other(last.actor), mode: "FACING_BET" };
}

function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("es-ES", { day: "2-digit", month: "short" });
}

export function formatTickerEntryForCopy(entry: PlayerNoteEntry): string {
  const parts: string[] = [];
  if (entry.spot && entry.spot !== "NONE") {
    parts.push(`[${HAND_SPOT_META[entry.spot]?.label ?? entry.spot}]`);
  }
  if (entry.heroPosition && entry.position) {
    const hStack = entry.heroStackBb ?? entry.stackBb;
    const vStack = entry.villainStackBb ?? entry.stackBb;
    const hPart = hStack ? `${entry.heroPosition}(${hStack}bb)` : `${entry.heroPosition}(H)`;
    const vPart = vStack ? `${entry.position}(${vStack}bb)` : `${entry.position}(V)`;
    parts.push(`${hPart} vs ${vPart}`);
  } else {
    if (entry.stackBb) parts.push(`${entry.stackBb}bb`);
    if (entry.position) {
      parts.push(`${entry.position}${entry.ipOop ? ` ${entry.ipOop}` : ""}`);
    }
  }
  if (entry.heroHand) parts.push(`Hero: ${entry.heroHand}`);
  if (entry.board) parts.push(`Board: ${entry.board}`);
  if (entry.hand) parts.push(`Mano: ${entry.hand}`);

  const seq =
    entry.streets && Object.values(entry.streets).some((arr) => arr.length > 0)
      ? formatStreetsSummary(entry.streets)
      : entry.preflop || entry.flop || entry.turn || entry.river
      ? buildStructuredLineText(entry)
      : entry.text;

  if (seq) parts.push(`| ${seq}`);
  return parts.join(" ");
}

function renderColoredStreetSequence(
  streets: StreetSequences,
  otherActorLabel = "H"
): React.ReactNode {
  const activeStreets = (["PF", "F", "T", "R"] as StreetName[]).filter(
    (st) => streets[st] && streets[st].length > 0
  );
  if (activeStreets.length === 0) return null;

  return (
    <span className="inline-flex items-center gap-2 font-mono text-[11px]">
      {activeStreets.map((st, sIdx) => (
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
                {step.actor === "V" ? "V" : otherActorLabel}
              </span>
              <span className="text-slate-200">
                {formatActionStep(step).slice(2)}
              </span>
            </span>
          ))}
        </span>
      ))}
    </span>
  );
}

interface HandTickerComposerProps {
  playerName: string;
  entries: PlayerNoteEntry[];
  onSaveEntry: (entry: PlayerNoteEntry, isEdit: boolean) => void;
  onDeleteEntry: (entryId: string) => void;
  onOpenPastePt4?: () => void;
}

export default function HandTickerComposer({
  playerName,
  entries,
  onSaveEntry,
  onDeleteEntry,
  onOpenPastePt4,
}: HandTickerComposerProps) {
  const [spot, setSpot] = useState<HandSpotType>("SRP");
  const [heroStackBb, setHeroStackBb] = useState<string>("100");
  const [villainStackBb, setVillainStackBb] = useState<string>("100");
  const [heroPos, setHeroPos] = useState<VillainPosition>("BB");
  const [villainPos, setVillainPos] = useState<VillainPosition>("BTN");
  const [board, setBoard] = useState<string>("");
  const [villainHand, setVillainHand] = useState<string>("");
  const [streets, setStreets] = useState<StreetSequences>(() => createEmptyStreets());
  const [activeStreet, setActiveStreet] = useState<StreetName>("F");

  // Pending bet/raise sizing prompt (GTO Wizard style)
  const [pendingSizedAction, setPendingSizedAction] = useState<
    "OR" | "B" | "R" | null
  >(null);
  const [sizeInput, setSizeInput] = useState<string>("");
  const sizeInputRef = useRef<HTMLInputElement | null>(null);
  const boardInputRef = useRef<HTMLInputElement | null>(null);

  // Edit / Filter / Copy UI state
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [editingCreatedAt, setEditingCreatedAt] = useState<string | null>(null);
  const [spotFilter, setSpotFilter] = useState<HandSpotType | "ALL">("ALL");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const currentSteps = streets[activeStreet];
  const turnState = useMemo(
    () => computeStreetState(activeStreet, currentSteps, heroPos, villainPos),
    [activeStreet, currentSteps, heroPos, villainPos]
  );

  const postflopFirst = getFirstActorForStreet("F", heroPos, villainPos);

  function handleSelectHeroPos(next: VillainPosition) {
    setHeroPos(next);
    if (next === villainPos) {
      const fallback = VILLAIN_POSITIONS.find((p) => p !== next) || "BTN";
      setVillainPos(fallback);
    }
  }

  function handleSelectVillainPos(next: VillainPosition) {
    setVillainPos(next);
    if (next === heroPos) {
      const fallback = VILLAIN_POSITIONS.find((p) => p !== next) || "BB";
      setHeroPos(fallback);
    }
  }

  function commitStep(action: StreetActionKind, sizeBbVal?: number) {
    if (turnState.status !== "WAITING") return;

    const newStep: StreetActionStep = {
      actor: turnState.actor,
      action,
      ...(typeof sizeBbVal === "number" && !Number.isNaN(sizeBbVal) && sizeBbVal > 0
        ? { sizeBb: Number(sizeBbVal.toFixed(1)) }
        : {}),
    };

    const nextStreetSteps = [...currentSteps, newStep];
    setStreets((prev) => ({
      ...prev,
      [activeStreet]: nextStreetSteps,
    }));
    setPendingSizedAction(null);
    setSizeInput("");

    // Evaluar si esta acción cerró la calle y avanzar automáticamente a la siguiente
    const nextState = computeStreetState(
      activeStreet,
      nextStreetSteps,
      heroPos,
      villainPos
    );
    if (nextState.status === "CLOSED" && nextState.reason === "STREET_DONE") {
      const nextSt = NEXT_STREET[activeStreet];
      if (nextSt) {
        setActiveStreet(nextSt);
      }
    }
  }

  function openSizePrompt(kind: "OR" | "B" | "R") {
    setPendingSizedAction(kind);
    setSizeInput("");
    setTimeout(() => sizeInputRef.current?.focus(), 0);
  }

  function handleConfirmSize(e?: React.FormEvent) {
    if (e) e.preventDefault();
    if (!pendingSizedAction) return;
    const parsed = Number(sizeInput.replace(",", "."));
    if (Number.isNaN(parsed) || parsed <= 0) return;
    commitStep(pendingSizedAction, parsed);
  }

  function handleUndoStep() {
    setPendingSizedAction(null);
    setSizeInput("");
    if (currentSteps.length === 0) return;
    setStreets((prev) => ({
      ...prev,
      [activeStreet]: prev[activeStreet].slice(0, -1),
    }));
  }

  function handleClearStreet() {
    setPendingSizedAction(null);
    setSizeInput("");
    setStreets((prev) => ({
      ...prev,
      [activeStreet]: [],
    }));
  }

  function handleResetComposer() {
    setBoard("");
    setVillainHand("");
    setStreets(createEmptyStreets());
    setActiveStreet("F");
    setPendingSizedAction(null);
    setSizeInput("");
    setEditingEntryId(null);
    setEditingCreatedAt(null);
  }

  function handleAppendSuitToBoard(suitLetter: string) {
    setBoard((prev) => `${prev}${suitLetter}`);
    boardInputRef.current?.focus();
  }

  const hasAnyAction =
    streets.PF.length > 0 ||
    streets.F.length > 0 ||
    streets.T.length > 0 ||
    streets.R.length > 0;

  const canSave = hasAnyAction || board.trim().length > 0 || villainHand.trim().length > 0;

  function handleSaveHand() {
    if (!canSave) return;
    const parsedHeroStack = Number(heroStackBb.replace(",", "."));
    const resolvedHeroStack =
      !Number.isNaN(parsedHeroStack) && parsedHeroStack > 0
        ? Number(parsedHeroStack.toFixed(1))
        : 100;
    const parsedVillainStack = Number(villainStackBb.replace(",", "."));
    const resolvedVillainStack =
      !Number.isNaN(parsedVillainStack) && parsedVillainStack > 0
        ? Number(parsedVillainStack.toFixed(1))
        : 100;
    const effectiveStack = Math.min(resolvedHeroStack, resolvedVillainStack);

    const summaryText =
      formatStreetsSummary(streets) ||
      (board.trim() ? `Board ${board.trim()}` : "Mano registrada");

    const entry: PlayerNoteEntry = {
      id: editingEntryId ?? `hand-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: editingCreatedAt ?? new Date().toISOString(),
      category: villainHand.trim() ? "SHOWDOWN" : "GENERAL",
      text: summaryText,
      spot,
      stackBb: effectiveStack,
      heroStackBb: resolvedHeroStack,
      villainStackBb: resolvedVillainStack,
      heroPosition: heroPos,
      position: villainPos,
      ipOop: postflopFirst === "V" ? "OOP" : "IP",
      ...(board.trim() ? { board: board.trim() } : {}),
      ...(villainHand.trim() ? { hand: villainHand.trim() } : {}),
      ...(hasAnyAction ? { streets } : {}),
    };

    onSaveEntry(entry, editingEntryId !== null);
    handleResetComposer();
  }

  function handleLoadEntryForEdit(entry: PlayerNoteEntry) {
    setEditingEntryId(entry.id);
    setEditingCreatedAt(entry.createdAt);
    setSpot(entry.spot && entry.spot !== "NONE" ? entry.spot : "SRP");
    setHeroStackBb(
      entry.heroStackBb ? String(entry.heroStackBb) : entry.stackBb ? String(entry.stackBb) : "100"
    );
    setVillainStackBb(
      entry.villainStackBb
        ? String(entry.villainStackBb)
        : entry.stackBb
        ? String(entry.stackBb)
        : "100"
    );
    const nextHero = entry.heroPosition ?? (entry.position === "BB" ? "BTN" : "BB");
    const nextVillain = entry.position ?? (nextHero === "BTN" ? "BB" : "BTN");
    setHeroPos(nextHero);
    setVillainPos(nextVillain === nextHero ? "BTN" : nextVillain);
    setBoard(entry.board ?? "");
    setVillainHand(entry.hand ?? "");
    setStreets(
      entry.streets
        ? {
            PF: [...(entry.streets.PF || [])],
            F: [...(entry.streets.F || [])],
            T: [...(entry.streets.T || [])],
            R: [...(entry.streets.R || [])],
          }
        : createEmptyStreets()
    );
    setActiveStreet("F");
    setPendingSizedAction(null);
    setSizeInput("");
  }

  function handleCopyEntry(entry: PlayerNoteEntry) {
    void navigator.clipboard?.writeText(formatTickerEntryForCopy(entry));
    setCopiedId(entry.id);
    setTimeout(() => setCopiedId(null), 1500);
  }

  const quickSizes = useMemo(() => {
    if (activeStreet === "PF") {
      if (pendingSizedAction === "OR") return [2, 2.5, 3, 4];
      return [8, 9, 10, 12, 22];
    }
    return [2, 3, 5, 8, 12, 20];
  }, [activeStreet, pendingSizedAction]);

  const visibleEntries = useMemo(() => {
    if (spotFilter === "ALL") return entries;
    return entries.filter((e) => (e.spot ?? "NONE") === spotFilter);
  }, [entries, spotFilter]);

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
      {/* Encabezado */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <StickyNote className="w-4 h-4 text-[#d4943a]" />
          <h3 className="text-sm font-bold text-white">
            Manos contra {playerName} ({entries.length})
          </h3>
          {editingEntryId && (
            <span className="px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[10px] font-semibold">
              Editando mano
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenPastePt4 && (
            <button
              type="button"
              onClick={onOpenPastePt4}
              className="px-2.5 py-1 rounded-lg bg-[#d4943a]/15 hover:bg-[#d4943a]/25 border border-[#d4943a]/45 text-[#ecc488] text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors"
              title="Pegar texto de una mano desde PokerTracker 4"
            >
              <ClipboardPaste className="w-3.5 h-3.5" />
              <span>Pegar mano PT4</span>
            </button>
          )}

          {entries.length >= 2 && (
            <div className="flex flex-wrap items-center gap-1 text-[10px]">
              <button
                type="button"
                onClick={() => setSpotFilter("ALL")}
                className={`px-2 py-0.5 rounded-md border font-semibold transition-colors ${
                  spotFilter === "ALL"
                    ? "bg-slate-800 text-white border-slate-700"
                    : "bg-slate-950 text-slate-400 border-slate-800 hover:text-white"
                }`}
              >
                Todas
              </button>
              {HAND_SPOT_ORDER.filter((sp) => entries.some((e) => e.spot === sp)).map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => setSpotFilter(sp)}
                  className={`px-2 py-0.5 rounded-md border font-semibold transition-colors ${
                    spotFilter === sp
                      ? HAND_SPOT_META[sp].badgeClass
                      : "bg-slate-950 text-slate-400 border-slate-800 hover:text-white"
                  }`}
                >
                  {HAND_SPOT_META[sp].label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ================= REGISTRADOR SECUENCIAL TIPO GTO WIZARD ================= */}
      <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-3.5">
        {/* Fila 1: Spot · Hero (Pos + Stack) · Villano (Pos + Stack) · Board (con referencia de palos) */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-start">
          {/* Spot */}
          <div className="sm:col-span-2">
            <label className="text-[10px] text-slate-400 font-medium block mb-1">Spot</label>
            <select
              value={spot}
              onChange={(e) => setSpot(e.target.value as HandSpotType)}
              className="w-full bg-slate-900 border border-slate-800 focus:border-[#d4943a]/70 rounded-lg px-2 py-1.5 text-xs font-mono font-bold text-white focus:outline-none"
            >
              {HAND_SPOT_ORDER.map((sp) => (
                <option key={sp} value={sp}>
                  {HAND_SPOT_META[sp].label}
                </option>
              ))}
            </select>
          </div>

          {/* Hero: Posición + Stack */}
          <div className="sm:col-span-3">
            <label className="text-[10px] text-sky-400 font-medium block mb-1">
              Hero {postflopFirst === "H" ? "(OOP)" : "(IP)"} · Stack
            </label>
            <div className="flex items-center gap-1.5">
              <select
                value={heroPos}
                onChange={(e) => handleSelectHeroPos(e.target.value as VillainPosition)}
                className="w-[68px] shrink-0 bg-slate-900 border border-sky-500/35 focus:border-sky-400 rounded-lg px-1.5 py-1.5 text-xs font-mono font-bold text-sky-200 focus:outline-none"
              >
                {VILLAIN_POSITIONS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
              <div className="relative flex-1 min-w-0">
                <input
                  type="number"
                  min={5}
                  max={1000}
                  step="1"
                  value={heroStackBb}
                  onChange={(e) => setHeroStackBb(e.target.value)}
                  className="w-full bg-slate-900 border border-sky-500/35 focus:border-sky-400 rounded-lg pl-2 pr-6 py-1.5 text-xs font-mono font-bold text-sky-100 focus:outline-none"
                />
                <span className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[10px] font-mono text-sky-400/70">
                  bb
                </span>
              </div>
            </div>
          </div>

          {/* Villano: Posición + Stack */}
          <div className="sm:col-span-3">
            <label className="text-[10px] text-amber-400 font-medium block mb-1">
              Villano {postflopFirst === "V" ? "(OOP)" : "(IP)"} · Stack
            </label>
            <div className="flex items-center gap-1.5">
              <select
                value={villainPos}
                onChange={(e) => handleSelectVillainPos(e.target.value as VillainPosition)}
                className="w-[68px] shrink-0 bg-slate-900 border border-amber-500/35 focus:border-amber-400 rounded-lg px-1.5 py-1.5 text-xs font-mono font-bold text-amber-200 focus:outline-none"
              >
                {VILLAIN_POSITIONS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
              <div className="relative flex-1 min-w-0">
                <input
                  type="number"
                  min={5}
                  max={1000}
                  step="1"
                  value={villainStackBb}
                  onChange={(e) => setVillainStackBb(e.target.value)}
                  className="w-full bg-slate-900 border border-amber-500/35 focus:border-amber-400 rounded-lg pl-2 pr-6 py-1.5 text-xs font-mono font-bold text-amber-100 focus:outline-none"
                />
                <span className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[10px] font-mono text-amber-400/70">
                  bb
                </span>
              </div>
            </div>
          </div>

          {/* Board con referencia de palos s/h/d/c */}
          <div className="sm:col-span-4 space-y-1">
            <div className="flex items-center justify-between gap-1">
              <label className="text-[10px] text-slate-400 font-medium">Board</label>
              <div className="flex items-center gap-1.5 text-[10px] font-mono">
                {(["s", "h", "d", "c"] as const).map((letter) => {
                  const m = SUIT_META[letter];
                  return (
                    <button
                      key={letter}
                      type="button"
                      onClick={() => handleAppendSuitToBoard(letter)}
                      title={`${letter} = ${m.name} (clic para insertar)`}
                      className="hover:bg-slate-800 px-1 rounded transition-colors inline-flex items-center gap-0.5"
                    >
                      <span className="text-slate-500">{letter}=</span>
                      <span className={m.className}>{m.symbol}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <input
                ref={boardInputRef}
                type="text"
                value={board}
                onChange={(e) => setBoard(e.target.value)}
                placeholder="Ej: Ks7d2c 9h 3s"
                className="flex-1 min-w-0 bg-slate-900 border border-slate-800 focus:border-[#d4943a]/70 rounded-lg px-2.5 py-1.5 text-xs font-mono text-white placeholder:text-slate-600 focus:outline-none"
              />
              {board.trim() && (
                <div className="px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs shrink-0">
                  {renderCardsFourColor(board)}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Secuencia de Calles tipo GTO Wizard (PF · Flop · Turn · River) */}
        <div className="space-y-2.5 pt-2 border-t border-slate-800/80">
          {/* Tabs de calles con progreso en vivo */}
          <div className="grid grid-cols-4 gap-1.5">
            {(["PF", "F", "T", "R"] as StreetName[]).map((st) => {
              const isActive = activeStreet === st;
              const stSteps = streets[st];
              const stState = computeStreetState(st, stSteps, heroPos, villainPos);
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => {
                    setActiveStreet(st);
                    setPendingSizedAction(null);
                    setSizeInput("");
                  }}
                  className={`px-2.5 py-2 rounded-xl border text-left transition-all ${
                    isActive
                      ? "bg-slate-900 border-[#d4943a]/70 shadow-sm"
                      : stSteps.length > 0
                      ? "bg-slate-900/50 border-slate-800 hover:border-slate-700"
                      : "bg-slate-950 border-slate-800/70 hover:border-slate-700"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={`text-[11px] font-bold ${
                        isActive ? "text-[#ecc488]" : "text-slate-300"
                      }`}
                    >
                      {STREET_META[st].label}
                    </span>
                    {stSteps.length > 0 && stState.status === "CLOSED" && (
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                    )}
                  </div>
                  <div className="text-[10px] font-mono text-slate-400 truncate mt-0.5">
                    {stSteps.length > 0
                      ? stSteps.map(formatActionStep).join(" → ")
                      : "—"}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Panel de acción secuencial para la calle activa */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-3 space-y-2.5">
            {/* Breadcrumb de pasos en la calle + Undo */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="text-[10px] uppercase tracking-wider font-bold text-[#d4943a]">
                  {STREET_META[activeStreet].label}
                </span>
                {currentSteps.length > 0 && <span className="text-slate-600">·</span>}
                {currentSteps.map((step, idx) => (
                  <React.Fragment key={idx}>
                    {idx > 0 && <span className="text-slate-600 text-[10px]">→</span>}
                    <span
                      className={`px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold border ${
                        step.actor === "V"
                          ? "bg-amber-500/15 text-amber-200 border-amber-500/35"
                          : "bg-sky-500/15 text-sky-200 border-sky-500/35"
                      }`}
                    >
                      {formatActionStep(step)}
                    </span>
                  </React.Fragment>
                ))}
              </div>

              {currentSteps.length > 0 && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleUndoStep}
                    className="px-2 py-1 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-800 text-[10px] text-slate-300 hover:text-white inline-flex items-center gap-1 transition-colors"
                    title="Deshacer último paso"
                  >
                    <Undo2 className="w-3 h-3" />
                    <span>Atrás</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleClearStreet}
                    className="p-1 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-rose-400 transition-colors"
                    title="Limpiar esta calle"
                  >
                    <RotateCcw className="w-3 h-3" />
                  </button>
                </div>
              )}
            </div>

            {/* Botones de acción según el turno actual */}
            {turnState.status === "CLOSED" ? (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-0.5">
                <span className="text-emerald-300 font-medium">
                  {turnState.reason === "FOLD"
                    ? "✓ Mano cerrada por Fold."
                    : turnState.reason === "ALLIN_CALL"
                    ? "✓ All-in pagado (Showdown)."
                    : `✓ ${STREET_META[activeStreet].label} cerrado.`}
                </span>
                {turnState.reason === "STREET_DONE" && NEXT_STREET[activeStreet] && (
                  <button
                    type="button"
                    onClick={() => setActiveStreet(NEXT_STREET[activeStreet]!)}
                    className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-semibold"
                  >
                    Ir a {STREET_META[NEXT_STREET[activeStreet]!].label} →
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  {/* Turno actual */}
                  <span
                    className={`px-2 py-1 rounded-lg text-[11px] font-bold border shrink-0 ${
                      turnState.actor === "V"
                        ? "bg-amber-500/20 text-amber-300 border-amber-500/45"
                        : "bg-sky-500/20 text-sky-300 border-sky-500/45"
                    }`}
                  >
                    Turno: {turnState.actor === "V" ? `Villano (${villainPos})` : `Hero (${heroPos})`}
                  </span>

                  {/* Acciones disponibles */}
                  {turnState.mode === "PF_OPEN" && (
                    <>
                      <button
                        type="button"
                        onClick={() => commitStep("LIMP")}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-100 transition-colors"
                      >
                        Limp
                      </button>
                      <button
                        type="button"
                        onClick={() => openSizePrompt("OR")}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors ${
                          pendingSizedAction === "OR"
                            ? "bg-emerald-500 text-slate-950 border-emerald-400"
                            : "bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border-emerald-500/40"
                        }`}
                      >
                        Open (bb)
                      </button>
                      <button
                        type="button"
                        onClick={() => commitStep("AI")}
                        className="px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-xs font-semibold text-rose-300 transition-colors"
                      >
                        All-in
                      </button>
                    </>
                  )}

                  {turnState.mode === "PF_FACING_LIMP" && (
                    <>
                      <button
                        type="button"
                        onClick={() => commitStep("X")}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-100 transition-colors"
                      >
                        Check
                      </button>
                      <button
                        type="button"
                        onClick={() => openSizePrompt("R")}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors ${
                          pendingSizedAction === "R"
                            ? "bg-amber-400 text-slate-950 border-amber-300"
                            : "bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border-amber-500/40"
                        }`}
                      >
                        Raise / Iso (bb)
                      </button>
                      <button
                        type="button"
                        onClick={() => commitStep("AI")}
                        className="px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-xs font-semibold text-rose-300 transition-colors"
                      >
                        All-in
                      </button>
                    </>
                  )}

                  {turnState.mode === "OPEN" && (
                    <>
                      <button
                        type="button"
                        onClick={() => commitStep("X")}
                        className="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-100 transition-colors"
                      >
                        Check
                      </button>
                      <button
                        type="button"
                        onClick={() => openSizePrompt("B")}
                        className={`px-3.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors ${
                          pendingSizedAction === "B"
                            ? "bg-emerald-500 text-slate-950 border-emerald-400"
                            : "bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border-emerald-500/40"
                        }`}
                      >
                        Bet (bb)
                      </button>
                      <button
                        type="button"
                        onClick={() => commitStep("AI")}
                        className="px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-xs font-semibold text-rose-300 transition-colors"
                      >
                        All-in
                      </button>
                    </>
                  )}

                  {turnState.mode === "FACING_BET" && (
                    <>
                      <button
                        type="button"
                        onClick={() => commitStep("C")}
                        className="px-3.5 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-xs font-semibold text-emerald-300 transition-colors"
                      >
                        Call
                      </button>
                      <button
                        type="button"
                        onClick={() => openSizePrompt("R")}
                        className={`px-3.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors ${
                          pendingSizedAction === "R"
                            ? "bg-amber-400 text-slate-950 border-amber-300"
                            : "bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border-amber-500/40"
                        }`}
                      >
                        Raise (bb)
                      </button>
                      <button
                        type="button"
                        onClick={() => commitStep("AI")}
                        className="px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-xs font-semibold text-rose-300 transition-colors"
                      >
                        All-in
                      </button>
                      <button
                        type="button"
                        onClick={() => commitStep("F")}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-300 transition-colors"
                      >
                        Fold
                      </button>
                    </>
                  )}

                  {turnState.mode === "FACING_ALLIN" && (
                    <>
                      <button
                        type="button"
                        onClick={() => commitStep("C")}
                        className="px-3.5 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-xs font-semibold text-emerald-300 transition-colors"
                      >
                        Call All-in
                      </button>
                      <button
                        type="button"
                        onClick={() => commitStep("F")}
                        className="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-300 transition-colors"
                      >
                        Fold
                      </button>
                    </>
                  )}
                </div>

                {/* Input inline de tamaño en BB cuando se elige Bet / Raise / Open */}
                {pendingSizedAction && (
                  <form
                    onSubmit={handleConfirmSize}
                    className="flex flex-wrap items-center gap-1.5 bg-slate-950 border border-emerald-500/40 rounded-lg p-2"
                  >
                    <span className="text-[11px] font-semibold text-emerald-300">
                      {pendingSizedAction === "OR"
                        ? "Open:"
                        : pendingSizedAction === "B"
                        ? "Bet:"
                        : "Raise a:"}
                    </span>
                    <div className="relative w-24">
                      <input
                        ref={sizeInputRef}
                        type="number"
                        step="0.5"
                        min={0.5}
                        max={1000}
                        value={sizeInput}
                        onChange={(e) => setSizeInput(e.target.value)}
                        placeholder="ej: 3.5"
                        className="w-full bg-slate-900 border border-slate-700 focus:border-emerald-400 rounded-md pl-2 pr-6 py-1 text-xs font-mono font-bold text-white focus:outline-none"
                      />
                      <span className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[10px] font-mono text-slate-500">
                        bb
                      </span>
                    </div>
                    <button
                      type="submit"
                      disabled={!sizeInput || Number(sizeInput) <= 0}
                      className="px-2.5 py-1 rounded-md bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 font-bold text-xs"
                    >
                      OK
                    </button>
                    <span className="text-slate-700">|</span>
                    <div className="flex flex-wrap items-center gap-1">
                      {quickSizes.map((sz) => (
                        <button
                          key={sz}
                          type="button"
                          onClick={() => commitStep(pendingSizedAction, sz)}
                          className="px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-800 text-[10px] font-mono text-slate-300 hover:text-white transition-colors"
                        >
                          {sz}bb
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setPendingSizedAction(null);
                        setSizeInput("");
                      }}
                      className="ml-auto p-1 text-slate-500 hover:text-white"
                      title="Cancelar"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Barra inferior: Mano Villano (SD opcional) + Vista previa Ticker + Guardar */}
        <div className="pt-2 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
            <div className="flex items-center gap-1.5 shrink-0">
              <label className="text-[10px] text-slate-500 font-medium">
                Mano V (opcional):
              </label>
              <input
                type="text"
                value={villainHand}
                onChange={(e) => setVillainHand(e.target.value)}
                placeholder="As4s"
                className="w-20 bg-slate-900 border border-slate-800 focus:border-[#d4943a]/70 rounded-lg px-2 py-1 text-xs font-mono font-bold text-white placeholder:text-slate-600 focus:outline-none"
              />
            </div>

            {/* Vista previa en vivo del ticker */}
            <div className="flex items-center gap-1.5 text-[11px] min-w-0 overflow-x-auto">
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold border shrink-0 ${HAND_SPOT_META[spot].badgeClass}`}
              >
                {HAND_SPOT_META[spot].label}
              </span>
              <span className="text-[10px] font-mono shrink-0">
                <span className="text-sky-300">
                  {heroPos}({heroStackBb || "100"}bb)
                </span>
                <span className="text-slate-600 mx-1">v</span>
                <span className="text-amber-300">
                  {villainPos}({villainStackBb || "100"}bb)
                </span>
              </span>
              {board.trim() && (
                <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-[11px] shrink-0">
                  {renderCardsFourColor(board)}
                </span>
              )}
              {villainHand.trim() && (
                <span className="px-1.5 py-0.5 rounded bg-[#1a222d] border border-[#d4943a]/45 text-[11px] shrink-0">
                  {renderCardsFourColor(villainHand)}
                </span>
              )}
              {hasAnyAction && renderColoredStreetSequence(streets)}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {(hasAnyAction || board.trim() || villainHand.trim() || editingEntryId) && (
              <button
                type="button"
                onClick={handleResetComposer}
                className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs text-slate-400 hover:text-white transition-colors"
              >
                {editingEntryId ? "Cancelar" : "Limpiar"}
              </button>
            )}
            <button
              type="button"
              onClick={handleSaveHand}
              disabled={!canSave}
              className="px-3.5 py-1.5 rounded-lg bg-[#d4943a] hover:bg-[#e0a24a] disabled:opacity-35 text-slate-950 font-bold text-xs inline-flex items-center gap-1.5 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{editingEntryId ? "Guardar cambios" : "Guardar mano"}</span>
            </button>
          </div>
        </div>
      </div>

      {/* ================= TICKER DE MANOS DE UN RENGLÓN ================= */}
      {visibleEntries.length === 0 ? (
        <div className="py-7 text-center text-xs text-slate-500 border border-dashed border-slate-800 rounded-xl">
          {entries.length === 0 ? (
            <>
              Aún no registraste manos contra{" "}
              <strong className="text-slate-300">{playerName}</strong>.
            </>
          ) : (
            <>No hay manos registradas en este spot.</>
          )}
        </div>
      ) : (
        <div className="bg-slate-950 border border-slate-800 rounded-xl divide-y divide-slate-800/80 max-h-[380px] overflow-y-auto">
          {visibleEntries.map((entry) => {
            const spotKey: HandSpotType = entry.spot ?? "NONE";
            const spotMeta = HAND_SPOT_META[spotKey] ?? HAND_SPOT_META.NONE;
            const isExpanded = expandedId === entry.id;
            const hasStructuredStreets =
              entry.streets &&
              Object.values(entry.streets).some((arr) => arr.length > 0);
            const fallbackText =
              entry.preflop || entry.flop || entry.turn || entry.river
                ? buildStructuredLineText(entry)
                : entry.text;

            return (
              <div key={entry.id} className="transition-colors">
                <div
                  onClick={() => setExpandedId(isExpanded ? null : entry.id)}
                  className={`group px-3 py-2 hover:bg-slate-900/75 transition-colors cursor-pointer flex items-center gap-2 text-xs ${
                    isExpanded ? "bg-slate-900/80" : ""
                  }`}
                  title={isExpanded ? "Ocultar display gráfico" : "Ver display gráfico de la mano"}
                >
                  {/* Indicador de despliegue gráfico */}
                  <span className="text-slate-500 group-hover:text-[#ecc488] transition-colors shrink-0">
                    {isExpanded ? (
                      <ChevronDown className="w-3.5 h-3.5 text-[#d4943a]" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5" />
                    )}
                  </span>

                  {/* Spot */}
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold border shrink-0 w-11 text-center ${spotMeta.badgeClass}`}
                  >
                    {spotMeta.label}
                  </span>

                  {/* Posiciones + Stacks de Hero/Rival y Villano */}
                  {entry.heroPosition && entry.position ? (
                    <span
                      className="text-[10px] font-mono shrink-0"
                      title={
                        entry.otherPlayerName
                          ? `Mano observada: ${entry.otherPlayerName} (${entry.heroPosition}) vs ${playerName} (${entry.position})`
                          : undefined
                      }
                    >
                      <span className="text-sky-300 font-semibold">
                        {entry.heroPosition}
                        {(entry.heroStackBb ?? entry.stackBb)
                          ? `(${entry.heroStackBb ?? entry.stackBb}bb)`
                          : ""}
                      </span>
                      <span className="text-slate-600 mx-1">v</span>
                      <span className="text-amber-300 font-semibold">
                        {entry.position}
                        {(entry.villainStackBb ?? entry.stackBb)
                          ? `(${entry.villainStackBb ?? entry.stackBb}bb)`
                          : ""}
                      </span>
                    </span>
                  ) : (
                    <>
                      {entry.stackBb && (
                        <span className="text-[10px] font-mono text-slate-400 shrink-0">
                          {entry.stackBb}bb
                        </span>
                      )}
                      {entry.position && (
                        <span className="text-[10px] font-mono text-amber-300 shrink-0">
                          {entry.position}
                        </span>
                      )}
                    </>
                  )}

                  {/* Board */}
                  {entry.board && (
                    <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-[11px] shrink-0">
                      {renderCardsFourColor(entry.board)}
                    </span>
                  )}

                  {/* Mano Villano */}
                  {entry.hand && (
                    <span className="px-1.5 py-0.5 rounded bg-[#1a222d] border border-[#d4943a]/45 text-[11px] shrink-0">
                      {renderCardsFourColor(entry.hand)}
                    </span>
                  )}

                  {/* Secuencia de calles en 1 renglón */}
                  <div className="flex-1 min-w-0 truncate">
                    {hasStructuredStreets && entry.streets ? (
                      renderColoredStreetSequence(
                        entry.streets,
                        entry.otherPlayerName && entry.heroPosition ? entry.heroPosition : "H"
                      )
                    ) : (
                      <span className="font-mono text-[11px] text-slate-200">
                        {fallbackText}
                      </span>
                    )}
                  </div>

                  {/* Fecha */}
                  <span className="text-[10px] text-slate-500 font-mono shrink-0 hidden sm:inline">
                    {formatShortDate(entry.createdAt)}
                  </span>

                  {/* Acciones */}
                  <div
                    className="flex items-center gap-0.5 shrink-0 opacity-60 group-hover:opacity-100 transition-opacity"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => handleCopyEntry(entry)}
                      className="p-1 text-slate-500 hover:text-slate-200 transition-colors"
                      title="Copiar mano"
                    >
                      {copiedId === entry.id ? (
                        <Check className="w-3 h-3 text-emerald-400" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleLoadEntryForEdit(entry)}
                      className="p-1 text-slate-500 hover:text-indigo-400 transition-colors"
                      title="Editar mano"
                    >
                      <Edit2 className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteEntry(entry.id)}
                      className="p-1 text-slate-500 hover:text-rose-400 transition-colors"
                      title="Eliminar mano"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                {/* Display gráfico desplegable al hacer clic */}
                {isExpanded && (
                  <HandMiniDisplay playerName={playerName} entry={entry} />
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
