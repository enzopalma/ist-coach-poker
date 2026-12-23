"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Check,
  Cloud,
  Copy,
  Database,
  Edit2,
  Filter,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  StickyNote,
  Trash2,
  Users,
  X,
} from "lucide-react";
import {
  ARCHETYPE_META,
  COLOR_TAG_META,
  PlayerArchetype,
  PlayerColorTag,
  PlayerNoteCategory,
  PlayerNoteEntry,
  PlayerNoteRecord,
  PoolAnalysisPayload,
  PoolPlayerStat,
  normalizePlayerKey,
} from "@/lib/poolAnalytics";

interface PoolPlayersHubProps {
  dataMode: "AUTO" | "LOCAL" | "CLOUD";
  onOpenDbModal?: () => void;
}

const LOCAL_NOTES_BACKUP_KEY = "ist-coach-player-notes-v1";

const NOTE_CATEGORIES: Array<{
  id: PlayerNoteCategory;
  label: string;
  badgeClass: string;
}> = [
  { id: "GENERAL", label: "General", badgeClass: "bg-slate-800 text-slate-300 border-slate-700" },
  { id: "PREFLOP", label: "Preflop", badgeClass: "bg-indigo-500/15 text-indigo-300 border-indigo-500/35" },
  { id: "FLOP", label: "Flop", badgeClass: "bg-sky-500/15 text-sky-300 border-sky-500/35" },
  { id: "TURN", label: "Turn", badgeClass: "bg-amber-500/15 text-amber-300 border-amber-500/35" },
  { id: "RIVER", label: "River", badgeClass: "bg-rose-500/15 text-rose-300 border-rose-500/35" },
  { id: "SHOWDOWN", label: "Showdown", badgeClass: "bg-emerald-500/15 text-emerald-300 border-emerald-500/35" },
];

const COLOR_ORDER: PlayerColorTag[] = [
  "NONE",
  "FISH",
  "EXPLOIT",
  "NIT",
  "REG",
  "AGRO",
  "TOUGH",
];

function formatShortDate(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("es-ES", { day: "2-digit", month: "short" });
}

function loadLocalNotesMap(): Record<string, PlayerNoteRecord> {
  try {
    const raw = localStorage.getItem(LOCAL_NOTES_BACKUP_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function persistLocalNotesMap(map: Record<string, PlayerNoteRecord>) {
  try {
    localStorage.setItem(LOCAL_NOTES_BACKUP_KEY, JSON.stringify(map));
  } catch {
    // ignore quota errors
  }
}

export default function PoolPlayersHub({ dataMode, onOpenDbModal }: PoolPlayersHubProps) {
  const [activeTab, setActiveTab] = useState<"MDA" | "PLAYERS">("MDA");

  // Pool data from PT4 local or Supabase Cloud
  const [pool, setPool] = useState<PoolAnalysisPayload | null>(null);
  const [isLoadingPool, setIsLoadingPool] = useState<boolean>(true);
  const [poolError, setPoolError] = useState<string | null>(null);

  // Player notes map keyed by lowercase trimmed player name
  const [notesByKey, setNotesByKey] = useState<Record<string, PlayerNoteRecord>>({});
  const [notesSyncState, setNotesSyncState] = useState<"CLOUD" | "LOCAL" | "SAVING">("CLOUD");

  // Filters for Players tab
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [archetypeFilter, setArchetypeFilter] = useState<PlayerArchetype | "ALL">("ALL");
  const [minHandsFilter, setMinHandsFilter] = useState<number>(50);
  const [onlyWithNotes, setOnlyWithNotes] = useState<boolean>(false);
  const [sortBy, setSortBy] = useState<"HANDS" | "RECENT" | "VPIP" | "F3B" | "WTSD">("HANDS");
  const [visibleLimit, setVisibleLimit] = useState<number>(60);

  // Selected player detail
  const [selectedPlayerName, setSelectedPlayerName] = useState<string | null>(null);
  const [summaryDraft, setSummaryDraft] = useState<string>("");
  const [noteTextDraft, setNoteTextDraft] = useState<string>("");
  const [noteCategory, setNoteCategory] = useState<PlayerNoteCategory>("GENERAL");
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [editingEntryText, setEditingEntryText] = useState<string>("");
  const [copiedFeedback, setCopiedFeedback] = useState<string | null>(null);

  const fetchPool = useCallback(async () => {
    setIsLoadingPool(true);
    setPoolError(null);

    const tryCloud = async (): Promise<boolean> => {
      try {
        const res = await fetch("/api/pt4/cloud?action=pool_analysis", {
          method: "GET",
          cache: "no-store",
        });
        const data = await res.json();
        if (data.ok && data.pool) {
          setPool(data.pool);
          return true;
        }
        setPoolError(
          data.error || "No se encontró el análisis del pool sincronizado en la nube."
        );
        return false;
      } catch {
        setPoolError("Error de red al consultar el análisis del pool en Supabase Cloud.");
        return false;
      }
    };

    try {
      if (dataMode === "CLOUD") {
        await tryCloud();
        return;
      }

      const cfgStr = localStorage.getItem("ist-coach-pt4-config");
      const cfg = cfgStr
        ? JSON.parse(cfgStr)
        : {
            host: "localhost",
            port: 5432,
            database: "PT4 DB",
            user: "postgres",
            password: "dbpass",
            playerName: "",
          };

      const res = await fetch("/api/pt4", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          ...cfg,
          action: "pool_analysis",
          minHands: 30,
        }),
      });
      const data = await res.json();
      if (data.ok && data.pool) {
        setPool(data.pool);
        return;
      }

      if (dataMode === "AUTO") {
        const cloudOk = await tryCloud();
        if (cloudOk) return;
      }

      setPoolError(data.error || "No se pudo leer el pool desde PokerTracker 4.");
    } catch {
      if (dataMode === "AUTO") {
        const cloudOk = await tryCloud();
        if (cloudOk) return;
      }
      setPoolError("No hay conexión con PokerTracker 4 local ni con Supabase Cloud.");
    } finally {
      setIsLoadingPool(false);
    }
  }, [dataMode]);

  const fetchNotes = useCallback(async () => {
    const localBackup = loadLocalNotesMap();
    if (Object.keys(localBackup).length > 0) {
      setNotesByKey(localBackup);
    }

    try {
      const res = await fetch("/api/player-notes", { method: "GET", cache: "no-store" });
      const data = await res.json();
      if (data.ok && Array.isArray(data.notes)) {
        const map: Record<string, PlayerNoteRecord> = {};
        for (const n of data.notes as PlayerNoteRecord[]) {
          map[n.playerNameKey] = n;
        }
        setNotesByKey(map);
        persistLocalNotesMap(map);
        setNotesSyncState("CLOUD");
      } else {
        setNotesSyncState("LOCAL");
      }
    } catch {
      setNotesSyncState("LOCAL");
    }
  }, []);

  useEffect(() => {
    void fetchPool();
    void fetchNotes();
  }, [fetchPool, fetchNotes]);

  const savePlayerNoteRecord = useCallback(
    async (record: PlayerNoteRecord) => {
      const key = record.playerNameKey;
      setNotesByKey((prev) => {
        const next = { ...prev, [key]: record };
        persistLocalNotesMap(next);
        return next;
      });
      setNotesSyncState("SAVING");

      try {
        const res = await fetch("/api/player-notes", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            playerName: record.playerName,
            colorTag: record.colorTag,
            summary: record.summary,
            entries: record.entries,
          }),
        });
        const data = await res.json();
        if (data.ok && data.note) {
          setNotesByKey((prev) => {
            const next = { ...prev, [key]: data.note as PlayerNoteRecord };
            persistLocalNotesMap(next);
            return next;
          });
          setNotesSyncState("CLOUD");
        } else {
          setNotesSyncState("LOCAL");
        }
      } catch {
        setNotesSyncState("LOCAL");
      }
    },
    []
  );

  // Merge PT4 players + any noted player not in PT4 list
  const combinedPlayers = useMemo(() => {
    const pt4Players = pool?.players ?? [];
    const byKey = new Map<string, PoolPlayerStat>();
    for (const p of pt4Players) {
      byKey.set(normalizePlayerKey(p.playerName), p);
    }

    const customNoted: PoolPlayerStat[] = [];
    for (const note of Object.values(notesByKey)) {
      if (!byKey.has(note.playerNameKey)) {
        customNoted.push({
          playerName: note.playerName,
          hands: 0,
          vpip: 0,
          pfr: 0,
          limp: 0,
          threeBet: 0,
          threeBetOpp: 0,
          foldTo3Bet: 0,
          foldTo3BetOpp: 0,
          coldCall: 0,
          steal: 0,
          stealOpp: 0,
          cbetFlop: 0,
          cbetFlopOpp: 0,
          cbetTurn: 0,
          cbetTurnOpp: 0,
          foldToCbetFlop: 0,
          foldToCbetFlopOpp: 0,
          foldToCbetTurn: 0,
          foldToCbetTurnOpp: 0,
          donkFlop: 0,
          donkFlopOpp: 0,
          wtsd: 0,
          sawFlopCount: 0,
          wsd: 0,
          showdownCount: 0,
          wwsf: 0,
          bb100: 0,
          lastPlayedAt: null,
          archetype: "UNKNOWN",
          exploits: [],
        });
      }
    }

    return [...pt4Players, ...customNoted];
  }, [pool, notesByKey]);

  const notedPlayersCount = useMemo(() => {
    return Object.values(notesByKey).filter(
      (n) => n.entries.length > 0 || n.summary.trim().length > 0 || n.colorTag !== "NONE"
    ).length;
  }, [notesByKey]);

  const filteredPlayers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = combinedPlayers.filter((p) => {
      const key = normalizePlayerKey(p.playerName);
      const note = notesByKey[key];
      const hasNote =
        Boolean(note) &&
        (note.entries.length > 0 || note.summary.trim().length > 0 || note.colorTag !== "NONE");

      if (q && !key.includes(q)) return false;
      if (onlyWithNotes && !hasNote) return false;
      if (archetypeFilter !== "ALL" && p.archetype !== archetypeFilter) return false;
      if (!q && !onlyWithNotes && p.hands < minHandsFilter) return false;
      return true;
    });

    list.sort((a, b) => {
      if (sortBy === "RECENT") {
        const ta = a.lastPlayedAt ? new Date(a.lastPlayedAt).getTime() : 0;
        const tb = b.lastPlayedAt ? new Date(b.lastPlayedAt).getTime() : 0;
        return tb - ta;
      }
      if (sortBy === "VPIP") return b.vpip - a.vpip;
      if (sortBy === "F3B") return b.foldTo3Bet - a.foldTo3Bet;
      if (sortBy === "WTSD") return b.wtsd - a.wtsd;
      return b.hands - a.hands;
    });

    return list;
  }, [combinedPlayers, notesByKey, searchQuery, onlyWithNotes, archetypeFilter, minHandsFilter, sortBy]);

  // Auto-select first player when entering Players tab
  useEffect(() => {
    if (activeTab !== "PLAYERS") return;
    if (!selectedPlayerName && filteredPlayers.length > 0) {
      setSelectedPlayerName(filteredPlayers[0].playerName);
    }
  }, [activeTab, selectedPlayerName, filteredPlayers]);

  const selectedPlayer = useMemo(() => {
    if (!selectedPlayerName) return null;
    const key = normalizePlayerKey(selectedPlayerName);
    return (
      combinedPlayers.find((p) => normalizePlayerKey(p.playerName) === key) || {
        playerName: selectedPlayerName,
        hands: 0,
        vpip: 0,
        pfr: 0,
        limp: 0,
        threeBet: 0,
        threeBetOpp: 0,
        foldTo3Bet: 0,
        foldTo3BetOpp: 0,
        coldCall: 0,
        steal: 0,
        stealOpp: 0,
        cbetFlop: 0,
        cbetFlopOpp: 0,
        cbetTurn: 0,
        cbetTurnOpp: 0,
        foldToCbetFlop: 0,
        foldToCbetFlopOpp: 0,
        foldToCbetTurn: 0,
        foldToCbetTurnOpp: 0,
        donkFlop: 0,
        donkFlopOpp: 0,
        wtsd: 0,
        sawFlopCount: 0,
        wsd: 0,
        showdownCount: 0,
        wwsf: 0,
        bb100: 0,
        lastPlayedAt: null,
        archetype: "UNKNOWN" as PlayerArchetype,
        exploits: [],
      }
    );
  }, [selectedPlayerName, combinedPlayers]);

  const selectedNote: PlayerNoteRecord | null = useMemo(() => {
    if (!selectedPlayer) return null;
    const key = normalizePlayerKey(selectedPlayer.playerName);
    return (
      notesByKey[key] || {
        playerName: selectedPlayer.playerName,
        playerNameKey: key,
        colorTag: "NONE",
        summary: "",
        entries: [],
        updatedAt: new Date().toISOString(),
      }
    );
  }, [selectedPlayer, notesByKey]);

  useEffect(() => {
    setSummaryDraft(selectedNote?.summary ?? "");
    setEditingEntryId(null);
    setEditingEntryText("");
  }, [selectedPlayerName, selectedNote?.summary]);

  function handleChangeColor(colorTag: PlayerColorTag) {
    if (!selectedNote) return;
    void savePlayerNoteRecord({
      ...selectedNote,
      colorTag,
      updatedAt: new Date().toISOString(),
    });
  }

  function handleSaveSummary() {
    if (!selectedNote) return;
    const trimmed = summaryDraft.trim();
    if (trimmed === selectedNote.summary) return;
    void savePlayerNoteRecord({
      ...selectedNote,
      summary: trimmed,
      updatedAt: new Date().toISOString(),
    });
  }

  function handleAddNoteEntry(e?: React.FormEvent) {
    if (e) e.preventDefault();
    if (!selectedNote) return;
    const text = noteTextDraft.trim();
    if (!text) return;

    const entry: PlayerNoteEntry = {
      id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toISOString(),
      category: noteCategory,
      text,
    };

    void savePlayerNoteRecord({
      ...selectedNote,
      summary: summaryDraft.trim(),
      entries: [entry, ...selectedNote.entries],
      updatedAt: new Date().toISOString(),
    });
    setNoteTextDraft("");
  }

  function handleDeleteEntry(entryId: string) {
    if (!selectedNote) return;
    void savePlayerNoteRecord({
      ...selectedNote,
      entries: selectedNote.entries.filter((it) => it.id !== entryId),
      updatedAt: new Date().toISOString(),
    });
  }

  function handleSaveEditedEntry() {
    if (!selectedNote || !editingEntryId) return;
    const trimmed = editingEntryText.trim();
    if (!trimmed) {
      handleDeleteEntry(editingEntryId);
      setEditingEntryId(null);
      return;
    }
    void savePlayerNoteRecord({
      ...selectedNote,
      entries: selectedNote.entries.map((it) =>
        it.id === editingEntryId ? { ...it, text: trimmed } : it
      ),
      updatedAt: new Date().toISOString(),
    });
    setEditingEntryId(null);
    setEditingEntryText("");
  }

  function handleCopyAllNotes() {
    if (!selectedNote) return;
    const lines: string[] = [];
    if (selectedNote.summary.trim()) {
      lines.push(`Plan: ${selectedNote.summary.trim()}`);
    }
    for (const entry of selectedNote.entries) {
      const catLabel =
        NOTE_CATEGORIES.find((c) => c.id === entry.category)?.label || entry.category;
      lines.push(`[${catLabel}] ${entry.text}`);
    }
    if (lines.length === 0) return;
    void navigator.clipboard?.writeText(lines.join("\n"));
    setCopiedFeedback("all");
    setTimeout(() => setCopiedFeedback(null), 1800);
  }

  function handleCopySingleEntry(entry: PlayerNoteEntry) {
    const catLabel = NOTE_CATEGORIES.find((c) => c.id === entry.category)?.label || entry.category;
    void navigator.clipboard?.writeText(`[${catLabel}] ${entry.text}`);
    setCopiedFeedback(entry.id);
    setTimeout(() => setCopiedFeedback(null), 1500);
  }

  function handleInsertShortTemplate() {
    setNoteTextDraft((prev) => {
      const base = "[Spot · Pos] Línea → Mano / Lectura";
      return prev.trim() ? `${prev.trim()} | ${base}` : base;
    });
  }

  const exactSearchMatch = useMemo(() => {
    const q = normalizePlayerKey(searchQuery);
    if (!q) return true;
    return combinedPlayers.some((p) => normalizePlayerKey(p.playerName) === q);
  }, [searchQuery, combinedPlayers]);

  return (
    <div className="w-full space-y-5">
      {/* Encabezado y navegación interna */}
      <div className="bg-slate-900/95 border border-slate-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Users className="w-4 h-4 text-[#d4943a]" />
            <h1 className="text-base sm:text-lg font-bold text-white tracking-tight">
              Pool & Jugadores
            </h1>
            {pool && (
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                  pool.source === "POSTGRES_LIVE"
                    ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/35"
                    : "bg-sky-500/15 text-sky-300 border-sky-500/35"
                }`}
              >
                {pool.source === "POSTGRES_LIVE" ? "PT4 Local" : "PT4 Cloud"} ·{" "}
                {pool.analyzedPlayersCount.toLocaleString()} rivales (≥{pool.minHandsForMda}m)
              </span>
            )}
          </div>
          <p className="text-xs text-slate-400">
            Tendencias reales de tu pool de mesas, perfiles automáticos de rivales y cuaderno de notas sincronizado en la nube.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs">
            <button
              type="button"
              onClick={() => setActiveTab("MDA")}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-colors ${
                activeTab === "MDA"
                  ? "bg-slate-800 text-white"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              Radiografía del Pool
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("PLAYERS")}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-colors flex items-center gap-1.5 ${
                activeTab === "PLAYERS"
                  ? "bg-slate-800 text-white"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <span>Jugadores & Notas</span>
              {notedPlayersCount > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-[#d4943a]/20 text-[#ecc488] text-[10px] font-mono">
                  {notedPlayersCount}
                </span>
              )}
            </button>
          </div>

          <button
            type="button"
            onClick={() => void fetchPool()}
            disabled={isLoadingPool}
            className="p-2 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-white transition-colors disabled:opacity-50"
            title="Actualizar análisis del pool"
          >
            <RefreshCw className={`w-4 h-4 ${isLoadingPool ? "animate-spin text-emerald-400" : ""}`} />
          </button>
        </div>
      </div>

      {/* Estado de carga o error */}
      {isLoadingPool && !pool ? (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-12 text-center space-y-2.5">
          <RefreshCw className="w-6 h-6 text-[#d4943a] animate-spin mx-auto" />
          <p className="text-xs text-slate-400">
            Procesando tendencias del pool y perfiles de jugadores desde PokerTracker 4…
          </p>
        </div>
      ) : poolError && !pool ? (
        <div className="bg-slate-900 border border-rose-500/35 rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-white">
                No se pudo cargar el análisis del Pool
              </h2>
              <p className="text-xs text-slate-400 leading-relaxed">{poolError}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {onOpenDbModal && (
              <button
                type="button"
                onClick={onOpenDbModal}
                className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Database className="w-3.5 h-3.5" />
                <span>Configurar PT4</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setActiveTab("PLAYERS")}
              className="px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
            >
              Ir a Notas igualmente
            </button>
          </div>
        </div>
      ) : activeTab === "MDA" && pool ? (
        /* ==================== PESTAÑA 1: RADIOGRAFÍA DEL POOL (MDA) ==================== */
        <div className="space-y-5">
          {/* 4 KPIs globales del pool */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {/* Composición Regs vs Recs */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>Composición del Pool</span>
                <span className="font-mono text-slate-500">
                  {pool.totalPlayersInDb.toLocaleString()} totales
                </span>
              </div>
              <div className="flex items-baseline justify-between font-mono">
                <span className="text-xl font-bold text-sky-300">{pool.regSharePct}% Regs</span>
                <span className="text-sm font-bold text-emerald-400">{pool.recSharePct}% Recs</span>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-950 overflow-hidden flex border border-slate-800">
                <div
                  className="bg-sky-500/80 h-full"
                  style={{ width: `${pool.regSharePct}%` }}
                  title={`Regulares: ${pool.regSharePct}%`}
                />
                <div
                  className="bg-emerald-500/80 h-full"
                  style={{ width: `${pool.recSharePct}%` }}
                  title={`Recreacionales: ${pool.recSharePct}%`}
                />
              </div>
            </div>

            {/* Preflop global */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-2">
              <span className="text-[11px] text-slate-400 block">Preflop Promedio del Pool</span>
              <div className="flex items-baseline gap-2 font-mono">
                <span className="text-xl font-bold text-white">
                  {pool.overall.vpip} / {pool.overall.pfr}
                </span>
                <span className="text-[11px] text-slate-400">VPIP / PFR</span>
              </div>
              <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
                <span>Limp: <strong className="text-slate-200">{pool.overall.limp}%</strong></span>
                <span>3B: <strong className="text-indigo-300">{pool.overall.threeBet}%</strong></span>
                <span>F3B: <strong className="text-amber-300">{pool.overall.foldTo3Bet}%</strong></span>
              </div>
            </div>

            {/* Postflop global */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-2">
              <span className="text-[11px] text-slate-400 block">C-Bet & Defensa Postflop</span>
              <div className="flex items-baseline gap-2 font-mono">
                <span className="text-xl font-bold text-white">
                  {pool.overall.cbetFlop}% → {pool.overall.cbetTurn}%
                </span>
                <span className="text-[11px] text-slate-400">CB F→T</span>
              </div>
              <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
                <span>Fold CB F: <strong className="text-emerald-300">{pool.overall.foldToCbetFlop}%</strong></span>
                <span>Donk F: <strong className="text-amber-300">{pool.overall.donkFlop}%</strong></span>
              </div>
            </div>

            {/* Showdown global */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-2">
              <span className="text-[11px] text-slate-400 block">Showdown del Pool</span>
              <div className="flex items-baseline gap-2 font-mono">
                <span className="text-xl font-bold text-white">{pool.overall.wtsd}%</span>
                <span className="text-[11px] text-slate-400">WTSD</span>
              </div>
              <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
                <span>W$SD: <strong className="text-sky-300">{pool.overall.wsd}%</strong></span>
                <span>WWSF: <strong className="text-slate-200">{pool.overall.wwsf}%</strong></span>
              </div>
            </div>
          </div>

          {/* Conclusiones automáticas del Pool */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#d4943a]" />
              <h2 className="text-sm font-bold text-white">
                Conclusiones accionables de tu Pool
              </h2>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {pool.conclusions.map((c) => {
                const badgeTone =
                  c.tone === "emerald"
                    ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/35"
                    : c.tone === "amber"
                    ? "bg-amber-500/15 text-amber-300 border-amber-500/35"
                    : c.tone === "sky"
                    ? "bg-sky-500/15 text-sky-300 border-sky-500/35"
                    : "bg-indigo-500/15 text-indigo-300 border-indigo-500/35";

                return (
                  <div
                    key={c.id}
                    className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-xs sm:text-sm font-bold text-white">{c.title}</h3>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold border ${badgeTone}`}
                      >
                        {c.metricBadge}
                      </span>
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed">{c.insight}</p>
                    <div className="bg-slate-950/90 border border-slate-800 rounded-xl px-3 py-2 text-[11px] text-slate-200 leading-relaxed">
                      <span className="text-[#d4943a] font-semibold">Ajuste clave: </span>
                      {c.actionable}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Tabla comparativa por arquetipo */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
            <div className="px-4 py-3.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-white">
                  Comparativa por Arquetipo de Jugador
                </h2>
                <p className="text-[11px] text-slate-400">
                  Hacé clic en cualquier arquetipo para ver y anotar a esos jugadores.
                </p>
              </div>
              <span className="text-[11px] font-mono text-slate-500">
                Base: {pool.analyzedHandsCount.toLocaleString()} manos de rivales
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-950/80 border-b border-slate-800 text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                    <th className="py-2.5 px-3.5">Arquetipo</th>
                    <th className="py-2.5 px-2.5 text-right">Jug.</th>
                    <th className="py-2.5 px-2.5 text-right">VPIP/PFR</th>
                    <th className="py-2.5 px-2.5 text-right">Limp</th>
                    <th className="py-2.5 px-2.5 text-right">3B / F3B</th>
                    <th className="py-2.5 px-2.5 text-right">CB F / T</th>
                    <th className="py-2.5 px-2.5 text-right">Fold CB F/T</th>
                    <th className="py-2.5 px-2.5 text-right">Donk F</th>
                    <th className="py-2.5 px-3.5 text-right">WTSD / W$SD</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 font-mono">
                  {pool.archetypes.map((b) => {
                    const meta = ARCHETYPE_META[b.archetype];
                    return (
                      <tr
                        key={b.archetype}
                        onClick={() => {
                          setArchetypeFilter(b.archetype);
                          setOnlyWithNotes(false);
                          setActiveTab("PLAYERS");
                        }}
                        className="hover:bg-slate-800/50 cursor-pointer transition-colors"
                      >
                        <td className="py-3 px-3.5 font-sans">
                          <div className="flex items-center gap-2">
                            <span
                              className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border ${meta.badgeClass}`}
                            >
                              {b.label}
                            </span>
                            <span className="text-[11px] text-slate-400 font-mono">
                              {b.playersPct}%
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-2.5 text-right text-slate-300">
                          {b.playersCount}
                        </td>
                        <td className="py-3 px-2.5 text-right text-white font-semibold">
                          {b.vpip} / {b.pfr}
                        </td>
                        <td className="py-3 px-2.5 text-right text-slate-300">{b.limp}%</td>
                        <td className="py-3 px-2.5 text-right">
                          <span className="text-indigo-300">{b.threeBet}%</span>
                          <span className="text-slate-600"> / </span>
                          <span className="text-amber-300">{b.foldTo3Bet}%</span>
                        </td>
                        <td className="py-3 px-2.5 text-right">
                          <span className="text-slate-200">{b.cbetFlop}%</span>
                          <span className="text-slate-600"> / </span>
                          <span className="text-slate-400">{b.cbetTurn}%</span>
                        </td>
                        <td className="py-3 px-2.5 text-right">
                          <span className="text-emerald-300">{b.foldToCbetFlop}%</span>
                          <span className="text-slate-600"> / </span>
                          <span className="text-slate-400">{b.foldToCbetTurn}%</span>
                        </td>
                        <td className="py-3 px-2.5 text-right text-slate-300">{b.donkFlop}%</td>
                        <td className="py-3 px-3.5 text-right">
                          <span className="text-white">{b.wtsd}%</span>
                          <span className="text-slate-600"> / </span>
                          <span className="text-sky-300">{b.wsd}%</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        /* ==================== PESTAÑA 2: JUGADORES & NOTAS ==================== */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Columna Izquierda: Buscador y Lista (5 cols) */}
          <div className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
            {/* Buscador */}
            <div className="relative">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setVisibleLimit(60);
                }}
                placeholder="Buscar jugador por nick..."
                className="w-full bg-slate-950 border border-slate-800 focus:border-[#d4943a]/70 rounded-xl pl-9 pr-8 py-2 text-xs text-white focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Crear ficha a nick nuevo si no aparece en la lista */}
            {searchQuery.trim().length >= 2 && !exactSearchMatch && (
              <button
                type="button"
                onClick={() => {
                  const cleanName = searchQuery.trim();
                  setSelectedPlayerName(cleanName);
                }}
                className="w-full py-2 px-3 rounded-xl bg-[#d4943a]/15 hover:bg-[#d4943a]/25 border border-[#d4943a]/45 text-[#ecc488] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Abrir ficha y tomar nota a &ldquo;{searchQuery.trim()}&rdquo;</span>
              </button>
            )}

            {/* Filtros compactos */}
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <Filter className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <select
                value={archetypeFilter}
                onChange={(e) => {
                  setArchetypeFilter(e.target.value as PlayerArchetype | "ALL");
                  setVisibleLimit(60);
                }}
                className="bg-slate-950 border border-slate-800 rounded-lg px-2 py-1 text-[11px] text-slate-200 focus:outline-none"
              >
                <option value="ALL">Todos los perfiles</option>
                <option value="REG_TAG">Reg TAG</option>
                <option value="NIT">Nit</option>
                <option value="REG_LAG">Reg LAG</option>
                <option value="REC_PASSIVE">Rec Pasivo</option>
                <option value="REC_AGRO">Rec Agro</option>
              </select>

              <select
                value={minHandsFilter}
                onChange={(e) => {
                  setMinHandsFilter(Number(e.target.value));
                  setVisibleLimit(60);
                }}
                className="bg-slate-950 border border-slate-800 rounded-lg px-2 py-1 text-[11px] text-slate-200 focus:outline-none"
              >
                <option value={30}>30+ m</option>
                <option value={50}>50+ m</option>
                <option value={100}>100+ m</option>
                <option value={300}>300+ m</option>
                <option value={1000}>1000+ m</option>
              </select>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                className="bg-slate-950 border border-slate-800 rounded-lg px-2 py-1 text-[11px] text-slate-200 focus:outline-none"
              >
                <option value="HANDS">Más manos</option>
                <option value="RECENT">Más reciente</option>
                <option value="VPIP">Mayor VPIP</option>
                <option value="F3B">Mayor Fold 3B</option>
                <option value="WTSD">Mayor WTSD</option>
              </select>

              <button
                type="button"
                onClick={() => setOnlyWithNotes((v) => !v)}
                className={`px-2 py-1 rounded-lg border font-medium transition-colors inline-flex items-center gap-1 ${
                  onlyWithNotes
                    ? "bg-[#d4943a]/20 text-[#ecc488] border-[#d4943a]/50"
                    : "bg-slate-950 text-slate-400 border-slate-800 hover:text-white"
                }`}
              >
                <StickyNote className="w-3 h-3" />
                <span>Con notas</span>
              </button>
            </div>

            <div className="text-[11px] text-slate-500 flex items-center justify-between pt-0.5">
              <span>{filteredPlayers.length.toLocaleString()} jugadores encontrados</span>
              {archetypeFilter !== "ALL" && (
                <button
                  type="button"
                  onClick={() => setArchetypeFilter("ALL")}
                  className="text-indigo-400 hover:text-indigo-300"
                >
                  Limpiar filtro
                </button>
              )}
            </div>

            {/* Lista scrolleable */}
            <div className="space-y-1.5 max-h-[560px] overflow-y-auto pr-1">
              {filteredPlayers.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  No hay jugadores con estos filtros.
                </div>
              ) : (
                <>
                  {filteredPlayers.slice(0, visibleLimit).map((p) => {
                    const key = normalizePlayerKey(p.playerName);
                    const note = notesByKey[key];
                    const colorMeta = COLOR_TAG_META[note?.colorTag ?? "NONE"];
                    const archMeta = ARCHETYPE_META[p.archetype];
                    const isSelected =
                      selectedPlayerName !== null &&
                      normalizePlayerKey(selectedPlayerName) === key;

                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setSelectedPlayerName(p.playerName)}
                        className={`w-full text-left rounded-xl p-2.5 border transition-colors space-y-1 ${
                          isSelected
                            ? "bg-slate-800/90 border-[#d4943a]/65"
                            : "bg-slate-950/90 border-slate-800/90 hover:border-slate-700"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`w-2 h-2 rounded-full shrink-0 ${colorMeta.dotClass}`}
                              title={colorMeta.label}
                            />
                            <span className="text-xs font-semibold text-white truncate">
                              {p.playerName}
                            </span>
                            {note && note.entries.length > 0 && (
                              <span className="px-1.5 py-0.2 rounded bg-[#d4943a]/20 text-[#ecc488] text-[10px] font-mono shrink-0">
                                {note.entries.length}
                              </span>
                            )}
                          </div>

                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border shrink-0 ${archMeta.badgeClass}`}
                          >
                            {archMeta.label}
                          </span>
                        </div>

                        <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
                          <span>
                            {p.hands > 0 ? (
                              <>
                                <strong className="text-slate-200">{p.vpip}/{p.pfr}</strong> · 3B{" "}
                                {p.threeBet}% · F3B {p.foldTo3Bet}%
                              </>
                            ) : (
                              <span className="font-sans text-slate-500">Sin stats en PT4</span>
                            )}
                          </span>
                          <span className="text-slate-500">
                            {p.hands > 0 ? `${p.hands.toLocaleString()} m` : "Manual"}
                          </span>
                        </div>

                        {note?.summary && (
                          <p className="text-[11px] text-[#ecc488]/90 truncate">
                            → {note.summary}
                          </p>
                        )}
                      </button>
                    );
                  })}

                  {filteredPlayers.length > visibleLimit && (
                    <button
                      type="button"
                      onClick={() => setVisibleLimit((v) => v + 60)}
                      className="w-full py-2 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 text-xs text-slate-300 font-medium"
                    >
                      Mostrar más ({filteredPlayers.length - visibleLimit} restantes)
                    </button>
                  )}
                </>
              )}
            </div>
          </div>

          {/* Columna Derecha: Ficha del Jugador + Notas (7 cols) */}
          <div className="lg:col-span-7 space-y-4">
            {!selectedPlayer || !selectedNote ? (
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-12 text-center text-xs text-slate-400">
                Elegí un jugador de la lista o buscá un nick para ver sus stats y tomar notas.
              </div>
            ) : (
              <>
                {/* Card de Perfil & Stats */}
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-lg font-bold text-white">
                          {selectedPlayer.playerName}
                        </h2>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border ${
                            ARCHETYPE_META[selectedPlayer.archetype].badgeClass
                          }`}
                        >
                          {ARCHETYPE_META[selectedPlayer.archetype].label}
                        </span>
                        {selectedPlayer.hands > 0 && (
                          <span className="text-xs font-mono text-slate-400">
                            {selectedPlayer.hands.toLocaleString()} manos · últ.{" "}
                            {formatShortDate(selectedPlayer.lastPlayedAt)}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-400">
                        {ARCHETYPE_META[selectedPlayer.archetype].shortDesc}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <span
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-950 border border-slate-800 text-[10px] text-slate-400"
                        title="Estado de guardado de tus notas"
                      >
                        <Cloud
                          className={`w-3 h-3 ${
                            notesSyncState === "CLOUD"
                              ? "text-emerald-400"
                              : notesSyncState === "SAVING"
                              ? "text-amber-400 animate-pulse"
                              : "text-slate-500"
                          }`}
                        />
                        <span>
                          {notesSyncState === "CLOUD"
                            ? "Nube OK"
                            : notesSyncState === "SAVING"
                            ? "Guardando…"
                            : "Local"}
                        </span>
                      </span>

                      {(selectedNote.entries.length > 0 || selectedNote.summary.trim()) && (
                        <button
                          type="button"
                          onClick={handleCopyAllNotes}
                          className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-medium inline-flex items-center gap-1 transition-colors"
                          title="Copiar todas las notas para pegar en PT4 o la sala"
                        >
                          {copiedFeedback === "all" ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-400" />
                              <span>Copiado</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              <span>Copiar todo</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Selector de Etiqueta de Color (1 clic) */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {COLOR_ORDER.map((tag) => {
                      const meta = COLOR_TAG_META[tag];
                      const active = selectedNote.colorTag === tag;
                      return (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => handleChangeColor(tag)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border inline-flex items-center gap-1.5 transition-all ${
                            active
                              ? `${meta.chipClass} ring-1 ring-white/25`
                              : "bg-slate-950 text-slate-400 border-slate-800 hover:text-white"
                          }`}
                        >
                          <span className={`w-2 h-2 rounded-full ${meta.dotClass}`} />
                          <span>{meta.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Grilla compacta de stats PT4 */}
                  {selectedPlayer.hands > 0 && (
                    <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-center font-mono">
                      <div className="bg-slate-950 border border-slate-800 rounded-xl py-2 px-1.5">
                        <span className="text-[10px] text-slate-500 block font-sans">VPIP / PFR</span>
                        <span className="text-xs font-bold text-white">
                          {selectedPlayer.vpip} / {selectedPlayer.pfr}
                        </span>
                      </div>
                      <div className="bg-slate-950 border border-slate-800 rounded-xl py-2 px-1.5">
                        <span className="text-[10px] text-slate-500 block font-sans">3B / F3B</span>
                        <span className="text-xs font-bold text-indigo-300">
                          {selectedPlayer.threeBet}%{" "}
                          <span className="text-amber-300">/ {selectedPlayer.foldTo3Bet}%</span>
                        </span>
                      </div>
                      <div className="bg-slate-950 border border-slate-800 rounded-xl py-2 px-1.5">
                        <span className="text-[10px] text-slate-500 block font-sans">Limp / CC</span>
                        <span className="text-xs font-bold text-slate-200">
                          {selectedPlayer.limp}% / {selectedPlayer.coldCall}%
                        </span>
                      </div>
                      <div className="bg-slate-950 border border-slate-800 rounded-xl py-2 px-1.5">
                        <span className="text-[10px] text-slate-500 block font-sans">CB F / T</span>
                        <span className="text-xs font-bold text-slate-200">
                          {selectedPlayer.cbetFlop}% / {selectedPlayer.cbetTurn}%
                        </span>
                      </div>
                      <div className="bg-slate-950 border border-slate-800 rounded-xl py-2 px-1.5">
                        <span className="text-[10px] text-slate-500 block font-sans">Fold CB F</span>
                        <span className="text-xs font-bold text-emerald-300">
                          {selectedPlayer.foldToCbetFlop}%
                        </span>
                      </div>
                      <div className="bg-slate-950 border border-slate-800 rounded-xl py-2 px-1.5">
                        <span className="text-[10px] text-slate-500 block font-sans">WTSD / W$SD</span>
                        <span className="text-xs font-bold text-sky-300">
                          {selectedPlayer.wtsd}% / {selectedPlayer.wsd}%
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Leaks explotables detectados por stats */}
                  {selectedPlayer.exploits.length > 0 && (
                    <div className="bg-slate-950/90 border border-slate-800 rounded-xl p-3 space-y-1.5">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-[#d4943a] block">
                        Lecturas rápidas desde PT4
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {selectedPlayer.exploits.map((ex, i) => (
                          <span
                            key={i}
                            className="px-2 py-1 rounded-lg bg-slate-900 border border-slate-800 text-[11px] text-slate-200"
                          >
                            {ex}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Conclusión / Plan rápido editable */}
                  <div className="space-y-1">
                    <label className="text-[11px] text-slate-400 block">
                      Plan / Conclusión rápida contra este rival
                    </label>
                    <input
                      type="text"
                      value={summaryDraft}
                      onChange={(e) => setSummaryDraft(e.target.value)}
                      onBlur={handleSaveSummary}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.currentTarget.blur();
                        }
                      }}
                      placeholder="Ej: 3-betear light en posición · No blufear river · Donkea top pairs débiles"
                      className="w-full bg-slate-950 border border-slate-800 focus:border-[#d4943a]/70 rounded-xl px-3 py-2 text-xs text-[#ecc488] placeholder:text-slate-600 focus:outline-none"
                    />
                  </div>
                </div>

                {/* Card de Cuaderno de Notas Rápidas */}
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <StickyNote className="w-4 h-4 text-[#d4943a]" />
                      <h3 className="text-sm font-bold text-white">
                        Notas y Manos Anotadas ({selectedNote.entries.length})
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={handleInsertShortTemplate}
                      className="text-[11px] text-slate-400 hover:text-[#ecc488] transition-colors"
                      title="Inserta una plantilla corta editable en el cuadro de texto"
                    >
                      + Insertar formato corto
                    </button>
                  </div>

                  {/* Formulario ágil de nueva nota */}
                  <form onSubmit={handleAddNoteEntry} className="space-y-2.5">
                    <textarea
                      rows={2}
                      value={noteTextDraft}
                      onChange={(e) => setNoteTextDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                          handleAddNoteEntry();
                        }
                      }}
                      placeholder="Escribí directo tu nota o mano... (Ctrl+Enter para guardar)"
                      className="w-full bg-slate-950 border border-slate-800 focus:border-[#d4943a]/70 rounded-xl p-3 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none resize-none"
                    />

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1">
                        {NOTE_CATEGORIES.map((cat) => (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => setNoteCategory(cat.id)}
                            className={`px-2 py-1 rounded-lg text-[10px] font-semibold border transition-colors ${
                              noteCategory === cat.id
                                ? cat.badgeClass
                                : "bg-slate-950 text-slate-500 border-slate-800 hover:text-slate-200"
                            }`}
                          >
                            {cat.label}
                          </button>
                        ))}
                      </div>

                      <button
                        type="submit"
                        disabled={!noteTextDraft.trim()}
                        className="px-3.5 py-1.5 rounded-xl bg-[#d4943a] hover:bg-[#e0a24a] disabled:opacity-40 text-slate-950 font-bold text-xs inline-flex items-center gap-1.5 transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Guardar nota</span>
                      </button>
                    </div>
                  </form>

                  {/* Lista de notas guardadas */}
                  {selectedNote.entries.length === 0 ? (
                    <div className="py-6 text-center text-xs text-slate-500 border border-dashed border-slate-800 rounded-xl">
                      Todavía no tenés notas sobre <strong className="text-slate-300">{selectedPlayer.playerName}</strong>.
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
                      {selectedNote.entries.map((entry) => {
                        const catMeta =
                          NOTE_CATEGORIES.find((c) => c.id === entry.category) ||
                          NOTE_CATEGORIES[0];
                        const isEditing = editingEntryId === entry.id;

                        return (
                          <div
                            key={entry.id}
                            className="bg-slate-950 border border-slate-800 rounded-xl p-3 space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${catMeta.badgeClass}`}
                                >
                                  {catMeta.label}
                                </span>
                                <span className="text-[10px] text-slate-500 font-mono">
                                  {formatShortDate(entry.createdAt)}
                                </span>
                              </div>

                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleCopySingleEntry(entry)}
                                  className="p-1 text-slate-500 hover:text-slate-200 transition-colors"
                                  title="Copiar nota"
                                >
                                  {copiedFeedback === entry.id ? (
                                    <Check className="w-3 h-3 text-emerald-400" />
                                  ) : (
                                    <Copy className="w-3 h-3" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingEntryId(entry.id);
                                    setEditingEntryText(entry.text);
                                  }}
                                  className="p-1 text-slate-500 hover:text-indigo-400 transition-colors"
                                  title="Editar nota"
                                >
                                  <Edit2 className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteEntry(entry.id)}
                                  className="p-1 text-slate-500 hover:text-rose-400 transition-colors"
                                  title="Eliminar nota"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            </div>

                            {isEditing ? (
                              <div className="space-y-1.5">
                                <textarea
                                  rows={2}
                                  autoFocus
                                  value={editingEntryText}
                                  onChange={(e) => setEditingEntryText(e.target.value)}
                                  className="w-full bg-slate-900 border border-[#d4943a]/70 rounded-lg p-2 text-xs text-white focus:outline-none resize-none"
                                />
                                <div className="flex justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setEditingEntryId(null)}
                                    className="px-2 py-1 text-[11px] text-slate-400 hover:text-white"
                                  >
                                    Cancelar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={handleSaveEditedEntry}
                                    className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold"
                                  >
                                    Guardar
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <p className="text-xs text-slate-200 leading-relaxed whitespace-pre-wrap">
                                {entry.text}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
