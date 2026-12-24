"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Pt4DatabaseSummary,
  STUDY_SPOTS_CATALOG,
  StudySpotMeta,
  mapPt4SpotToStudySpotId,
} from "@/data/pt4Analytics";
import { StudyHandRecord, normalizeStudySpotId } from "@/lib/studyHands";
import StudyHandsManager from "@/components/StudyHandsManager";
import {
  BookOpen,
  ClipboardPaste,
  Plus,
  Pin,
  Edit3,
  Trash2,
  Search,
  CheckCircle2,
  Clock,
  Sparkles,
  Download,
  Upload,
  X,
  Save,
  Layers,
  Tag,
} from "lucide-react";

export type ConceptTopic =
  | "PREFLOP"
  | "FLOP"
  | "TURN"
  | "RIVER"
  | "SIZING"
  | "EXPLOIT"
  | "MENTAL";

export type ConceptStatus = "POR_APLICAR" | "EN_PRACTICA" | "DOMINADO";

export interface StudyConceptCard {
  id: string;
  spotId: string;
  title: string;
  topic: ConceptTopic;
  status: ConceptStatus;
  summary: string;
  example?: string;
  pinned?: boolean;
  createdAt: string;
  updatedAt: string;
}

export const SPOT_CONCEPTS_STORAGE_KEY = "ist-coach-spot-concepts-v1";

const TOPIC_META: Record<
  ConceptTopic,
  { label: string; pillClass: string }
> = {
  PREFLOP: {
    label: "Preflop",
    pillClass: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30",
  },
  FLOP: {
    label: "Flop",
    pillClass: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30",
  },
  TURN: {
    label: "Turn",
    pillClass: "bg-sky-500/15 text-sky-300 border-sky-500/30",
  },
  RIVER: {
    label: "River",
    pillClass: "bg-violet-500/15 text-violet-300 border-violet-500/30",
  },
  SIZING: {
    label: "Sizing",
    pillClass: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  },
  EXPLOIT: {
    label: "Exploit",
    pillClass: "bg-rose-500/15 text-rose-300 border-rose-500/30",
  },
  MENTAL: {
    label: "Mental / Disciplina",
    pillClass: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  },
};

const STATUS_META: Record<
  ConceptStatus,
  { label: string; pillClass: string; next: ConceptStatus }
> = {
  POR_APLICAR: {
    label: "Por Aplicar",
    pillClass: "bg-amber-500/15 text-amber-300 border-amber-500/30",
    next: "EN_PRACTICA",
  },
  EN_PRACTICA: {
    label: "En Práctica",
    pillClass: "bg-sky-500/15 text-sky-300 border-sky-500/30",
    next: "DOMINADO",
  },
  DOMINADO: {
    label: "Dominado",
    pillClass: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
    next: "POR_APLICAR",
  },
};

const CATEGORY_BADGE: Record<string, string> = {
  "Pozos Rolleados": "bg-cyan-500/15 text-cyan-300 border-cyan-500/30",
  "Defensa & SRP": "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  "3-Bet Pots": "bg-indigo-500/15 text-indigo-300 border-indigo-500/30",
  "Tamaño de Pozo": "bg-amber-500/15 text-amber-300 border-amber-500/30",
};

interface SpotStudyCardsProps {
  initialSpotId?: string | null;
  dbSummary?: Pt4DatabaseSummary;
  studyHands?: StudyHandRecord[];
  handsSyncState?: "CLOUD" | "LOCAL" | "SAVING";
  onSaveStudyHand?: (hand: StudyHandRecord) => void;
  onDeleteStudyHand?: (id: string) => void;
  onOpenPasteHandForSpot?: (spotId: string) => void;
  pendingHandDraft?: StudyHandRecord | null;
  onConsumePendingHandDraft?: () => void;
  spotSubTabSignal?: { spotId: string; tab: "CONCEPTS" | "HANDS"; seq: number } | null;
}

export default function SpotStudyCards({
  initialSpotId,
  dbSummary,
  studyHands = [],
  handsSyncState = "CLOUD",
  onSaveStudyHand,
  onDeleteStudyHand,
  onOpenPasteHandForSpot,
  pendingHandDraft,
  onConsumePendingHandDraft,
  spotSubTabSignal,
}: SpotStudyCardsProps) {
  const [cards, setCards] = useState<StudyConceptCard[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [spotSubTab, setSpotSubTab] = useState<"CONCEPTS" | "HANDS">("CONCEPTS");

  const normalizedInitialSpotId = initialSpotId
    ? mapPt4SpotToStudySpotId(initialSpotId)
    : null;

  const [selectedSpotId, setSelectedSpotId] = useState<string>(
    normalizedInitialSpotId &&
      STUDY_SPOTS_CATALOG.some((s) => s.id === normalizedInitialSpotId)
      ? normalizedInitialSpotId
      : "ROLL_TOTAL"
  );

  // Filtros de tarjetas dentro del spot
  const [searchQuery, setSearchQuery] = useState("");
  const [topicFilter, setTopicFilter] = useState<ConceptTopic | "ALL">("ALL");
  const [statusFilter, setStatusFilter] = useState<ConceptStatus | "ALL">("ALL");

  // Formulario de creación / edición de tarjeta
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [formTitle, setFormTitle] = useState("");
  const [formTopic, setFormTopic] = useState<ConceptTopic>("FLOP");
  const [formStatus, setFormStatus] = useState<ConceptStatus>("POR_APLICAR");
  const [formSummary, setFormSummary] = useState("");
  const [formExample, setFormExample] = useState("");
  const [formPinned, setFormPinned] = useState(false);
  const [importFeedback, setImportFeedback] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Sincronizar cuando el usuario salta desde la tabla de PT4 a un spot concreto
  useEffect(() => {
    if (!initialSpotId) return;
    const mapped = mapPt4SpotToStudySpotId(initialSpotId);
    if (STUDY_SPOTS_CATALOG.some((s) => s.id === mapped)) {
      setSelectedSpotId(mapped);
    }
  }, [initialSpotId]);

  // Sincronizar sub-pestaña cuando se guarda o edita una mano para un spot concreto
  useEffect(() => {
    if (!spotSubTabSignal) return;
    const mapped = mapPt4SpotToStudySpotId(spotSubTabSignal.spotId);
    if (STUDY_SPOTS_CATALOG.some((s) => s.id === mapped)) {
      setSelectedSpotId(mapped);
    }
    setSpotSubTab(spotSubTabSignal.tab);
  }, [spotSubTabSignal]);

  // Cargar tarjetas desde localStorage (migrando sub-spots de Roll al general)
  useEffect(() => {
    try {
      const raw = localStorage.getItem(SPOT_CONCEPTS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setCards(
            parsed.map((c: StudyConceptCard) => ({
              ...c,
              spotId: mapPt4SpotToStudySpotId(c.spotId),
            }))
          );
        }
      }
    } catch {
      // ignore storage error
    }
    setHydrated(true);
  }, []);

  // Guardar tarjetas automáticamente
  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(SPOT_CONCEPTS_STORAGE_KEY, JSON.stringify(cards));
    } catch {
      // ignore quota error
    }
  }, [cards, hydrated]);

  // Mapa de stats reales PT4 por spot (si hay base cargada)
  const liveSpotMap = useMemo(() => {
    const map = new Map<
      string,
      { hands: number; evBb100: number; bb100: number; freqPct: number }
    >();
    const totalHands = dbSummary?.totalHands || 0;
    for (const s of dbSummary?.spots || []) {
      map.set(s.id, {
        hands: s.hands,
        evBb100: s.evBb100,
        bb100: s.bb100,
        freqPct: totalHands > 0 ? (s.hands / totalHands) * 100 : 0,
      });
    }
    return map;
  }, [dbSummary]);

  const categories = useMemo(() => {
    const groups: { category: string; spots: StudySpotMeta[] }[] = [];
    for (const spot of STUDY_SPOTS_CATALOG) {
      let group = groups.find((g) => g.category === spot.category);
      if (!group) {
        group = { category: spot.category, spots: [] };
        groups.push(group);
      }
      group.spots.push(spot);
    }
    return groups;
  }, []);

  const countsBySpot = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const c of cards) {
      counts[c.spotId] = (counts[c.spotId] || 0) + 1;
    }
    return counts;
  }, [cards]);

  const handCountsBySpot = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const h of studyHands) {
      const k = normalizeStudySpotId(h.studySpotId);
      counts[k] = (counts[k] || 0) + 1;
    }
    return counts;
  }, [studyHands]);

  const activeSpot =
    STUDY_SPOTS_CATALOG.find((s) => s.id === selectedSpotId) ||
    STUDY_SPOTS_CATALOG[0];
  const activeLive = liveSpotMap.get(activeSpot.id);
  const rollIpLive = activeSpot.id === "ROLL_TOTAL" ? liveSpotMap.get("ROLL_IP") : undefined;
  const rollOopLive = activeSpot.id === "ROLL_TOTAL" ? liveSpotMap.get("ROLL_OOP") : undefined;

  const visibleCards = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return cards
      .filter((c) => c.spotId === activeSpot.id)
      .filter((c) => (topicFilter === "ALL" ? true : c.topic === topicFilter))
      .filter((c) => (statusFilter === "ALL" ? true : c.status === statusFilter))
      .filter((c) => {
        if (!q) return true;
        return (
          c.title.toLowerCase().includes(q) ||
          c.summary.toLowerCase().includes(q) ||
          (c.example || "").toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (Boolean(a.pinned) !== Boolean(b.pinned)) {
          return a.pinned ? -1 : 1;
        }
        return b.updatedAt.localeCompare(a.updatedAt);
      });
  }, [cards, activeSpot.id, topicFilter, statusFilter, searchQuery]);

  const spotCardsTotal = countsBySpot[activeSpot.id] || 0;
  const spotHandsTotal = handCountsBySpot[activeSpot.id] || 0;
  const spotDominatedCount = cards.filter(
    (c) => c.spotId === activeSpot.id && c.status === "DOMINADO"
  ).length;

  function openNewCardForm() {
    setEditingCardId(null);
    setFormTitle("");
    setFormTopic("FLOP");
    setFormStatus("POR_APLICAR");
    setFormSummary("");
    setFormExample("");
    setFormPinned(false);
    setIsFormOpen(true);
  }

  function openEditCardForm(card: StudyConceptCard) {
    setEditingCardId(card.id);
    setFormTitle(card.title);
    setFormTopic(card.topic);
    setFormStatus(card.status);
    setFormSummary(card.summary);
    setFormExample(card.example || "");
    setFormPinned(Boolean(card.pinned));
    setIsFormOpen(true);
  }

  function handleSaveCard(e: React.FormEvent) {
    e.preventDefault();
    const cleanTitle = formTitle.trim();
    const cleanSummary = formSummary.trim();
    if (!cleanTitle || !cleanSummary) return;

    const nowIso = new Date().toISOString();
    if (editingCardId) {
      setCards((prev) =>
        prev.map((c) =>
          c.id === editingCardId
            ? {
                ...c,
                title: cleanTitle,
                topic: formTopic,
                status: formStatus,
                summary: cleanSummary,
                example: formExample.trim() || undefined,
                pinned: formPinned,
                updatedAt: nowIso,
              }
            : c
        )
      );
    } else {
      const newCard: StudyConceptCard = {
        id: `concept-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        spotId: activeSpot.id,
        title: cleanTitle,
        topic: formTopic,
        status: formStatus,
        summary: cleanSummary,
        example: formExample.trim() || undefined,
        pinned: formPinned,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      setCards((prev) => [newCard, ...prev]);
    }

    setIsFormOpen(false);
    setEditingCardId(null);
  }

  function handleDeleteCard(id: string) {
    setCards((prev) => prev.filter((c) => c.id !== id));
    if (editingCardId === id) {
      setIsFormOpen(false);
      setEditingCardId(null);
    }
  }

  function handleTogglePin(id: string) {
    const nowIso = new Date().toISOString();
    setCards((prev) =>
      prev.map((c) =>
        c.id === id ? { ...c, pinned: !c.pinned, updatedAt: nowIso } : c
      )
    );
  }

  function handleCycleStatus(id: string) {
    const nowIso = new Date().toISOString();
    setCards((prev) =>
      prev.map((c) =>
        c.id === id
          ? { ...c, status: STATUS_META[c.status].next, updatedAt: nowIso }
          : c
      )
    );
  }

  function handleExportJson() {
    const blob = new Blob([JSON.stringify(cards, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ist-coach-tarjetas-estudio-${new Date()
      .toISOString()
      .slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleImportJson(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || "[]"));
        if (!Array.isArray(parsed)) throw new Error("Formato inválido");
        const valid: StudyConceptCard[] = parsed.filter(
          (item) =>
            item &&
            typeof item.id === "string" &&
            typeof item.spotId === "string" &&
            typeof item.title === "string" &&
            typeof item.summary === "string"
        );
        setCards((prev) => {
          const byId = new Map<string, StudyConceptCard>();
          for (const c of prev) byId.set(c.id, c);
          for (const c of valid) byId.set(c.id, c);
          return Array.from(byId.values());
        });
        setImportFeedback(
          `Se importaron ${valid.length} tarjeta${valid.length === 1 ? "" : "s"}.`
        );
        setTimeout(() => setImportFeedback(null), 4000);
      } catch {
        setImportFeedback("Archivo JSON inválido.");
        setTimeout(() => setImportFeedback(null), 4000);
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  }

  function formatShortDate(iso: string) {
    try {
      return new Date(iso).toLocaleDateString("es-ES", {
        day: "2-digit",
        month: "short",
      });
    } catch {
      return "";
    }
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
      {/* Columna Izquierda: Selector de Spots PT4 */}
      <aside className="xl:col-span-4 bg-slate-900/90 border border-slate-800 rounded-xl p-4 sm:p-5 h-fit space-y-4">
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-800">
          <div>
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <Layers className="w-4 h-4 text-emerald-400" />
              Mis Spots de Estudio
            </h2>
            <p className="text-[11px] text-slate-400 mt-0.5">
              {cards.length} tarjeta{cards.length === 1 ? "" : "s"} ·{" "}
              {studyHands.length} mano{studyHands.length === 1 ? "" : "s"} en{" "}
              {STUDY_SPOTS_CATALOG.length} spots
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              onClick={handleExportJson}
              disabled={cards.length === 0}
              className="p-1.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-400 hover:text-white disabled:opacity-40 transition-colors"
              title="Exportar respaldo JSON de tus tarjetas"
            >
              <Download className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => fileInputRef.current?.click()}
              className="p-1.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-400 hover:text-white transition-colors"
              title="Importar tarjetas desde JSON"
            >
              <Upload className="w-3.5 h-3.5" />
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json"
              onChange={handleImportJson}
              className="hidden"
            />
          </div>
        </div>

        {importFeedback && (
          <div className="px-3 py-2 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-[11px] text-emerald-300">
            {importFeedback}
          </div>
        )}

        <div className="space-y-4">
          {categories.map((group) => (
            <div key={group.category} className="space-y-1.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 px-2">
                {group.category}
              </div>
              <div className="space-y-1">
                {group.spots.map((spot) => {
                  const isActive = spot.id === activeSpot.id;
                  const count = countsBySpot[spot.id] || 0;
                  const handCount = handCountsBySpot[spot.id] || 0;
                  const live = liveSpotMap.get(spot.id);
                  const hasLeak =
                    live &&
                    typeof spot.expectedBb100 === "number" &&
                    live.hands > 0 &&
                    live.bb100 < spot.expectedBb100;

                  return (
                    <button
                      key={spot.id}
                      onClick={() => {
                        setSelectedSpotId(spot.id);
                        setIsFormOpen(false);
                        setEditingCardId(null);
                      }}
                      className={`w-full text-left px-3 py-2.5 rounded-lg border transition-all flex items-center justify-between gap-2 ${
                        isActive
                          ? "bg-slate-800 border-emerald-500/50 text-white"
                          : "bg-slate-950/60 border-slate-800/80 text-slate-300 hover:bg-slate-800/60 hover:text-white"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          {hasLeak && (
                            <span
                              className="w-1.5 h-1.5 rounded-full bg-rose-400 shrink-0"
                              title="bb/100 actual por debajo del objetivo"
                            />
                          )}
                          <span className="text-xs font-semibold truncate">
                            {spot.name}
                          </span>
                        </div>
                        {live && live.hands > 0 && (
                          <div className="text-[10px] font-mono text-slate-500 mt-0.5">
                            <span
                              className={
                                typeof spot.expectedBb100 === "number"
                                  ? live.bb100 >= spot.expectedBb100
                                    ? "text-emerald-400"
                                    : "text-rose-400"
                                  : "text-slate-400"
                              }
                            >
                              {live.bb100 > 0
                                ? `+${live.bb100.toFixed(1)}`
                                : live.bb100.toFixed(1)}
                            </span>
                            {typeof spot.expectedBb100 === "number" && (
                              <span>
                                {" "}
                                / {spot.expectedBb100 > 0 ? `+${spot.expectedBb100}` : spot.expectedBb100}
                              </span>
                            )}
                            <span> bb/100 · {live.freqPct.toFixed(2)}%</span>
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {handCount > 0 && (
                          <span
                            className="px-1.5 py-0.5 rounded-full text-[10px] font-mono font-semibold border bg-[#d4943a]/15 text-[#ecc488] border-[#d4943a]/35"
                            title={`${handCount} mano${handCount === 1 ? "" : "s"} de ejemplo`}
                          >
                            {handCount}m
                          </span>
                        )}
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold border ${
                            count > 0
                              ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                              : "bg-slate-900 text-slate-500 border-slate-800"
                          }`}
                          title={`${count} tarjeta${count === 1 ? "" : "s"} de concepto`}
                        >
                          {count}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </aside>

      {/* Columna Derecha: Tarjetas de Conceptos del Spot Activo */}
      <section className="xl:col-span-8 space-y-5">
        {/* Cabecera del Spot + Métricas PT4 */}
        <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${
                    CATEGORY_BADGE[activeSpot.category] ||
                    "bg-slate-800 text-slate-300 border-slate-700"
                  }`}
                >
                  {activeSpot.category}
                </span>
                <span className="text-[11px] text-slate-400">
                  {spotCardsTotal} concepto{spotCardsTotal === 1 ? "" : "s"} ·{" "}
                  <span className="text-emerald-400 font-medium">
                    {spotDominatedCount} dominado
                    {spotDominatedCount === 1 ? "" : "s"}
                  </span>{" "}
                  ·{" "}
                  <span className="text-[#ecc488] font-medium">
                    {spotHandsTotal} mano{spotHandsTotal === 1 ? "" : "s"}
                  </span>
                </span>
              </div>
              <h2 className="text-lg sm:text-xl font-bold text-white">
                {activeSpot.name}
              </h2>
              <p className="text-xs text-slate-400">
                {activeSpot.filterDescription}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0 self-start">
              {onOpenPasteHandForSpot && (
                <button
                  type="button"
                  onClick={() => onOpenPasteHandForSpot(activeSpot.id)}
                  className="px-3 py-2.5 rounded-xl bg-[#d4943a] hover:bg-[#e0a24a] text-slate-950 text-xs font-bold flex items-center gap-1.5 transition-all"
                  title={`Pegar mano de ejemplo desde PT4 en ${activeSpot.name}`}
                >
                  <ClipboardPaste className="w-3.5 h-3.5" />
                  <span>Pegar mano PT4</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setSpotSubTab("CONCEPTS");
                  openNewCardForm();
                }}
                className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-2 transition-all"
              >
                <Plus className="w-4 h-4" />
                <span>Nueva Tarjeta</span>
              </button>
            </div>
          </div>

          {/* Sub-pestañas dentro del spot: Conceptos vs Manos de Ejemplo */}
          <div className="flex items-center gap-1.5 pt-2 border-t border-slate-800/80">
            <button
              type="button"
              onClick={() => setSpotSubTab("CONCEPTS")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors border ${
                spotSubTab === "CONCEPTS"
                  ? "bg-emerald-600/20 text-emerald-300 border-emerald-500/40"
                  : "bg-slate-950 text-slate-400 border-slate-800 hover:text-white"
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Tarjetas de Conceptos</span>
              <span className="px-1.5 py-0.2 rounded-full bg-slate-900/90 text-[10px] font-mono">
                {spotCardsTotal}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setSpotSubTab("HANDS")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors border ${
                spotSubTab === "HANDS"
                  ? "bg-[#d4943a]/20 text-[#ecc488] border-[#d4943a]/45"
                  : "bg-slate-950 text-slate-400 border-slate-800 hover:text-white"
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 text-[#d4943a]" />
              <span>Manos de Ejemplo</span>
              <span className="px-1.5 py-0.2 rounded-full bg-slate-900/90 text-[10px] font-mono">
                {spotHandsTotal}
              </span>
            </button>
          </div>

          {/* Barra de referencia PT4 del spot actual */}
          {(activeLive ||
            typeof activeSpot.expectedBb100 === "number" ||
            activeSpot.expectedFreqRange) && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-3 border-t border-slate-800/80 text-xs">
              <div className="bg-slate-950/70 border border-slate-800 rounded-lg px-3 py-2">
                <span className="text-[10px] text-slate-500 block">
                  Frec. Actual / Óptima
                </span>
                <span className="font-mono font-semibold text-slate-200">
                  {activeLive ? `${activeLive.freqPct.toFixed(2)}%` : "—"}
                  {activeSpot.expectedFreqRange && (
                    <span className="text-slate-500 font-normal">
                      {" "}
                      / {activeSpot.expectedFreqRange[0].toFixed(2)}–
                      {activeSpot.expectedFreqRange[1].toFixed(2)}%
                    </span>
                  )}
                </span>
              </div>
              <div className="bg-slate-950/70 border border-slate-800 rounded-lg px-3 py-2">
                <span className="text-[10px] text-slate-500 block">
                  bb/100 Actual
                </span>
                <span
                  className={`font-mono font-bold ${
                    !activeLive
                      ? "text-slate-400"
                      : typeof activeSpot.expectedBb100 === "number"
                      ? activeLive.bb100 >= activeSpot.expectedBb100
                        ? "text-emerald-400"
                        : "text-rose-400"
                      : activeLive.bb100 >= 0
                      ? "text-emerald-400"
                      : "text-rose-400"
                  }`}
                >
                  {activeLive
                    ? activeLive.bb100 > 0
                      ? `+${activeLive.bb100.toFixed(2)}`
                      : activeLive.bb100.toFixed(2)
                    : "—"}
                </span>
              </div>
              <div className="bg-slate-950/70 border border-slate-800 rounded-lg px-3 py-2">
                <span className="text-[10px] text-slate-500 block">
                  Óptimo bb/100
                </span>
                {activeSpot.id === "ROLL_TOTAL" && (rollIpLive || rollOopLive) ? (
                  <span className="font-mono text-[11px] font-semibold text-slate-200 block">
                    IP {rollIpLive ? `${rollIpLive.bb100 > 0 ? "+" : ""}${rollIpLive.bb100.toFixed(0)}` : "—"}/+350 · OOP{" "}
                    {rollOopLive ? `${rollOopLive.bb100 > 0 ? "+" : ""}${rollOopLive.bb100.toFixed(0)}` : "—"}/+250
                  </span>
                ) : (
                  <span className="font-mono font-semibold text-slate-200">
                    {typeof activeSpot.expectedBb100 === "number"
                      ? activeSpot.expectedBb100 > 0
                        ? `+${activeSpot.expectedBb100}`
                        : activeSpot.expectedBb100
                      : "—"}
                  </span>
                )}
              </div>
              <div className="bg-slate-950/70 border border-slate-800 rounded-lg px-3 py-2">
                <span className="text-[10px] text-slate-500 block">
                  Manos en PT4
                </span>
                <span className="font-mono font-semibold text-slate-200">
                  {activeLive ? activeLive.hands.toLocaleString() : "—"}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Contenido de la sub-pestaña activa del spot */}
        {spotSubTab === "HANDS" && onSaveStudyHand && onDeleteStudyHand ? (
          <StudyHandsManager
            key={activeSpot.id}
            hands={studyHands}
            fixedStudySpotId={activeSpot.id}
            fixedStudySpotName={activeSpot.name}
            syncState={handsSyncState}
            onSaveHand={onSaveStudyHand}
            onDeleteHand={onDeleteStudyHand}
            onOpenPasteModal={() => onOpenPasteHandForSpot?.(activeSpot.id)}
            pendingDraft={pendingHandDraft}
            onConsumePendingDraft={onConsumePendingHandDraft}
          />
        ) : (
          <>
        {/* Formulario Inline para Crear / Editar Tarjeta de Concepto */}
        {isFormOpen && (
          <form
            onSubmit={handleSaveCard}
            className="bg-slate-900 border border-emerald-500/40 rounded-xl p-5 space-y-4 shadow-lg"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-emerald-400" />
                {editingCardId
                  ? `Editar tarjeta en ${activeSpot.name}`
                  : `Nueva tarjeta de concepto en ${activeSpot.name}`}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setIsFormOpen(false);
                  setEditingCardId(null);
                }}
                className="p-1 text-slate-400 hover:text-white rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-[11px] font-medium text-slate-400 block mb-1">
                  Título del concepto *
                </label>
                <input
                  type="text"
                  required
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="Ej: C-Bet 33% en boards secos A-high vs rango capado"
                  className="w-full bg-slate-950 border border-slate-800 focus:border-emerald-500/60 rounded-lg px-3 py-2 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-medium text-slate-400 block mb-1.5">
                    Tema / Calle
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {(Object.keys(TOPIC_META) as ConceptTopic[]).map((topic) => (
                      <button
                        key={topic}
                        type="button"
                        onClick={() => setFormTopic(topic)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-all ${
                          formTopic === topic
                            ? TOPIC_META[topic].pillClass + " ring-1 ring-white/30"
                            : "bg-slate-950 text-slate-400 border-slate-800 hover:text-white"
                        }`}
                      >
                        {TOPIC_META[topic].label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-medium text-slate-400 block mb-1.5">
                    Estado de aprendizaje
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {(Object.keys(STATUS_META) as ConceptStatus[]).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setFormStatus(st)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-all ${
                          formStatus === st
                            ? STATUS_META[st].pillClass + " ring-1 ring-white/30"
                            : "bg-slate-950 text-slate-400 border-slate-800 hover:text-white"
                        }`}
                      >
                        {STATUS_META[st].label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <label className="text-[11px] font-medium text-slate-400 block mb-1">
                  Concepto estudiado / Regla clave *
                </label>
                <textarea
                  required
                  rows={4}
                  value={formSummary}
                  onChange={(e) => setFormSummary(e.target.value)}
                  placeholder="Resume la idea central, qué frecuencia o sizing aplicar, qué manos van a check y qué error evitar..."
                  className="w-full bg-slate-950 border border-slate-800 focus:border-emerald-500/60 rounded-lg px-3 py-2 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none leading-relaxed"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                <div className="sm:col-span-2">
                  <label className="text-[11px] font-medium text-slate-400 block mb-1">
                    Ejemplo de mano / Board / Sizing (opcional)
                  </label>
                  <input
                    type="text"
                    value={formExample}
                    onChange={(e) => setFormExample(e.target.value)}
                    placeholder="Ej: A♠ K♦ 7♣ · Bet 33% Flop → Overbet 125% Turn con AQ+"
                    className="w-full bg-slate-950 border border-slate-800 focus:border-emerald-500/60 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none font-mono"
                  />
                </div>
                <label className="flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 cursor-pointer text-xs text-slate-300 hover:border-slate-700">
                  <input
                    type="checkbox"
                    checked={formPinned}
                    onChange={(e) => setFormPinned(e.target.checked)}
                    className="accent-amber-400"
                  />
                  <Pin className="w-3.5 h-3.5 text-amber-400" />
                  <span>Fijar arriba</span>
                </label>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setIsFormOpen(false);
                  setEditingCardId(null);
                }}
                className="px-3.5 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-400 hover:text-white"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{editingCardId ? "Guardar Cambios" : "Guardar Tarjeta"}</span>
              </button>
            </div>
          </form>
        )}

        {/* Barra de búsqueda y filtros dentro del spot */}
        {spotCardsTotal > 0 && (
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-slate-900/70 border border-slate-800 rounded-xl p-3">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={`Buscar conceptos en ${activeSpot.name}...`}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-slate-600"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <select
                value={topicFilter}
                onChange={(e) =>
                  setTopicFilter(e.target.value as ConceptTopic | "ALL")
                }
                className="bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-300 focus:outline-none"
              >
                <option value="ALL">Todos los temas</option>
                {(Object.keys(TOPIC_META) as ConceptTopic[]).map((t) => (
                  <option key={t} value={t}>
                    {TOPIC_META[t].label}
                  </option>
                ))}
              </select>

              <select
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as ConceptStatus | "ALL")
                }
                className="bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-300 focus:outline-none"
              >
                <option value="ALL">Todos los estados</option>
                {(Object.keys(STATUS_META) as ConceptStatus[]).map((s) => (
                  <option key={s} value={s}>
                    {STATUS_META[s].label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {/* Grid de Tarjetas de Conceptos */}
        {visibleCards.length === 0 ? (
          <div className="bg-slate-900/60 border border-dashed border-slate-700 rounded-xl p-8 text-center space-y-3">
            <div className="w-12 h-12 rounded-xl bg-slate-800/80 border border-slate-700 flex items-center justify-center mx-auto">
              <BookOpen className="w-6 h-6 text-emerald-400" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-white">
                {spotCardsTotal === 0
                  ? `Todavía no hay tarjetas en ${activeSpot.name}`
                  : "Ninguna tarjeta coincide con tu filtro"}
              </h3>
              <p className="text-xs text-slate-400 max-w-md mx-auto mt-1 leading-relaxed">
                {spotCardsTotal === 0
                  ? "Crea una tarjeta por cada concepto que estudies en este spot (rangos, frecuencias, sizings, texturas o exploits) para tenerlo siempre a mano antes de jugar."
                  : "Prueba limpiando la búsqueda o cambiando el filtro de tema/estado."}
              </p>
            </div>
            {spotCardsTotal === 0 && (
              <button
                onClick={openNewCardForm}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors"
              >
                <Plus className="w-3.5 h-3.5 text-emerald-400" />
                <span>Crear primera tarjeta de concepto</span>
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {visibleCards.map((card) => {
              const topic = TOPIC_META[card.topic] || TOPIC_META.FLOP;
              const status = STATUS_META[card.status] || STATUS_META.POR_APLICAR;

              return (
                <article
                  key={card.id}
                  className={`rounded-xl border p-4 flex flex-col justify-between gap-3 transition-all ${
                    card.pinned
                      ? "bg-slate-900 border-amber-500/40 shadow-sm shadow-amber-500/5"
                      : "bg-slate-900/90 border-slate-800 hover:border-slate-700"
                  }`}
                >
                  <div className="space-y-2.5">
                    {/* Header de la tarjeta: Tema + Estado + Acciones */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-semibold border inline-flex items-center gap-1 ${topic.pillClass}`}
                        >
                          <Tag className="w-2.5 h-2.5" />
                          {topic.label}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCycleStatus(card.id)}
                          className={`px-2 py-0.5 rounded text-[10px] font-semibold border inline-flex items-center gap-1 hover:brightness-110 transition-all ${status.pillClass}`}
                          title="Clic para cambiar estado (Por Aplicar → En Práctica → Dominado)"
                        >
                          {card.status === "DOMINADO" ? (
                            <CheckCircle2 className="w-2.5 h-2.5" />
                          ) : (
                            <Clock className="w-2.5 h-2.5" />
                          )}
                          {status.label}
                        </button>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleTogglePin(card.id)}
                          className={`p-1 rounded hover:bg-slate-800 transition-colors ${
                            card.pinned
                              ? "text-amber-400"
                              : "text-slate-500 hover:text-slate-200"
                          }`}
                          title={card.pinned ? "Quitar fijado" : "Fijar tarjeta arriba"}
                        >
                          <Pin className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditCardForm(card)}
                          className="p-1 rounded text-slate-500 hover:text-white hover:bg-slate-800 transition-colors"
                          title="Editar tarjeta"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteCard(card.id)}
                          className="p-1 rounded text-slate-500 hover:text-rose-400 hover:bg-slate-800 transition-colors"
                          title="Eliminar tarjeta"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Título */}
                    <h3 className="text-sm font-bold text-white leading-snug">
                      {card.title}
                    </h3>

                    {/* Contenido del concepto */}
                    <p className="text-xs text-slate-300 leading-relaxed whitespace-pre-line">
                      {card.summary}
                    </p>

                    {/* Ejemplo / Board opcional */}
                    {card.example && (
                      <div className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-[11px] font-mono text-emerald-300/90">
                        Ej: {card.example}
                      </div>
                    )}
                  </div>

                  {/* Footer */}
                  <div className="pt-2 border-t border-slate-800/70 flex items-center justify-between text-[10px] text-slate-500">
                    <span>
                      {card.pinned ? "Concepto fijado" : "Concepto de estudio"}
                    </span>
                    <span>Actualizado {formatShortDate(card.updatedAt)}</span>
                  </div>
                </article>
              );
            })}
          </div>
        )}
          </>
        )}
      </section>
    </div>
  );
}
