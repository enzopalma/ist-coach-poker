"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  ClipboardPaste,
  Cloud,
  Copy,
  Edit2,
  Eye,
  EyeOff,
  Layers,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import HandMiniDisplay from "@/components/HandMiniDisplay";
import {
  formatTickerEntryForCopy,
  renderCardsFourColor,
} from "@/components/HandTickerComposer";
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
import {
  STUDY_GENERAL_SPOT_ID,
  STUDY_SPOT_OPTIONS,
  StudyHandRecord,
  getStudySpotShortLabel,
  normalizeStudySpotId,
} from "@/lib/studyHands";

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
  return { status: "WAITING", actor: other(last.actor), mode: "FACING_BET" };
}

function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("es-ES", { day: "2-digit", month: "short" });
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

interface StudyHandsManagerProps {
  hands: StudyHandRecord[];
  /** Si está definido, filtra y preselecciona un Spot de Estudio puntual */
  fixedStudySpotId?: string;
  fixedStudySpotName?: string;
  syncState?: "CLOUD" | "LOCAL" | "SAVING";
  onSaveHand: (hand: StudyHandRecord) => void;
  onDeleteHand: (id: string) => void;
  onOpenPasteModal: () => void;
  /** Borrador precargado desde el modal de pegado PT4 ("Editar antes de guardar") */
  pendingDraft?: StudyHandRecord | null;
  onConsumePendingDraft?: () => void;
}

export default function StudyHandsManager({
  hands,
  fixedStudySpotId,
  fixedStudySpotName,
  syncState = "CLOUD",
  onSaveHand,
  onDeleteHand,
  onOpenPasteModal,
  pendingDraft,
  onConsumePendingDraft,
}: StudyHandsManagerProps) {
  const defaultSpotId = fixedStudySpotId
    ? normalizeStudySpotId(fixedStudySpotId)
    : STUDY_GENERAL_SPOT_ID;

  // Registrador manual plegable para que ver las manos sea limpio e inmediato
  const [isComposerOpen, setIsComposerOpen] = useState<boolean>(false);

  // Estado del registrador secuencial tipo GTO Wizard
  const [studySpotId, setStudySpotId] = useState<string>(defaultSpotId);
  const [spot, setSpot] = useState<HandSpotType>("SRP");
  const [heroStackBb, setHeroStackBb] = useState<string>("100");
  const [villainStackBb, setVillainStackBb] = useState<string>("100");
  const [heroPos, setHeroPos] = useState<VillainPosition>("BTN");
  const [villainPos, setVillainPos] = useState<VillainPosition>("BB");
  const [villainLabel, setVillainLabel] = useState<string>("Villano");
  const [heroHand, setHeroHand] = useState<string>("");
  const [villainHand, setVillainHand] = useState<string>("");
  const [board, setBoard] = useState<string>("");
  const [title, setTitle] = useState<string>("");
  const [studyNote, setStudyNote] = useState<string>("");
  const [streets, setStreets] = useState<StreetSequences>(() => createEmptyStreets());
  const [activeStreet, setActiveStreet] = useState<StreetName>("F");

  // Pending bet/raise sizing prompt
  const [pendingSizedAction, setPendingSizedAction] = useState<"OR" | "B" | "R" | null>(
    null
  );
  const [sizeInput, setSizeInput] = useState<string>("");
  const sizeInputRef = useRef<HTMLInputElement | null>(null);
  const boardInputRef = useRef<HTMLInputElement | null>(null);

  // Edit / Filter / Expand / Copy UI state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingCreatedAt, setEditingCreatedAt] = useState<string | null>(null);
  const [studySpotFilter, setStudySpotFilter] = useState<string>("ALL");
  const [handSpotFilter, setHandSpotFilter] = useState<HandSpotType | "ALL">("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Sincronizar spot por defecto si cambia el spot activo en SpotStudyCards
  useEffect(() => {
    if (!editingId) {
      setStudySpotId(defaultSpotId);
    }
  }, [defaultSpotId, editingId]);

  // Cargar borrador desde el modal de pegado PT4 si el usuario eligió "Editar antes de guardar"
  useEffect(() => {
    if (!pendingDraft) return;
    loadRecordIntoComposer(pendingDraft, false);
    setIsComposerOpen(true);
    onConsumePendingDraft?.();
  }, [pendingDraft, onConsumePendingDraft]);

  const scopedHands = useMemo(() => {
    if (!fixedStudySpotId) return hands;
    const normalized = normalizeStudySpotId(fixedStudySpotId);
    return hands.filter((h) => normalizeStudySpotId(h.studySpotId) === normalized);
  }, [hands, fixedStudySpotId]);

  const currentSteps = streets[activeStreet];
  const turnState = useMemo(
    () => computeStreetState(activeStreet, currentSteps, heroPos, villainPos),
    [activeStreet, currentSteps, heroPos, villainPos]
  );
  const postflopFirst = getFirstActorForStreet("F", heroPos, villainPos);

  function handleSelectHeroPos(next: VillainPosition) {
    setHeroPos(next);
    if (next === villainPos) {
      const fallback = VILLAIN_POSITIONS.find((p) => p !== next) || "BB";
      setVillainPos(fallback);
    }
  }

  function handleSelectVillainPos(next: VillainPosition) {
    setVillainPos(next);
    if (next === heroPos) {
      const fallback = VILLAIN_POSITIONS.find((p) => p !== next) || "BTN";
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

    const nextState = computeStreetState(
      activeStreet,
      nextStreetSteps,
      heroPos,
      villainPos
    );
    if (nextState.status === "CLOSED" && nextState.reason === "STREET_DONE") {
      const nextSt = NEXT_STREET[activeStreet];
      if (nextSt) setActiveStreet(nextSt);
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
    setStudySpotId(defaultSpotId);
    setBoard("");
    setHeroHand("");
    setVillainHand("");
    setVillainLabel("Villano");
    setTitle("");
    setStudyNote("");
    setStreets(createEmptyStreets());
    setActiveStreet("F");
    setPendingSizedAction(null);
    setSizeInput("");
    setEditingId(null);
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

  const canSave =
    hasAnyAction ||
    board.trim().length > 0 ||
    heroHand.trim().length > 0 ||
    villainHand.trim().length > 0;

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

    const nowIso = new Date().toISOString();
    const id =
      editingId ?? `studyhand-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const createdAt = editingCreatedAt ?? nowIso;

    const summaryText =
      formatStreetsSummary(streets) ||
      (board.trim() ? `Board ${board.trim()}` : "Mano de ejemplo");

    const entry: PlayerNoteEntry = {
      id,
      createdAt,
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
      ...(heroHand.trim() ? { heroHand: heroHand.trim() } : {}),
      ...(villainHand.trim() ? { hand: villainHand.trim() } : {}),
      ...(hasAnyAction ? { streets } : {}),
    };

    const record: StudyHandRecord = {
      id,
      studySpotId: normalizeStudySpotId(studySpotId),
      title: title.trim(),
      studyNote: studyNote.trim(),
      villainLabel: villainLabel.trim() || "Villano",
      entry,
      createdAt,
      updatedAt: nowIso,
    };

    onSaveHand(record);
    // Desplegar automáticamente la mano recién guardada para verla fácil al instante
    setExpandedIds((prev) => {
      const next = new Set(prev);
      next.add(record.id);
      return next;
    });
    handleResetComposer();
  }

  function loadRecordIntoComposer(record: StudyHandRecord, isEdit: boolean) {
    const e = record.entry;
    setEditingId(isEdit ? record.id : null);
    setEditingCreatedAt(isEdit ? record.createdAt : null);
    setStudySpotId(normalizeStudySpotId(record.studySpotId));
    setSpot(e.spot && e.spot !== "NONE" ? e.spot : "SRP");
    setHeroStackBb(
      e.heroStackBb ? String(e.heroStackBb) : e.stackBb ? String(e.stackBb) : "100"
    );
    setVillainStackBb(
      e.villainStackBb ? String(e.villainStackBb) : e.stackBb ? String(e.stackBb) : "100"
    );
    const nextHero = e.heroPosition ?? (e.position === "BB" ? "BTN" : "BB");
    const nextVillain = e.position ?? (nextHero === "BTN" ? "BB" : "BTN");
    setHeroPos(nextHero);
    setVillainPos(nextVillain === nextHero ? "BB" : nextVillain);
    setVillainLabel(record.villainLabel || "Villano");
    setBoard(e.board ?? "");
    setHeroHand(e.heroHand ?? "");
    setVillainHand(e.hand ?? "");
    setTitle(record.title || "");
    setStudyNote(record.studyNote || "");
    setStreets(
      e.streets
        ? {
            PF: [...(e.streets.PF || [])],
            F: [...(e.streets.F || [])],
            T: [...(e.streets.T || [])],
            R: [...(e.streets.R || [])],
          }
        : createEmptyStreets()
    );
    setActiveStreet("F");
    setPendingSizedAction(null);
    setSizeInput("");
    setIsComposerOpen(true);
  }

  function handleCopyRecord(record: StudyHandRecord) {
    const parts: string[] = [];
    if (record.title) parts.push(`${record.title} —`);
    parts.push(formatTickerEntryForCopy(record.entry));
    if (record.studyNote) parts.push(`\nNota: ${record.studyNote}`);
    void navigator.clipboard?.writeText(parts.join(" "));
    setCopiedId(record.id);
    setTimeout(() => setCopiedId(null), 1500);
  }

  function toggleExpand(id: string) {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const quickSizes = useMemo(() => {
    if (activeStreet === "PF") {
      if (pendingSizedAction === "OR") return [2, 2.5, 3, 4];
      return [8, 9, 10, 12, 22];
    }
    return [2, 3, 5, 8, 12, 20];
  }, [activeStreet, pendingSizedAction]);

  const countsByStudySpot = useMemo(() => {
    const map: Record<string, number> = {};
    for (const h of scopedHands) {
      const k = normalizeStudySpotId(h.studySpotId);
      map[k] = (map[k] || 0) + 1;
    }
    return map;
  }, [scopedHands]);

  const visibleHands = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedHands.filter((h) => {
      if (
        !fixedStudySpotId &&
        studySpotFilter !== "ALL" &&
        normalizeStudySpotId(h.studySpotId) !== studySpotFilter
      ) {
        return false;
      }
      if (handSpotFilter !== "ALL" && (h.entry.spot ?? "NONE") !== handSpotFilter) {
        return false;
      }
      if (!q) return true;
      return (
        h.title.toLowerCase().includes(q) ||
        h.studyNote.toLowerCase().includes(q) ||
        h.villainLabel.toLowerCase().includes(q) ||
        (h.entry.board || "").toLowerCase().includes(q) ||
        (h.entry.heroHand || "").toLowerCase().includes(q) ||
        (h.entry.hand || "").toLowerCase().includes(q) ||
        h.entry.text.toLowerCase().includes(q) ||
        getStudySpotShortLabel(h.studySpotId).toLowerCase().includes(q)
      );
    });
  }, [scopedHands, fixedStudySpotId, studySpotFilter, handSpotFilter, searchQuery]);

  const allVisibleExpanded =
    visibleHands.length > 0 && visibleHands.every((h) => expandedIds.has(h.id));

  function handleToggleExpandAll() {
    if (allVisibleExpanded) {
      setExpandedIds(new Set());
    } else {
      setExpandedIds(new Set(visibleHands.map((h) => h.id)));
    }
  }

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
      {/* Encabezado */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <Sparkles className="w-4 h-4 text-[#d4943a]" />
          <h3 className="text-sm font-bold text-white">
            {fixedStudySpotName
              ? `Manos de ejemplo · ${fixedStudySpotName} (${scopedHands.length})`
              : `Manos de Ejemplo (${scopedHands.length})`}
          </h3>
          {editingId && (
            <span className="px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[10px] font-semibold">
              Editando mano
            </span>
          )}
          <span
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-950 border border-slate-800 text-[10px] text-slate-400"
            title="Estado de sincronización de tus manos de ejemplo"
          >
            <Cloud
              className={`w-3 h-3 ${
                syncState === "CLOUD"
                  ? "text-emerald-400"
                  : syncState === "SAVING"
                  ? "text-amber-400 animate-pulse"
                  : "text-slate-500"
              }`}
            />
            <span>
              {syncState === "CLOUD"
                ? "Nube OK"
                : syncState === "SAVING"
                ? "Guardando…"
                : "Local"}
            </span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenPasteModal}
            className="px-3 py-1.5 rounded-xl bg-[#d4943a] hover:bg-[#e0a24a] text-slate-950 font-bold text-xs inline-flex items-center gap-1.5 transition-colors shadow-sm"
            title="Pegar texto de mano desde PokerTracker 4"
          >
            <ClipboardPaste className="w-3.5 h-3.5" />
            <span>Pegar mano PT4</span>
          </button>

          <button
            type="button"
            onClick={() => setIsComposerOpen((v) => !v)}
            className={`px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
              isComposerOpen
                ? "bg-slate-800 text-white border-slate-700"
                : "bg-slate-950 text-slate-300 border-slate-800 hover:text-white hover:border-slate-700"
            }`}
          >
            <Plus className="w-3.5 h-3.5 text-emerald-400" />
            <span>{isComposerOpen ? "Ocultar registrador" : "Cargar manual"}</span>
          </button>
        </div>
      </div>

      {/* ================= REGISTRADOR SECUENCIAL TIPO GTO WIZARD ================= */}
      {isComposerOpen && (
        <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-3.5">
          {/* Fila 1: Spot · Spot de Estudio · Hero (Pos+Stack) · Villano (Pos+Stack) */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-start">
            {/* Spot */}
            <div className="sm:col-span-2">
              <label className="text-[10px] text-slate-400 font-medium block mb-1">
                Tipo de pozo
              </label>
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

            {/* Spot de Estudio */}
            <div className="sm:col-span-4">
              <label className="text-[10px] text-emerald-400 font-medium flex items-center gap-1 mb-1">
                <Layers className="w-3 h-3" />
                <span>Spot de estudio</span>
              </label>
              <select
                value={studySpotId}
                onChange={(e) => setStudySpotId(e.target.value)}
                className="w-full bg-slate-900 border border-slate-800 focus:border-emerald-500/60 rounded-lg px-2 py-1.5 text-xs text-white focus:outline-none"
              >
                {STUDY_SPOT_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.name}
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
                  className="w-[66px] shrink-0 bg-slate-900 border border-sky-500/35 focus:border-sky-400 rounded-lg px-1.5 py-1.5 text-xs font-mono font-bold text-sky-200 focus:outline-none"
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
                  onChange={(e) =>
                    handleSelectVillainPos(e.target.value as VillainPosition)
                  }
                  className="w-[66px] shrink-0 bg-slate-900 border border-amber-500/35 focus:border-amber-400 rounded-lg px-1.5 py-1.5 text-xs font-mono font-bold text-amber-200 focus:outline-none"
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
          </div>

          {/* Fila 2: Mano Hero · Mano Villano · Board con referencia de palos */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-start">
            {/* Mano Hero */}
            <div className="sm:col-span-3">
              <label className="text-[10px] text-sky-400 font-medium block mb-1">
                Mano Hero (ej: Ah5h)
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={heroHand}
                  onChange={(e) => setHeroHand(e.target.value)}
                  placeholder="Ah5h"
                  className="flex-1 min-w-0 bg-slate-900 border border-sky-500/30 focus:border-sky-400 rounded-lg px-2.5 py-1.5 text-xs font-mono font-bold text-white placeholder:text-slate-600 focus:outline-none"
                />
                {heroHand.trim() && (
                  <div className="px-2 py-1.5 rounded-lg bg-slate-900 border border-sky-500/35 text-xs shrink-0">
                    {renderCardsFourColor(heroHand)}
                  </div>
                )}
              </div>
            </div>

            {/* Mano Villano */}
            <div className="sm:col-span-3">
              <label className="text-[10px] text-amber-400 font-medium block mb-1">
                Mano Villano (opcional)
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={villainHand}
                  onChange={(e) => setVillainHand(e.target.value)}
                  placeholder="KsQd"
                  className="flex-1 min-w-0 bg-slate-900 border border-amber-500/30 focus:border-amber-400 rounded-lg px-2.5 py-1.5 text-xs font-mono font-bold text-white placeholder:text-slate-600 focus:outline-none"
                />
                {villainHand.trim() && (
                  <div className="px-2 py-1.5 rounded-lg bg-slate-900 border border-amber-500/35 text-xs shrink-0">
                    {renderCardsFourColor(villainHand)}
                  </div>
                )}
              </div>
            </div>

            {/* Board */}
            <div className="sm:col-span-6 space-y-1">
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

            {/* Panel de acción secuencial */}
            <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-3 space-y-2.5">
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
                    <span
                      className={`px-2 py-1 rounded-lg text-[11px] font-bold border shrink-0 ${
                        turnState.actor === "V"
                          ? "bg-amber-500/20 text-amber-300 border-amber-500/45"
                          : "bg-sky-500/20 text-sky-300 border-sky-500/45"
                      }`}
                    >
                      Turno:{" "}
                      {turnState.actor === "V"
                        ? `Villano (${villainPos})`
                        : `Hero (${heroPos})`}
                    </span>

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

          {/* Título / Nota de estudio (opcional) */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 pt-1">
            <div className="sm:col-span-5">
              <label className="text-[10px] text-slate-400 font-medium block mb-1">
                Título / Concepto del ejemplo (opcional)
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ej: C-Bet 33% en board seco + Overbet turn"
                className="w-full bg-slate-900 border border-slate-800 focus:border-emerald-500/60 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder:text-slate-600 focus:outline-none"
              />
            </div>
            <div className="sm:col-span-7">
              <label className="text-[10px] text-slate-400 font-medium block mb-1">
                Nota / Conclusión de estudio (opcional)
              </label>
              <input
                type="text"
                value={studyNote}
                onChange={(e) => setStudyNote(e.target.value)}
                placeholder="Ej: BB capado tras call flop; polarizamos 125% turn con AQ+ y proyectos"
                className="w-full bg-slate-900 border border-slate-800 focus:border-emerald-500/60 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder:text-slate-600 focus:outline-none"
              />
            </div>
          </div>

          {/* Barra inferior: Vista previa en vivo + Guardar */}
          <div className="pt-2 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-1.5 text-[11px] min-w-0 overflow-x-auto flex-1">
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
              {heroHand.trim() && (
                <span className="px-1.5 py-0.5 rounded bg-sky-950/60 border border-sky-500/40 text-[11px] shrink-0">
                  {renderCardsFourColor(heroHand)}
                </span>
              )}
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

            <div className="flex items-center gap-1.5 shrink-0">
              {(hasAnyAction ||
                board.trim() ||
                heroHand.trim() ||
                villainHand.trim() ||
                title.trim() ||
                studyNote.trim() ||
                editingId) && (
                <button
                  type="button"
                  onClick={handleResetComposer}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs text-slate-400 hover:text-white transition-colors"
                >
                  {editingId ? "Cancelar" : "Limpiar"}
                </button>
              )}
              <button
                type="button"
                onClick={handleSaveHand}
                disabled={!canSave}
                className="px-3.5 py-1.5 rounded-lg bg-[#d4943a] hover:bg-[#e0a24a] disabled:opacity-35 text-slate-950 font-bold text-xs inline-flex items-center gap-1.5 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{editingId ? "Guardar cambios" : "Guardar mano"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= BARRA DE FILTROS Y BÚSQUEDA ================= */}
      {scopedHands.length > 0 && (
        <div className="space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar por concepto, board, mano (ej: Ah5h, Ks7d2c) o nota..."
                className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-slate-600"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              {scopedHands.length >= 2 && (
                <div className="flex flex-wrap items-center gap-1 text-[10px]">
                  <button
                    type="button"
                    onClick={() => setHandSpotFilter("ALL")}
                    className={`px-2 py-1 rounded-md border font-semibold transition-colors ${
                      handSpotFilter === "ALL"
                        ? "bg-slate-800 text-white border-slate-700"
                        : "bg-slate-950 text-slate-400 border-slate-800 hover:text-white"
                    }`}
                  >
                    Todos
                  </button>
                  {HAND_SPOT_ORDER.filter((sp) =>
                    scopedHands.some((h) => h.entry.spot === sp)
                  ).map((sp) => (
                    <button
                      key={sp}
                      type="button"
                      onClick={() => setHandSpotFilter(sp)}
                      className={`px-2 py-1 rounded-md border font-semibold transition-colors ${
                        handSpotFilter === sp
                          ? HAND_SPOT_META[sp].badgeClass
                          : "bg-slate-950 text-slate-400 border-slate-800 hover:text-white"
                      }`}
                    >
                      {HAND_SPOT_META[sp].label}
                    </button>
                  ))}
                </div>
              )}

              {visibleHands.length > 0 && (
                <button
                  type="button"
                  onClick={handleToggleExpandAll}
                  className="px-2.5 py-1 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-800 text-[11px] text-slate-300 hover:text-white inline-flex items-center gap-1 transition-colors"
                  title={
                    allVisibleExpanded
                      ? "Contraer displays gráficos"
                      : "Desplegar todas las manos para verlas fácil"
                  }
                >
                  {allVisibleExpanded ? (
                    <>
                      <EyeOff className="w-3 h-3 text-slate-400" />
                      <span>Contraer</span>
                    </>
                  ) : (
                    <>
                      <Eye className="w-3 h-3 text-emerald-400" />
                      <span>Ver todas</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>

          {/* Pills de filtro por Spot de Estudio (solo en vista global) */}
          {!fixedStudySpotId && Object.keys(countsByStudySpot).length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <button
                type="button"
                onClick={() => setStudySpotFilter("ALL")}
                className={`px-2.5 py-1 rounded-lg border font-semibold transition-colors ${
                  studySpotFilter === "ALL"
                    ? "bg-emerald-600/20 text-emerald-300 border-emerald-500/40"
                    : "bg-slate-950 text-slate-400 border-slate-800 hover:text-white"
                }`}
              >
                Todos los spots ({scopedHands.length})
              </button>
              {STUDY_SPOT_OPTIONS.filter((opt) => (countsByStudySpot[opt.id] || 0) > 0).map(
                (opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setStudySpotFilter(opt.id)}
                    className={`px-2.5 py-1 rounded-lg border font-semibold transition-colors ${
                      studySpotFilter === opt.id
                        ? "bg-emerald-600/20 text-emerald-300 border-emerald-500/40"
                        : "bg-slate-950 text-slate-400 border-slate-800 hover:text-white"
                    }`}
                  >
                    {opt.shortName} ({countsByStudySpot[opt.id]})
                  </button>
                )
              )}
            </div>
          )}
        </div>
      )}

      {/* ================= TICKER DE MANOS DE UN RENGLÓN ================= */}
      {visibleHands.length === 0 ? (
        <div className="py-8 px-4 text-center space-y-2.5 border border-dashed border-slate-800 rounded-xl">
          <p className="text-xs text-slate-400">
            {scopedHands.length === 0 ? (
              fixedStudySpotName ? (
                <>
                  Todavía no cargaste manos de ejemplo en{" "}
                  <strong className="text-slate-200">{fixedStudySpotName}</strong>.
                </>
              ) : (
                <>
                  Aún no cargaste manos de ejemplo en la Sala de Estudio. Pegá una mano
                  desde PT4 o cargala manualmente arriba.
                </>
              )
            ) : (
              <>Ninguna mano coincide con los filtros actuales.</>
            )}
          </p>
          {scopedHands.length === 0 && (
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={onOpenPasteModal}
                className="px-3.5 py-2 rounded-xl bg-[#d4943a]/15 hover:bg-[#d4943a]/25 border border-[#d4943a]/45 text-[#ecc488] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
                <span>Pegar mano desde PT4</span>
              </button>
              <button
                type="button"
                onClick={() => setIsComposerOpen(true)}
                className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                <Plus className="w-3.5 h-3.5 text-emerald-400" />
                <span>Cargar mano manualmente</span>
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="bg-slate-950 border border-slate-800 rounded-xl divide-y divide-slate-800/80">
          {visibleHands.map((record) => {
            const entry = record.entry;
            const spotKey: HandSpotType = entry.spot ?? "NONE";
            const spotMeta = HAND_SPOT_META[spotKey] ?? HAND_SPOT_META.NONE;
            const isExpanded = expandedIds.has(record.id);
            const hasStructuredStreets =
              entry.streets &&
              Object.values(entry.streets).some((arr) => arr.length > 0);
            const fallbackText =
              entry.preflop || entry.flop || entry.turn || entry.river
                ? buildStructuredLineText(entry)
                : entry.text;

            return (
              <div key={record.id} className="transition-colors">
                <div
                  onClick={() => toggleExpand(record.id)}
                  className={`group px-3 py-2.5 hover:bg-slate-900/75 transition-colors cursor-pointer flex items-center gap-2 text-xs ${
                    isExpanded ? "bg-slate-900/80" : ""
                  }`}
                  title={
                    isExpanded
                      ? "Ocultar display gráfico"
                      : "Clic para ver display gráfico de la mano"
                  }
                >
                  {/* Chevron */}
                  <span className="text-slate-500 group-hover:text-[#ecc488] transition-colors shrink-0">
                    {isExpanded ? (
                      <ChevronDown className="w-3.5 h-3.5 text-[#d4943a]" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5" />
                    )}
                  </span>

                  {/* Spot tipo pozo */}
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold border shrink-0 w-11 text-center ${spotMeta.badgeClass}`}
                  >
                    {spotMeta.label}
                  </span>

                  {/* Spot de estudio (en vista global) */}
                  {!fixedStudySpotId && (
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/10 text-emerald-300 border border-emerald-500/25 shrink-0 max-w-[130px] truncate hidden md:inline-block">
                      {getStudySpotShortLabel(record.studySpotId)}
                    </span>
                  )}

                  {/* Posiciones + Stacks */}
                  {entry.heroPosition && entry.position ? (
                    <span className="text-[10px] font-mono shrink-0">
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
                  ) : null}

                  {/* Mano Hero */}
                  {entry.heroHand && (
                    <span
                      className="px-1.5 py-0.5 rounded bg-sky-950/60 border border-sky-500/40 text-[11px] shrink-0"
                      title="Mano de Hero"
                    >
                      {renderCardsFourColor(entry.heroHand)}
                    </span>
                  )}

                  {/* Board */}
                  {entry.board && (
                    <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-[11px] shrink-0">
                      {renderCardsFourColor(entry.board)}
                    </span>
                  )}

                  {/* Mano Villano */}
                  {entry.hand && (
                    <span
                      className="px-1.5 py-0.5 rounded bg-[#1a222d] border border-[#d4943a]/45 text-[11px] shrink-0"
                      title="Mano de Villano"
                    >
                      {renderCardsFourColor(entry.hand)}
                    </span>
                  )}

                  {/* Título o Secuencia de calles */}
                  <div className="flex-1 min-w-0 flex items-center gap-2 overflow-hidden">
                    {record.title && (
                      <span className="text-xs font-semibold text-emerald-200 truncate max-w-[220px] shrink-0">
                        {record.title}
                      </span>
                    )}
                    <div className="min-w-0 truncate">
                      {hasStructuredStreets && entry.streets ? (
                        renderColoredStreetSequence(
                          entry.streets,
                          entry.otherPlayerName && entry.heroPosition
                            ? entry.heroPosition
                            : "H"
                        )
                      ) : (
                        <span className="font-mono text-[11px] text-slate-300">
                          {fallbackText}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Fecha */}
                  <span className="text-[10px] text-slate-500 font-mono shrink-0 hidden sm:inline">
                    {formatShortDate(record.updatedAt)}
                  </span>

                  {/* Acciones */}
                  <div
                    className="flex items-center gap-0.5 shrink-0 opacity-65 group-hover:opacity-100 transition-opacity"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => handleCopyRecord(record)}
                      className="p-1 text-slate-500 hover:text-slate-200 transition-colors"
                      title="Copiar mano"
                    >
                      {copiedId === record.id ? (
                        <Check className="w-3 h-3 text-emerald-400" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => loadRecordIntoComposer(record, true)}
                      className="p-1 text-slate-500 hover:text-indigo-400 transition-colors"
                      title="Editar mano"
                    >
                      <Edit2 className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteHand(record.id)}
                      className="p-1 text-slate-500 hover:text-rose-400 transition-colors"
                      title="Eliminar mano"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                {/* Display gráfico desplegable al hacer clic */}
                {isExpanded && (
                  <HandMiniDisplay
                    playerName={record.villainLabel || "Villano"}
                    entry={entry}
                    studyTitle={record.title}
                    studyNote={record.studyNote}
                  />
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
