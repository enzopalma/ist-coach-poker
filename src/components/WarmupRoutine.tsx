"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  Play,
  Pause,
  RotateCcw,
  CheckCircle2,
  Circle,
  Plus,
  Trash2,
  Edit2,
  Check,
  X,
  RotateCw,
  Layers,
  Zap,
  Database,
  Flame,
  Save,
  RefreshCw,
  BarChart2,
  History,
  TrendingUp,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import { Pt4DatabaseSummary } from "@/data/pt4Analytics";
import {
  ActiveSessionState,
  LiveSessionMetrics,
  SavedSessionRecord,
  SessionQuality,
  TableSpeedMode,
  computeDifferentialBuckets,
  formatClock,
  formatDurationShort,
  isLivePt4Source,
} from "@/lib/sessionTracker";

interface ChecklistItem {
  id: string;
  label: string;
  completed: boolean;
}

const DEFAULT_ITEMS: ChecklistItem[] = [
  {
    id: "item-1",
    label: "Celular en silencio / Modo no molestar y redes cerradas",
    completed: false,
  },
  {
    id: "item-2",
    label: "Botella de agua o hidratación lista en el escritorio",
    completed: false,
  },
  {
    id: "item-3",
    label: "Poker Tracker 4 y HUD abiertos y sincronizados",
    completed: false,
  },
  {
    id: "item-4",
    label: "Aceptación de la varianza: enfocado 100% en decisiones EV+",
    completed: false,
  },
  {
    id: "item-5",
    label: "Respetar sizings de rolleo (4bb + 1bb/limper) vs recreacionales",
    completed: false,
  },
  {
    id: "item-6",
    label: "Diferenciar 3-bet pots IP vs OOP: agredir IP y disciplina OOP",
    completed: false,
  },
  {
    id: "item-7",
    label: "Compromiso de respetar el Stop-Loss y parar si hay fatiga",
    completed: false,
  },
];

const STORAGE_ITEMS_KEY = "ist-coach-warmup-items-v3";

interface WarmupRoutineProps {
  dbSummary?: Pt4DatabaseSummary;
  onOpenDbModal?: () => void;
  liveSession: ActiveSessionState;
  liveMetrics: LiveSessionMetrics;
  sessionHistory: SavedSessionRecord[];
  onToggleTimer: () => void;
  onResetSession: () => void;
  onSetTableSpeed: (speed: TableSpeedMode) => void;
  onSetHandsPerTableHour: (rate: number) => void;
  onAdjustManualHands: (delta: number) => void;
  onSaveSession: (options: {
    bbWonOverride?: number | null;
    gameQuality?: SessionQuality;
    notes?: string;
  }) => SavedSessionRecord;
  onAddManualSession: (record: SavedSessionRecord) => void;
  onDeleteSession: (id: string) => void;
  onManualRefreshPt4?: () => void;
  isRefreshingPt4?: boolean;
}

export default function WarmupRoutine({
  dbSummary,
  onOpenDbModal,
  liveSession,
  liveMetrics,
  sessionHistory,
  onToggleTimer,
  onResetSession,
  onSetTableSpeed,
  onSetHandsPerTableHour,
  onAdjustManualHands,
  onSaveSession,
  onAddManualSession,
  onDeleteSession,
  onManualRefreshPt4,
  isRefreshingPt4 = false,
}: WarmupRoutineProps) {
  // Checklist
  const [items, setItems] = useState<ChecklistItem[]>(DEFAULT_ITEMS);
  const [newItemText, setNewItemText] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState("");

  // Controles de guardado de sesión actual
  const [isSaveDrawerOpen, setIsSaveDrawerOpen] = useState(false);
  const [saveBbInput, setSaveBbInput] = useState<string>("");
  const [saveQuality, setSaveQuality] = useState<SessionQuality>("A_GAME");
  const [saveNotes, setSaveNotes] = useState<string>("");
  const [justSavedToast, setJustSavedToast] = useState(false);

  // Calibración de velocidad / ajuste manual
  const [showCalibration, setShowCalibration] = useState(false);
  const [showManualAdjust, setShowManualAdjust] = useState(false);

  // Panel de Diferencial e Historial
  const [analyticsTab, setAnalyticsTab] = useState<"DIFFERENTIAL" | "HISTORY">("DIFFERENTIAL");
  const [diffMode, setDiffMode] = useState<"TABLES" | "HANDS">("TABLES");
  const [showManualLogForm, setShowManualLogForm] = useState(false);
  const [manualMinutes, setManualMinutes] = useState<string>("60");
  const [manualHands, setManualHands] = useState<string>("320");
  const [manualBb, setManualBb] = useState<string>("");
  const [manualQuality, setManualQuality] = useState<SessionQuality>("A_GAME");

  const pt4Connected = isLivePt4Source(dbSummary?.source);

  // Cargar checklist de localStorage
  useEffect(() => {
    try {
      const savedItems = localStorage.getItem(STORAGE_ITEMS_KEY);
      if (savedItems) {
        const parsed = JSON.parse(savedItems);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setItems(parsed);
        }
      }
    } catch {
      // Ignorar errores de parsing
    }
  }, []);

  function saveItems(newItems: ChecklistItem[]) {
    setItems(newItems);
    try {
      localStorage.setItem(STORAGE_ITEMS_KEY, JSON.stringify(newItems));
    } catch {
      // Ignorar
    }
  }

  function toggleItem(id: string) {
    saveItems(items.map((it) => (it.id === id ? { ...it, completed: !it.completed } : it)));
  }

  function addItem() {
    if (!newItemText.trim()) return;
    saveItems([
      ...items,
      { id: `item-${Date.now()}`, label: newItemText.trim(), completed: false },
    ]);
    setNewItemText("");
  }

  function deleteItem(id: string) {
    saveItems(items.filter((it) => it.id !== id));
    if (editingId === id) setEditingId(null);
  }

  function startEditing(item: ChecklistItem) {
    setEditingId(item.id);
    setEditingText(item.label);
  }

  function saveEditing() {
    if (!editingId) return;
    if (!editingText.trim()) {
      deleteItem(editingId);
      return;
    }
    saveItems(
      items.map((it) => (it.id === editingId ? { ...it, label: editingText.trim() } : it))
    );
    setEditingId(null);
    setEditingText("");
  }

  function cancelEditing() {
    setEditingId(null);
    setEditingText("");
  }

  function uncheckAll() {
    saveItems(items.map((it) => ({ ...it, completed: false })));
  }

  function restoreDefaults() {
    if (
      window.confirm(
        "¿Quieres restablecer la lista a los ítems recomendados por defecto?"
      )
    ) {
      saveItems(DEFAULT_ITEMS);
    }
  }

  function openSaveDrawer() {
    if (liveSession.pt4Hands > 0) {
      setSaveBbInput(liveSession.pt4BbWon.toFixed(1));
    } else {
      setSaveBbInput("");
    }
    setSaveQuality("A_GAME");
    setSaveNotes("");
    setIsSaveDrawerOpen(true);
  }

  function confirmSaveSession(e: React.FormEvent) {
    e.preventDefault();
    const parsedBb =
      saveBbInput.trim() === "" ? null : Number(saveBbInput.replace(",", "."));
    const validBb = parsedBb !== null && !Number.isNaN(parsedBb) ? parsedBb : null;

    onSaveSession({
      bbWonOverride: validBb,
      gameQuality: saveQuality,
      notes: saveNotes,
    });

    setIsSaveDrawerOpen(false);
    setJustSavedToast(true);
    setTimeout(() => setJustSavedToast(false), 3000);
  }

  function handleSubmitManualLog(e: React.FormEvent) {
    e.preventDefault();
    const mins = Math.max(5, Number(manualMinutes) || 0);
    const hands = Math.max(1, Number(manualHands) || 0);
    const durationSeconds = mins * 60;
    const handsPerHour = Math.round(hands / (durationSeconds / 3600));
    const rate = liveSession.handsPerTableHour || 80;
    const paceAvgTables = Number((handsPerHour / rate).toFixed(1));
    const parsedBb = manualBb.trim() === "" ? null : Number(manualBb.replace(",", "."));
    const validBb = parsedBb !== null && !Number.isNaN(parsedBb) ? parsedBb : null;
    const now = Date.now();

    onAddManualSession({
      id: `sess-manual-${now}`,
      startedAtIso: new Date(now - durationSeconds * 1000).toISOString(),
      endedAtIso: new Date(now).toISOString(),
      durationSeconds,
      hands,
      handsPerHour,
      avgTables: paceAvgTables,
      paceAvgTables,
      pt4AvgTables: null,
      tableSpeed: liveSession.tableSpeed,
      handsPerTableHour: rate,
      bbWon: validBb,
      evBbWon: null,
      bb100: validBb !== null ? Number(((validBb / hands) * 100).toFixed(1)) : null,
      evBb100: null,
      netWonUsd: null,
      source: "MANUAL",
      gameQuality: manualQuality,
    });

    setShowManualLogForm(false);
    setManualBb("");
  }

  // Promedios históricos globales para mostrar diferencial en vivo
  const historicalBaseline = useMemo(() => {
    if (sessionHistory.length === 0) return null;
    const totalSecs = sessionHistory.reduce((acc, s) => acc + s.durationSeconds, 0);
    const totalHands = sessionHistory.reduce((acc, s) => acc + s.hands, 0);
    const avgHandsPerHour =
      totalSecs > 0 ? Math.round(totalHands / (totalSecs / 3600)) : 0;
    const avgTables =
      totalSecs > 0
        ? Number(
            (
              sessionHistory.reduce((acc, s) => acc + s.avgTables * s.durationSeconds, 0) /
              totalSecs
            ).toFixed(1)
          )
        : 0;
    return { avgHandsPerHour, avgTables };
  }, [sessionHistory]);

  const differentialBuckets = useMemo(
    () => computeDifferentialBuckets(sessionHistory, diffMode),
    [sessionHistory, diffMode]
  );

  // Insight automático comparando el mejor vs peor bucket con datos de BB
  const differentialInsight = useMemo(() => {
    const withBb = differentialBuckets.filter((b) => b.bb100 !== null);
    if (withBb.length < 2) return null;
    const sorted = [...withBb].sort((a, b) => (b.bb100 ?? 0) - (a.bb100 ?? 0));
    const best = sorted[0];
    const worst = sorted[sorted.length - 1];
    const diff = Number(((best.bb100 ?? 0) - (worst.bb100 ?? 0)).toFixed(1));
    return { best, worst, diff };
  }, [differentialBuckets]);

  const completedCount = items.filter((i) => i.completed).length;
  const totalCount = items.length;
  const clock = formatClock(liveMetrics.elapsedSeconds);
  const canSaveOrReset = liveMetrics.elapsedSeconds > 0 || liveMetrics.totalHands > 0;
  const startedLabel = liveSession.startedAtIso
    ? new Date(liveSession.startedAtIso).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      })
    : null;

  const hphDeltaVsHist =
    historicalBaseline && liveMetrics.handsPerHour > 0 && !liveMetrics.isCalibrating
      ? liveMetrics.handsPerHour - historicalBaseline.avgHandsPerHour
      : null;

  const tablesDeltaVsHist =
    historicalBaseline && liveMetrics.paceAvgTables > 0 && !liveMetrics.isCalibrating
      ? Number((liveMetrics.paceAvgTables - historicalBaseline.avgTables).toFixed(1))
      : null;

  return (
    <div className="w-full space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Columna Izquierda: Reloj Compacto + Métricas Reales + Diferencial (7 cols) */}
        <div className="lg:col-span-7 space-y-5">
          {/* Card Unificada: Reloj Amigable y Tracking en Vivo */}
          <div className="bg-slate-900/95 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4 shadow-sm">
            {/* Fila superior: Estado + Conexión PT4 */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  className={`w-2 h-2 rounded-full ${
                    liveSession.isRunning
                      ? "bg-emerald-400 animate-pulse"
                      : canSaveOrReset
                      ? "bg-amber-400"
                      : "bg-slate-500"
                  }`}
                />
                <h2 className="text-sm font-semibold text-white">Sesión en Vivo</h2>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-medium border ${
                    liveSession.isRunning
                      ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                      : canSaveOrReset
                      ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
                      : "bg-slate-800/80 text-slate-400 border-slate-700"
                  }`}
                >
                  {liveSession.isRunning
                    ? pt4Connected
                      ? "Trackeando manos"
                      : "Corriendo"
                    : canSaveOrReset
                    ? "En pausa"
                    : "Listo"}
                </span>
                {justSavedToast && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                    ✓ Sesión guardada
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  onClick={onOpenDbModal}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors ${
                    dbSummary?.source === "POSTGRES_LIVE"
                      ? "bg-emerald-500/10 hover:bg-emerald-500/20 border-emerald-500/35 text-emerald-300"
                      : dbSummary?.source === "SUPABASE_CLOUD"
                      ? "bg-sky-500/10 hover:bg-sky-500/20 border-sky-500/35 text-sky-300"
                      : "bg-slate-950 hover:bg-slate-800 border-slate-800 text-amber-300"
                  }`}
                  title="Ver detalles de conexión PokerTracker 4"
                >
                  <Database className="w-3 h-3" />
                  <span>
                    {dbSummary?.source === "POSTGRES_LIVE"
                      ? `PT4 Live · ${dbSummary.playerName}`
                      : dbSummary?.source === "SUPABASE_CLOUD"
                      ? `PT4 Cloud · ${dbSummary.playerName}`
                      : "Conectar PT4"}
                  </span>
                </button>

                {pt4Connected && onManualRefreshPt4 && (
                  <button
                    onClick={onManualRefreshPt4}
                    disabled={isRefreshingPt4}
                    title="Actualizar manos de PT4 ahora"
                    className="p-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-white transition-colors disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${isRefreshingPt4 ? "animate-spin text-emerald-400" : ""}`}
                    />
                  </button>
                )}
              </div>
            </div>

            {/* Franja Compacta del Reloj + Controles */}
            <div
              className={`rounded-xl px-4 py-3 border transition-colors flex flex-wrap items-center justify-between gap-3 ${
                liveSession.isRunning
                  ? "bg-emerald-950/20 border-emerald-500/30"
                  : "bg-slate-950/90 border-slate-800/90"
              }`}
            >
              <div className="flex flex-col">
                <div className="flex items-baseline font-mono font-bold tracking-tight tabular-nums leading-none">
                  <span className="text-3xl sm:text-4xl text-white">{clock.hours}</span>
                  <span className="text-xl sm:text-2xl text-slate-500 px-0.5">:</span>
                  <span
                    className={`text-3xl sm:text-4xl ${
                      liveSession.isRunning ? "text-emerald-400" : "text-slate-200"
                    }`}
                  >
                    {clock.minutes}
                  </span>
                  <span className="text-xl sm:text-2xl text-slate-500 px-0.5">:</span>
                  <span className="text-2xl sm:text-3xl text-slate-400">{clock.seconds}</span>
                </div>
                <span className="text-[11px] text-slate-400 mt-1">
                  {startedLabel
                    ? `Iniciada a las ${startedLabel} · se mantiene activa al cambiar de pestaña`
                    : pt4Connected
                    ? "Al iniciar, cuenta tus manos reales de PT4 automáticamente"
                    : "Inicia el reloj para medir tu ritmo y promedio de mesas"}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={onToggleTimer}
                  className={`px-4 py-2 rounded-xl font-semibold text-xs flex items-center gap-1.5 transition-all shadow-sm ${
                    liveSession.isRunning
                      ? "bg-amber-500/90 hover:bg-amber-500 text-slate-950"
                      : "bg-emerald-500 hover:bg-emerald-400 text-slate-950"
                  }`}
                >
                  {liveSession.isRunning ? (
                    <>
                      <Pause className="w-3.5 h-3.5 fill-current" />
                      <span>Pausar</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>{canSaveOrReset ? "Reanudar" : "Iniciar"}</span>
                    </>
                  )}
                </button>

                {canSaveOrReset && (
                  <button
                    onClick={openSaveDrawer}
                    className="px-3 py-2 rounded-xl bg-indigo-600/90 hover:bg-indigo-500 text-white font-semibold text-xs flex items-center gap-1.5 transition-colors"
                    title="Guardar esta sesión para analizar tu diferencial"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Guardar</span>
                  </button>
                )}

                {canSaveOrReset && (
                  <button
                    onClick={() => {
                      setIsSaveDrawerOpen(false);
                      onResetSession();
                    }}
                    title="Reiniciar reloj y manos de sesión"
                    className="p-2 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-400 hover:text-white border border-slate-700/80 transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Formulario inline compacto para Guardar Sesión */}
            {isSaveDrawerOpen && (
              <form
                onSubmit={confirmSaveSession}
                className="bg-slate-950 border border-indigo-500/40 rounded-xl p-3.5 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-indigo-300 flex items-center gap-1.5">
                    <Save className="w-3.5 h-3.5" />
                    Guardar sesión ({formatDurationShort(liveMetrics.elapsedSeconds)} ·{" "}
                    {liveMetrics.totalHands} manos · {liveMetrics.paceAvgTables || "—"} mesas prom.)
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsSaveDrawerOpen(false)}
                    className="text-slate-500 hover:text-white p-0.5"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="text-[10px] text-slate-400 block mb-1">
                      Resultado en BBs {liveSession.pt4Hands > 0 ? "(auto PT4)" : "(opcional)"}
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      value={saveBbInput}
                      onChange={(e) => setSaveBbInput(e.target.value)}
                      placeholder="Ej: +45 o -30"
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white font-mono focus:outline-none focus:border-indigo-500"
                    />
                  </div>

                  <div>
                    <label className="text-[10px] text-slate-400 block mb-1">Nivel de juego</label>
                    <div className="grid grid-cols-3 gap-1">
                      {(["A_GAME", "B_GAME", "C_GAME"] as SessionQuality[]).map((q) => (
                        <button
                          key={q}
                          type="button"
                          onClick={() => setSaveQuality(q)}
                          className={`py-1.5 rounded-lg text-[10px] font-semibold border transition-colors ${
                            saveQuality === q
                              ? q === "A_GAME"
                                ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/50"
                                : q === "B_GAME"
                                ? "bg-amber-500/20 text-amber-300 border-amber-500/50"
                                : "bg-rose-500/20 text-rose-300 border-rose-500/50"
                              : "bg-slate-900 text-slate-400 border-slate-800 hover:text-white"
                          }`}
                        >
                          {q.replace("_GAME", "")}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="text-[10px] text-slate-400 block mb-1">Nota breve</label>
                    <input
                      type="text"
                      value={saveNotes}
                      onChange={(e) => setSaveNotes(e.target.value)}
                      placeholder="Ej: 4 mesas foco total"
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setIsSaveDrawerOpen(false)}
                    className="px-3 py-1.5 rounded-lg text-xs text-slate-400 hover:text-white"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center gap-1.5"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Confirmar y Guardar</span>
                  </button>
                </div>
              </form>
            )}

            {/* 3 Métricas Reales en Vivo: Manos, Manos/Hora, Mesas Promedio */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {/* 1. Manos de Sesión */}
              <div className="bg-slate-950/90 border border-slate-800/90 rounded-xl p-3.5 flex flex-col justify-between space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span className="font-medium">Manos Sesión</span>
                  <button
                    type="button"
                    onClick={() => setShowManualAdjust((v) => !v)}
                    className="text-[10px] text-slate-500 hover:text-slate-300 transition-colors"
                    title="Ajuste manual de manos"
                  >
                    {pt4Connected ? "Auto ±" : "Manual ±"}
                  </button>
                </div>

                <div className="flex items-baseline gap-1.5">
                  <span className="text-2xl sm:text-3xl font-black font-mono text-white tabular-nums">
                    {liveMetrics.totalHands.toLocaleString()}
                  </span>
                  <span className="text-[11px] text-slate-400">manos</span>
                </div>

                {showManualAdjust || !pt4Connected ? (
                  <div className="flex items-center gap-1 pt-0.5">
                    {[-10, +10, +25].map((delta) => (
                      <button
                        key={delta}
                        type="button"
                        onClick={() => onAdjustManualHands(delta)}
                        className="flex-1 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-800 text-[10px] font-mono text-slate-300 hover:text-white transition-colors"
                      >
                        {delta > 0 ? `+${delta}` : delta}
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="text-[10px] text-slate-400 flex items-center justify-between">
                    <span>Hoy en PT4:</span>
                    <span className="font-mono text-slate-200">
                      {(dbSummary?.handsToday ?? 0).toLocaleString()}
                    </span>
                  </div>
                )}
              </div>

              {/* 2. Manos / Hora */}
              <div className="bg-slate-950/90 border border-slate-800/90 rounded-xl p-3.5 flex flex-col justify-between space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span className="flex items-center gap-1 font-medium">
                    <Zap className="w-3 h-3 text-amber-400" />
                    Manos / Hora
                  </span>
                  {liveMetrics.isCalibrating && (
                    <span className="text-[9px] text-amber-300">calibrando</span>
                  )}
                </div>

                <div className="flex items-baseline gap-1.5">
                  <span className="text-2xl sm:text-3xl font-black font-mono text-white tabular-nums">
                    {liveMetrics.handsPerHour > 0
                      ? liveMetrics.handsPerHour.toLocaleString()
                      : "—"}
                  </span>
                  <span className="text-[11px] font-semibold text-amber-400">h / hr</span>
                </div>

                <div className="text-[10px] text-slate-400 flex items-center justify-between">
                  {hphDeltaVsHist !== null ? (
                    <>
                      <span>vs tu media:</span>
                      <span
                        className={`font-mono font-semibold ${
                          hphDeltaVsHist >= 0 ? "text-emerald-400" : "text-amber-300"
                        }`}
                      >
                        {hphDeltaVsHist >= 0 ? `+${hphDeltaVsHist}` : hphDeltaVsHist} h/hr
                      </span>
                    </>
                  ) : pt4Connected ? (
                    <>
                      <span>Últ. hora PT4:</span>
                      <span className="font-mono text-slate-200">
                        {(dbSummary?.handsLastHour ?? 0).toLocaleString()}
                      </span>
                    </>
                  ) : (
                    <span>Calculado al trackear</span>
                  )}
                </div>
              </div>

              {/* 3. Mesas en Promedio */}
              <div className="bg-slate-950/90 border border-slate-800/90 rounded-xl p-3.5 flex flex-col justify-between space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span className="flex items-center gap-1 font-medium">
                    <Layers className="w-3 h-3 text-indigo-400" />
                    Mesas Promedio
                  </span>
                  <span className="text-[10px] text-slate-500">
                    {liveSession.handsPerTableHour}/m
                  </span>
                </div>

                <div className="flex items-baseline gap-1.5">
                  <span className="text-2xl sm:text-3xl font-black font-mono text-indigo-300 tabular-nums">
                    {liveMetrics.paceAvgTables > 0
                      ? liveMetrics.paceAvgTables.toFixed(1)
                      : "—"}
                  </span>
                  <span className="text-[11px] text-slate-400">mesas</span>
                </div>

                <div className="text-[10px] text-slate-400 flex items-center justify-between gap-1">
                  {pt4Connected &&
                  ((dbSummary?.activeTablesLive ?? 0) > 0 || liveMetrics.pt4AvgTables !== null) ? (
                    <>
                      <span>PT4 activas:</span>
                      <span className="font-mono text-sky-300">
                        {dbSummary?.activeTablesLive ?? 0}
                        {liveMetrics.pt4AvgTables !== null
                          ? ` (prom ${liveMetrics.pt4AvgTables.toFixed(1)})`
                          : ""}
                      </span>
                    </>
                  ) : tablesDeltaVsHist !== null ? (
                    <>
                      <span>vs tu media:</span>
                      <span className="font-mono text-indigo-300">
                        {tablesDeltaVsHist >= 0 ? `+${tablesDeltaVsHist}` : tablesDeltaVsHist} mesas
                      </span>
                    </>
                  ) : (
                    <span>Según ritmo de manos</span>
                  )}
                </div>
              </div>
            </div>

            {/* Franja de resultado real en vivo si PT4 ya trackeó manos en esta sesión */}
            {liveSession.pt4Hands > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-slate-950/70 border border-slate-800/80 text-xs">
                <span className="text-slate-400 text-[11px] flex items-center gap-1.5">
                  <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
                  Resultado de esta sesión (PT4):
                </span>
                <div className="flex items-center gap-3 font-mono text-[11px]">
                  <span
                    className={`font-bold ${
                      liveSession.pt4BbWon >= 0 ? "text-emerald-400" : "text-rose-400"
                    }`}
                  >
                    {liveSession.pt4BbWon >= 0 ? "+" : ""}
                    {liveSession.pt4BbWon.toFixed(1)} BB
                    {liveMetrics.bb100 !== null && (
                      <span className="text-slate-400 font-normal ml-1">
                        ({liveMetrics.bb100 >= 0 ? "+" : ""}
                        {liveMetrics.bb100} bb/100)
                      </span>
                    )}
                  </span>
                  <span className="text-slate-700">·</span>
                  <span className="text-sky-300">
                    EV: {liveSession.pt4EvBbWon >= 0 ? "+" : ""}
                    {liveSession.pt4EvBbWon.toFixed(1)} BB
                  </span>
                </div>
              </div>
            )}

            {/* Barra inferior de formato y calibración */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-800/70 text-[11px]">
              <div className="flex items-center gap-2">
                <span className="text-slate-400">Formato:</span>
                <div className="flex items-center gap-1 bg-slate-950 p-0.5 rounded-lg border border-slate-800">
                  <button
                    type="button"
                    onClick={() => onSetTableSpeed("REGULAR")}
                    className={`px-2.5 py-1 rounded-md text-[11px] transition-colors ${
                      liveSession.tableSpeed === "REGULAR"
                        ? "bg-slate-800 text-white font-semibold"
                        : "text-slate-400 hover:text-white"
                    }`}
                  >
                    Regular
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetTableSpeed("ZOOM")}
                    className={`px-2.5 py-1 rounded-md text-[11px] transition-colors ${
                      liveSession.tableSpeed === "ZOOM"
                        ? "bg-slate-800 text-white font-semibold"
                        : "text-slate-400 hover:text-white"
                    }`}
                  >
                    Fast-Fold
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowCalibration((v) => !v)}
                  className="text-slate-400 hover:text-slate-200 flex items-center gap-1 transition-colors"
                >
                  <SlidersHorizontal className="w-3 h-3" />
                  <span>Base: {liveSession.handsPerTableHour} h/h por mesa</span>
                </button>
              </div>
            </div>

            {showCalibration && (
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="text-[11px] text-slate-400 max-w-sm">
                  Ajusta cuántas manos/hora reparte <strong className="text-slate-200">1 mesa</strong> en tu sala para afinar el cálculo de mesas promedio.
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={30}
                    max={400}
                    step={5}
                    value={liveSession.handsPerTableHour}
                    onChange={(e) => onSetHandsPerTableHour(Number(e.target.value) || 80)}
                    className="w-20 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-xs font-mono text-white text-center focus:outline-none focus:border-indigo-500"
                  />
                  <span className="text-[11px] text-slate-400">h/h/mesa</span>
                </div>
              </div>
            )}
          </div>

          {/* Card de Diferencial por Cantidad de Manos y Mesas + Historial */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <BarChart2 className="w-4 h-4 text-indigo-400" />
                <h3 className="text-sm font-semibold text-white">
                  Diferencial por Mesas y Volumen
                </h3>
              </div>

              <div className="flex items-center gap-1 bg-slate-950 p-0.5 rounded-lg border border-slate-800 text-[11px]">
                <button
                  type="button"
                  onClick={() => setAnalyticsTab("DIFFERENTIAL")}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                    analyticsTab === "DIFFERENTIAL"
                      ? "bg-slate-800 text-white"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  Diferencial
                </button>
                <button
                  type="button"
                  onClick={() => setAnalyticsTab("HISTORY")}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors flex items-center gap-1 ${
                    analyticsTab === "HISTORY"
                      ? "bg-slate-800 text-white"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  <History className="w-3 h-3" />
                  <span>Historial ({sessionHistory.length})</span>
                </button>
              </div>
            </div>

            {analyticsTab === "DIFFERENTIAL" ? (
              <div className="space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setDiffMode("TABLES")}
                      className={`px-2.5 py-1 rounded-lg border transition-colors ${
                        diffMode === "TABLES"
                          ? "bg-indigo-500/15 text-indigo-300 border-indigo-500/40 font-semibold"
                          : "bg-slate-950 text-slate-400 border-slate-800 hover:text-white"
                      }`}
                    >
                      Por Mesas Promedio
                    </button>
                    <button
                      type="button"
                      onClick={() => setDiffMode("HANDS")}
                      className={`px-2.5 py-1 rounded-lg border transition-colors ${
                        diffMode === "HANDS"
                          ? "bg-indigo-500/15 text-indigo-300 border-indigo-500/40 font-semibold"
                          : "bg-slate-950 text-slate-400 border-slate-800 hover:text-white"
                      }`}
                    >
                      Por Cantidad de Manos
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowManualLogForm((v) => !v)}
                    className="text-[11px] text-slate-400 hover:text-indigo-300 transition-colors"
                  >
                    + Cargar sesión manual
                  </button>
                </div>

                {showManualLogForm && (
                  <form
                    onSubmit={handleSubmitManualLog}
                    className="bg-slate-950 border border-slate-800 rounded-xl p-3 space-y-2.5"
                  >
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <div>
                        <label className="text-[10px] text-slate-400 block mb-1">Duración (min)</label>
                        <input
                          type="number"
                          min={5}
                          value={manualMinutes}
                          onChange={(e) => setManualMinutes(e.target.value)}
                          className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-xs text-white font-mono"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-400 block mb-1">Manos jugadas</label>
                        <input
                          type="number"
                          min={1}
                          value={manualHands}
                          onChange={(e) => setManualHands(e.target.value)}
                          className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-xs text-white font-mono"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-400 block mb-1">Balance (BB)</label>
                        <input
                          type="number"
                          step="0.1"
                          value={manualBb}
                          onChange={(e) => setManualBb(e.target.value)}
                          placeholder="+40 / -25"
                          className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-xs text-white font-mono"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-400 block mb-1">Juego</label>
                        <select
                          value={manualQuality}
                          onChange={(e) => setManualQuality(e.target.value as SessionQuality)}
                          className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-xs text-white"
                        >
                          <option value="A_GAME">A-Game</option>
                          <option value="B_GAME">B-Game</option>
                          <option value="C_GAME">C-Game</option>
                        </select>
                      </div>
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowManualLogForm(false)}
                        className="text-[11px] text-slate-400 hover:text-white px-2 py-1"
                      >
                        Cancelar
                      </button>
                      <button
                        type="submit"
                        className="px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-semibold"
                      >
                        Agregar al análisis
                      </button>
                    </div>
                  </form>
                )}

                {differentialBuckets.length === 0 ? (
                  <div className="bg-slate-950/60 border border-dashed border-slate-800 rounded-xl p-5 text-center space-y-1.5">
                    <p className="text-xs text-slate-300 font-medium">
                      Aún no hay sesiones guardadas para comparar
                    </p>
                    <p className="text-[11px] text-slate-400 max-w-md mx-auto leading-relaxed">
                      Cuando termines tu sesión, presiona <strong className="text-indigo-300">Guardar</strong> en el reloj. Aquí verás tu rendimiento (BB/100 y EV BB/100) agrupado por mesas promedio y volumen de manos para detectar dónde juegas mejor.
                    </p>
                  </div>
                ) : (
                  <>
                    {differentialInsight && (
                      <div className="bg-indigo-500/10 border border-indigo-500/30 rounded-xl px-3.5 py-2.5 flex items-start gap-2 text-xs">
                        <Sparkles className="w-4 h-4 text-indigo-300 shrink-0 mt-0.5" />
                        <p className="text-slate-200 leading-relaxed">
                          Diferencial de{" "}
                          <strong className="text-emerald-300 font-mono">
                            +{differentialInsight.diff} bb/100
                          </strong>
                          : rindes mejor en{" "}
                          <strong className="text-white">{differentialInsight.best.label}</strong> (
                          <span className="font-mono text-emerald-300">
                            {(differentialInsight.best.bb100 ?? 0) >= 0 ? "+" : ""}
                            {differentialInsight.best.bb100} bb/100
                          </span>
                          ) frente a{" "}
                          <strong className="text-white">{differentialInsight.worst.label}</strong> (
                          <span className="font-mono text-rose-300">
                            {(differentialInsight.worst.bb100 ?? 0) >= 0 ? "+" : ""}
                            {differentialInsight.worst.bb100} bb/100
                          </span>
                          ).
                        </p>
                      </div>
                    )}

                    <div className="space-y-2">
                      {differentialBuckets.map((b) => (
                        <div
                          key={b.id}
                          className="bg-slate-950/90 border border-slate-800 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3"
                        >
                          <div className="min-w-[130px]">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-semibold text-white">{b.label}</span>
                              <span className="text-[10px] text-slate-400 font-mono">
                                {b.sessionsCount} {b.sessionsCount === 1 ? "sesión" : "sesiones"}
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                              {b.totalHands.toLocaleString()} manos · {b.avgHandsPerHour} h/hr ·{" "}
                              {b.avgTables} mesas prom.
                            </div>
                          </div>

                          <div className="flex items-center gap-4 font-mono text-xs">
                            <div className="text-right">
                              <span className="text-[10px] text-slate-500 block font-sans">
                                Winrate
                              </span>
                              {b.bb100 !== null ? (
                                <span
                                  className={`font-bold ${
                                    b.bb100 >= 0 ? "text-emerald-400" : "text-rose-400"
                                  }`}
                                >
                                  {b.bb100 >= 0 ? "+" : ""}
                                  {b.bb100} bb/100
                                </span>
                              ) : (
                                <span className="text-slate-500">sin BB</span>
                              )}
                            </div>

                            {b.evBb100 !== null && (
                              <div className="text-right">
                                <span className="text-[10px] text-slate-500 block font-sans">
                                  EV
                                </span>
                                <span className="text-sky-300 font-semibold">
                                  {b.evBb100 >= 0 ? "+" : ""}
                                  {b.evBb100}
                                </span>
                              </div>
                            )}

                            {b.aGamePct !== null && (
                              <div className="text-right">
                                <span className="text-[10px] text-slate-500 block font-sans">
                                  A-Game
                                </span>
                                <span className="text-slate-200">{b.aGamePct}%</span>
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            ) : (
              /* Historial de Sesiones Guardadas */
              <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
                {sessionHistory.length === 0 ? (
                  <p className="text-xs text-slate-500 text-center py-6">
                    Todavía no guardaste ninguna sesión.
                  </p>
                ) : (
                  sessionHistory.map((rec) => {
                    const dateStr = new Date(rec.endedAtIso).toLocaleDateString("es-ES", {
                      day: "2-digit",
                      month: "short",
                      hour: "2-digit",
                      minute: "2-digit",
                    });
                    return (
                      <div
                        key={rec.id}
                        className="bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span className="text-slate-300 font-medium">{dateStr}</span>
                            <span className="text-slate-600">·</span>
                            <span className="text-slate-400 font-mono text-[11px]">
                              {formatDurationShort(rec.durationSeconds)}
                            </span>
                            {rec.gameQuality && (
                              <span
                                className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                                  rec.gameQuality === "A_GAME"
                                    ? "bg-emerald-500/20 text-emerald-300"
                                    : rec.gameQuality === "B_GAME"
                                    ? "bg-amber-500/20 text-amber-300"
                                    : "bg-rose-500/20 text-rose-300"
                                }`}
                              >
                                {rec.gameQuality.replace("_", " ")}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-400 font-mono">
                            {rec.hands.toLocaleString()} manos ·{" "}
                            <span className="text-amber-300">{rec.handsPerHour} h/hr</span> ·{" "}
                            <span className="text-indigo-300">{rec.avgTables} mesas prom.</span>
                            {rec.pt4AvgTables !== null && (
                              <span className="text-slate-500">
                                {" "}
                                (PT4: {rec.pt4AvgTables})
                              </span>
                            )}
                          </div>
                          {rec.notes && (
                            <p className="text-[11px] text-slate-400 italic">{rec.notes}</p>
                          )}
                        </div>

                        <div className="flex items-center gap-2.5">
                          {rec.bbWon !== null && (
                            <div className="text-right font-mono">
                              <span
                                className={`font-bold block ${
                                  rec.bbWon >= 0 ? "text-emerald-400" : "text-rose-400"
                                }`}
                              >
                                {rec.bbWon >= 0 ? "+" : ""}
                                {rec.bbWon} BB
                              </span>
                              {rec.bb100 !== null && (
                                <span className="text-[10px] text-slate-400">
                                  {rec.bb100 >= 0 ? "+" : ""}
                                  {rec.bb100} bb/100
                                </span>
                              )}
                            </div>
                          )}
                          <button
                            type="button"
                            onClick={() => onDeleteSession(rec.id)}
                            className="p-1 text-slate-500 hover:text-rose-400 transition-colors"
                            title="Eliminar sesión"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        </div>

        {/* Columna Derecha: Checklist de Warm-up 100% Editable (5 cols) */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 space-y-4">
            {/* Encabezado del Checklist */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <Flame className="w-4 h-4 text-amber-400" />
                <h2 className="text-sm font-bold text-white">Warm-up Pre-sesión</h2>
                <span className="text-[11px] text-slate-400 font-mono">
                  ({completedCount}/{totalCount})
                </span>
              </div>

              <div className="flex items-center gap-2.5 text-[11px]">
                <button
                  onClick={uncheckAll}
                  className="text-slate-400 hover:text-white transition-colors"
                >
                  Desmarcar
                </button>
                <span className="text-slate-700">·</span>
                <button
                  onClick={restoreDefaults}
                  className="text-slate-400 hover:text-slate-300 transition-colors flex items-center gap-1"
                  title="Restaurar lista base recomendada"
                >
                  <RotateCw className="w-3 h-3" /> Base
                </button>
              </div>
            </div>

            {/* Barra de progreso */}
            <div className="w-full bg-slate-950 h-1.5 rounded-full overflow-hidden border border-slate-800">
              <div
                className={`h-full transition-all duration-300 ${
                  completedCount === totalCount ? "bg-emerald-500" : "bg-amber-500"
                }`}
                style={{
                  width: `${totalCount > 0 ? (completedCount / totalCount) * 100 : 0}%`,
                }}
              />
            </div>

            {/* Lista de Ítems Editables */}
            <div className="space-y-2">
              {items.map((item) => {
                const isEditing = editingId === item.id;

                return (
                  <div
                    key={item.id}
                    className={`group flex items-start gap-2.5 p-3 rounded-xl border transition-all ${
                      item.completed
                        ? "bg-slate-950/40 border-slate-800/50"
                        : "bg-slate-950/90 border-slate-800 hover:border-slate-700"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => toggleItem(item.id)}
                      className="mt-0.5 shrink-0 text-slate-400 hover:text-emerald-400 transition-colors"
                    >
                      {item.completed ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                      ) : (
                        <Circle className="w-4 h-4 text-slate-600 hover:text-slate-400" />
                      )}
                    </button>

                    {isEditing ? (
                      <div className="flex-1 flex items-center gap-1.5">
                        <input
                          type="text"
                          autoFocus
                          value={editingText}
                          onChange={(e) => setEditingText(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") saveEditing();
                            if (e.key === "Escape") cancelEditing();
                          }}
                          className="flex-1 bg-slate-900 border border-indigo-500 rounded px-2 py-1 text-xs text-white focus:outline-none"
                        />
                        <button
                          onClick={saveEditing}
                          className="p-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white"
                          title="Guardar"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={cancelEditing}
                          className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-400"
                          title="Cancelar"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <div
                        onClick={() => toggleItem(item.id)}
                        className="flex-1 cursor-pointer min-w-0"
                      >
                        <p
                          className={`text-xs leading-relaxed ${
                            item.completed ? "line-through text-slate-400" : "text-slate-200"
                          }`}
                        >
                          {item.label}
                        </p>
                      </div>
                    )}

                    {!isEditing && (
                      <div className="flex items-center gap-0.5 opacity-60 group-hover:opacity-100 transition-opacity">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            startEditing(item);
                          }}
                          className="p-1 text-slate-400 hover:text-indigo-400 transition-colors rounded hover:bg-slate-900"
                          title="Editar texto"
                        >
                          <Edit2 className="w-3 h-3" />
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteItem(item.id);
                          }}
                          className="p-1 text-slate-400 hover:text-rose-400 transition-colors rounded hover:bg-slate-900"
                          title="Eliminar ítem"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Input para agregar nuevo ítem */}
            <div className="pt-3 border-t border-slate-800 flex items-center gap-2">
              <input
                type="text"
                value={newItemText}
                onChange={(e) => setNewItemText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") addItem();
                }}
                placeholder="+ Nuevo punto para tu rutina..."
                className="flex-1 bg-slate-950 border border-slate-800 focus:border-slate-600 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-400 focus:outline-none transition-colors"
              />
              <button
                onClick={addItem}
                disabled={!newItemText.trim()}
                className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs font-medium text-white flex items-center gap-1 transition-all shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Agregar</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
