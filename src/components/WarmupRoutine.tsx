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
  Square,
  Coffee,
  RefreshCw,
  BarChart2,
  History,
  TrendingUp,
  Sparkles,
  Eye,
  EyeOff,
} from "lucide-react";
import { Pt4DatabaseSummary } from "@/data/pt4Analytics";
import {
  ActiveSessionState,
  DEFAULT_WARMUP_ITEMS,
  LiveSessionMetrics,
  PendingCooldownSession,
  SavedSessionRecord,
  SessionQuality,
  WarmupChecklistItem,
  WarmupSnapshot,
  WarmupStatus,
  computeDifferentialBuckets,
  computeWarmupSnapshot,
  formatClock,
  formatDurationShort,
  isLivePt4Source,
} from "@/lib/sessionTracker";

const HIDE_WINRATE_STORAGE_KEY = "ist-coach-hide-session-winrate-v1";

interface WarmupRoutineProps {
  dbSummary?: Pt4DatabaseSummary;
  onOpenDbModal?: () => void;
  liveSession: ActiveSessionState;
  liveMetrics: LiveSessionMetrics;
  sessionHistory: SavedSessionRecord[];
  pendingCooldown: PendingCooldownSession | null;
  warmupItems: WarmupChecklistItem[];
  onUpdateWarmupItems: (items: WarmupChecklistItem[]) => void;
  onToggleTimer: () => void;
  onFinishSession: () => void;
  onGoToCooldown: () => void;
  onResetSession: () => void;
  onSetCurrentTables: (tables: number) => void;
  onUseAutoPt4Tables: () => void;
  onResetTableAverage?: () => void;
  onAdjustManualHands: (delta: number) => void;
  onAdjustManualBb?: (delta: number) => void;
  onSetManualBb?: (targetTotalBb: number) => void;
  onAddManualSession: (record: SavedSessionRecord) => void;
  onUpdateSession?: (
    id: string,
    patch: { avgTables?: number; bbWon?: number | null; durationMinutes?: number }
  ) => void;
  onDeleteSession: (id: string) => void;
  onManualRefreshPt4?: () => void;
  isRefreshingPt4?: boolean;
  onOpenPt4Recovery?: () => void;
}

export default function WarmupRoutine({
  dbSummary,
  onOpenDbModal,
  liveSession,
  liveMetrics,
  sessionHistory,
  pendingCooldown,
  warmupItems,
  onUpdateWarmupItems,
  onToggleTimer,
  onFinishSession,
  onGoToCooldown,
  onResetSession,
  onSetCurrentTables,
  onUseAutoPt4Tables,
  onResetTableAverage,
  onAdjustManualHands,
  onAdjustManualBb,
  onSetManualBb,
  onAddManualSession,
  onUpdateSession,
  onDeleteSession,
  onManualRefreshPt4,
  isRefreshingPt4 = false,
  onOpenPt4Recovery,
}: WarmupRoutineProps) {
  // Checklist (estado sincronizado con la sesión desde IstAppShell)
  const items = warmupItems;
  const [newItemText, setNewItemText] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState("");

  // Ajuste manual opcional de manos y BB + visibilidad tipo contraseña del winrate
  const [showManualAdjust, setShowManualAdjust] = useState(false);
  const [showManualBbAdjust, setShowManualBbAdjust] = useState(false);
  const [manualBbDraft, setManualBbDraft] = useState("");
  const [hideWinrate, setHideWinrate] = useState(false);

  // Panel de Diferencial e Historial
  const [analyticsTab, setAnalyticsTab] = useState<"DIFFERENTIAL" | "HISTORY">("DIFFERENTIAL");
  const [diffMode, setDiffMode] = useState<"TABLES" | "HANDS" | "WARMUP">("TABLES");
  const [showManualLogForm, setShowManualLogForm] = useState(false);
  const [manualMinutes, setManualMinutes] = useState<string>("60");
  const [manualHands, setManualHands] = useState<string>("320");
  const [manualAvgTables, setManualAvgTables] = useState<string>("4.5");
  const [manualBb, setManualBb] = useState<string>("");
  const [manualQuality, setManualQuality] = useState<SessionQuality>("A_GAME");
  const [manualWarmupStatus, setManualWarmupStatus] = useState<WarmupStatus>("COMPLETED");

  // Edición inline de una sesión del historial (duración, mesas simultáneas o BB)
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [editSessionMinutes, setEditSessionMinutes] = useState<string>("");
  const [editSessionTables, setEditSessionTables] = useState<string>("");
  const [editSessionBb, setEditSessionBb] = useState<string>("");

  const pt4Connected = isLivePt4Source(dbSummary?.source);

  // Cargar preferencia de ocultar winrate de localStorage
  useEffect(() => {
    try {
      const savedHide = localStorage.getItem(HIDE_WINRATE_STORAGE_KEY);
      if (savedHide === "1") {
        setHideWinrate(true);
      }
    } catch {
      // Ignorar errores de parsing
    }
  }, []);

  function toggleHideWinrate() {
    setHideWinrate((prev) => {
      const next = !prev;
      if (next) setShowManualBbAdjust(false);
      try {
        localStorage.setItem(HIDE_WINRATE_STORAGE_KEY, next ? "1" : "0");
      } catch {
        // Ignorar
      }
      return next;
    });
  }

  function handleApplyManualBbDraft(e: React.FormEvent) {
    e.preventDefault();
    if (!onSetManualBb) return;
    const parsed = Number(manualBbDraft.replace(",", "."));
    if (Number.isNaN(parsed)) return;
    onSetManualBb(parsed);
    setManualBbDraft("");
  }

  function saveItems(newItems: WarmupChecklistItem[]) {
    onUpdateWarmupItems(newItems);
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

  function startEditing(item: WarmupChecklistItem) {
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
      saveItems(DEFAULT_WARMUP_ITEMS);
    }
  }

  function handleSubmitManualLog(e: React.FormEvent) {
    e.preventDefault();
    const mins = Math.max(5, Number(manualMinutes) || 0);
    const hands = Math.max(1, Number(manualHands) || 0);
    const avgTables = Math.max(
      0.5,
      Number(manualAvgTables.replace(",", ".")) || 1
    );
    const durationSeconds = mins * 60;
    const handsPerHour = Math.round(hands / (durationSeconds / 3600));
    const parsedBb = manualBb.trim() === "" ? null : Number(manualBb.replace(",", "."));
    const validBb = parsedBb !== null && !Number.isNaN(parsedBb) ? parsedBb : null;
    const now = Date.now();
    const totalWarmup = items.length;
    const manualWarmup: WarmupSnapshot = {
      status: manualWarmupStatus,
      completedCount:
        manualWarmupStatus === "COMPLETED"
          ? totalWarmup
          : manualWarmupStatus === "PARTIAL"
          ? Math.max(1, Math.floor(totalWarmup / 2))
          : 0,
      totalCount: totalWarmup,
    };

    onAddManualSession({
      id: `sess-manual-${now}`,
      startedAtIso: new Date(now - durationSeconds * 1000).toISOString(),
      endedAtIso: new Date(now).toISOString(),
      durationSeconds,
      hands,
      handsPerHour,
      avgTables: Number(avgTables.toFixed(1)),
      bbWon: validBb,
      evBbWon: null,
      bb100: validBb !== null ? Number(((validBb / hands) * 100).toFixed(1)) : null,
      evBb100: null,
      netWonUsd: null,
      source: "MANUAL",
      gameQuality: manualQuality,
      warmup: manualWarmup,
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

  // Insight automático comparando el mejor vs peor bucket (prioriza EV bb/100 si hay datos)
  const differentialInsight = useMemo(() => {
    const withEv = differentialBuckets.filter((b) => b.evBb100 !== null);
    if (withEv.length >= 2) {
      const sorted = [...withEv].sort((a, b) => (b.evBb100 ?? 0) - (a.evBb100 ?? 0));
      const best = sorted[0];
      const worst = sorted[sorted.length - 1];
      const diff = Number(((best.evBb100 ?? 0) - (worst.evBb100 ?? 0)).toFixed(1));
      return {
        metricLabel: "EV bb/100",
        best,
        worst,
        bestVal: best.evBb100 ?? 0,
        worstVal: worst.evBb100 ?? 0,
        diff,
      };
    }
    const withBb = differentialBuckets.filter((b) => b.bb100 !== null);
    if (withBb.length < 2) return null;
    const sorted = [...withBb].sort((a, b) => (b.bb100 ?? 0) - (a.bb100 ?? 0));
    const best = sorted[0];
    const worst = sorted[sorted.length - 1];
    const diff = Number(((best.bb100 ?? 0) - (worst.bb100 ?? 0)).toFixed(1));
    return {
      metricLabel: "bb/100",
      best,
      worst,
      bestVal: best.bb100 ?? 0,
      worstVal: worst.bb100 ?? 0,
      diff,
    };
  }, [differentialBuckets]);

  // Resumen global del historial de sesiones (para mostrar bb/100 agregado)
  const historySummary = useMemo(() => {
    if (sessionHistory.length === 0) return null;
    let totalHands = 0;
    let handsWithBb = 0;
    let totalBbWon = 0;
    for (const s of sessionHistory) {
      totalHands += s.hands;
      if (typeof s.bbWon === "number" && s.hands > 0) {
        handsWithBb += s.hands;
        totalBbWon += s.bbWon;
      }
    }
    const overallBb100 =
      handsWithBb > 0 ? Number(((totalBbWon / handsWithBb) * 100).toFixed(1)) : null;
    return {
      totalHands,
      handsWithBb,
      totalBbWon: Number(totalBbWon.toFixed(1)),
      overallBb100,
    };
  }, [sessionHistory]);

  const liveWarmup = computeWarmupSnapshot(items);
  const completedCount = liveWarmup.completedCount;
  const totalCount = liveWarmup.totalCount;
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

  const isReadingPt4TablesAuto = pt4Connected && !liveSession.manualTableOverride;

  // Detectar si el sincronizador PT4 -> Nube está detenido mientras el reloj corre
  const cloudSyncStaleMinutes = useMemo(() => {
    if (dbSummary?.source !== "SUPABASE_CLOUD" || !dbSummary.syncedAt) return null;
    const syncedMs = new Date(dbSummary.syncedAt).getTime();
    if (Number.isNaN(syncedMs)) return null;
    const diffMin = Math.floor((Date.now() - syncedMs) / 60000);
    return diffMin >= 2 ? diffMin : null;
  }, [dbSummary?.source, dbSummary?.syncedAt, liveMetrics.elapsedSeconds]);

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

                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-medium border flex items-center gap-1 ${
                    liveWarmup.status === "COMPLETED"
                      ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                      : liveWarmup.status === "PARTIAL"
                      ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
                      : "bg-slate-900 text-slate-400 border-slate-700/80"
                  }`}
                  title="El estado del warm-up se guarda con esta sesión y se reinicia al terminarla"
                >
                  <Flame className="w-2.5 h-2.5" />
                  <span>
                    {liveWarmup.status === "COMPLETED"
                      ? `Warm-up OK (${completedCount}/${totalCount})`
                      : liveWarmup.status === "PARTIAL"
                      ? `Warm-up ${completedCount}/${totalCount}`
                      : `Sin warm-up (0/${totalCount})`}
                  </span>
                </span>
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
                    title="Actualizar manos y mesas de PT4 ahora"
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
                    ? `Iniciada a las ${startedLabel} · sigue corriendo si cambias de pestaña`
                    : pt4Connected
                    ? "Al iniciar, trackea tus manos y mesas abiertas desde PT4"
                    : "Inicia el reloj para trackear tu ritmo y promedio de mesas"}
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
                    onClick={onFinishSession}
                    className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs flex items-center gap-1.5 transition-colors shadow-sm"
                    title="Terminar sesión y habilitar Cool-down vinculado"
                  >
                    <Square className="w-3 h-3 fill-current" />
                    <span>Terminar Sesión</span>
                  </button>
                )}

                {canSaveOrReset && (
                  <button
                    onClick={() => {
                      if (
                        liveMetrics.elapsedSeconds < 15 &&
                        liveMetrics.totalHands === 0
                      ) {
                        onResetSession();
                        return;
                      }
                      if (
                        window.confirm(
                          "¿Seguro que querés descartar el reloj actual sin guardar la sesión?"
                        )
                      ) {
                        onResetSession();
                      }
                    }}
                    title="Descartar y reiniciar reloj sin ir a Cool-down"
                    className="p-2 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-400 hover:text-white border border-slate-700/80 transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Aviso visible si el reloj corre hace +3 min sin recibir manos y el sync nube está viejo */}
            {liveSession.isRunning &&
              liveMetrics.elapsedSeconds >= 180 &&
              liveMetrics.totalHands === 0 &&
              cloudSyncStaleMinutes !== null &&
              cloudSyncStaleMinutes >= 3 && (
                <div className="bg-amber-500/10 border border-amber-500/40 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-200">
                  <span>
                    ⚠️ <strong className="text-amber-300">Sin manos nuevas desde PT4 Cloud (últ. sync hace {cloudSyncStaleMinutes} min).</strong>{" "}
                    Si ya estás jugando, abrí{" "}
                    <code className="text-white">Sincronizar-Nube-PT4.bat</code> en tu PC para que suban en vivo.
                  </span>
                </div>
              )}

            {/* Aviso si hay una sesión terminada pendiente de completar su Cool-down */}
            {pendingCooldown && (
              <div className="bg-indigo-500/10 border border-indigo-500/35 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-indigo-200">
                  <Coffee className="w-4 h-4 text-indigo-400 shrink-0" />
                  <span>
                    Tienes una sesión terminada ({formatDurationShort(pendingCooldown.durationSeconds)} ·{" "}
                    {pendingCooldown.hands} manos · {pendingCooldown.avgTables} mesas) pendiente de{" "}
                    <strong className="text-white">Cool-down</strong>.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onGoToCooldown}
                  className="px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-semibold transition-colors shrink-0"
                >
                  Completar Cool-down
                </button>
              </div>
            )}

            {/* 4 Métricas Reales en Vivo: Manos, Manos/Hora, Mesas Promedio y Winrate Sesión (ocultable) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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

              {/* 2. Winrate de Sesión (bb/100) — Ocultable cual contraseña */}
              <div className="bg-slate-950/90 border border-slate-800/90 rounded-xl p-3.5 flex flex-col justify-between space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                  <span className="flex items-center gap-1 font-medium">
                    <TrendingUp
                      className={`w-3 h-3 ${
                        hideWinrate
                          ? "text-slate-500"
                          : liveMetrics.bb100 !== null && liveMetrics.bb100 < 0
                          ? "text-rose-400"
                          : "text-emerald-400"
                      }`}
                    />
                    Winrate Sesión
                  </span>

                  <div className="flex items-center gap-1.5">
                    {!hideWinrate && (onAdjustManualBb || onSetManualBb) && (
                      <button
                        type="button"
                        onClick={() => setShowManualBbAdjust((v) => !v)}
                        className="text-[10px] text-slate-500 hover:text-slate-300 transition-colors"
                        title="Ajustar BB manualmente"
                      >
                        {pt4Connected ? "Auto ±" : "Manual ±"}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={toggleHideWinrate}
                      title={
                        hideWinrate
                          ? "Mostrar winrate de la sesión"
                          : "Ocultar winrate como contraseña"
                      }
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-medium transition-colors ${
                        hideWinrate
                          ? "bg-slate-800/90 border-slate-700 text-slate-200 hover:bg-slate-700"
                          : "bg-slate-900 border-slate-800 text-slate-400 hover:text-white hover:border-slate-700"
                      }`}
                    >
                      {hideWinrate ? (
                        <>
                          <Eye className="w-3 h-3" />
                          <span>Ver</span>
                        </>
                      ) : (
                        <>
                          <EyeOff className="w-3 h-3" />
                          <span>Ocultar</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {hideWinrate ? (
                  <>
                    <div className="flex items-baseline gap-1.5 select-none">
                      <span
                        aria-label="Winrate oculto"
                        className="text-2xl sm:text-3xl font-black font-mono text-slate-400 tracking-widest tabular-nums"
                      >
                        ••••••
                      </span>
                      <span className="text-[11px] font-semibold text-slate-500">bb/100</span>
                    </div>
                    <div className="text-[10px] text-slate-500 flex items-center justify-between font-mono select-none">
                      <span>Balance: •••• BB</span>
                      <span>EV: ••••</span>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex items-baseline gap-1.5">
                      <span
                        className={`text-2xl sm:text-3xl font-black font-mono tabular-nums ${
                          liveMetrics.bb100 === null
                            ? "text-slate-300"
                            : liveMetrics.bb100 >= 0
                            ? "text-emerald-400"
                            : "text-rose-400"
                        }`}
                      >
                        {liveMetrics.bb100 !== null
                          ? `${liveMetrics.bb100 >= 0 ? "+" : ""}${liveMetrics.bb100.toFixed(1)}`
                          : "—"}
                      </span>
                      <span className="text-[11px] font-semibold text-slate-400">bb/100</span>
                    </div>

                    {showManualBbAdjust && onAdjustManualBb ? (
                      <div className="space-y-1.5 pt-0.5">
                        <div className="flex items-center gap-1">
                          {[-50, -10, +10, +50].map((delta) => (
                            <button
                              key={delta}
                              type="button"
                              onClick={() => onAdjustManualBb(delta)}
                              className="flex-1 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-800 text-[10px] font-mono text-slate-300 hover:text-white transition-colors"
                            >
                              {delta > 0 ? `+${delta}` : delta}
                            </button>
                          ))}
                        </div>
                        {onSetManualBb && (
                          <form onSubmit={handleApplyManualBbDraft} className="flex items-center gap-1">
                            <input
                              type="number"
                              step="0.1"
                              value={manualBbDraft}
                              onChange={(e) => setManualBbDraft(e.target.value)}
                              placeholder={`BB actual (${liveMetrics.totalBbWon})`}
                              className="flex-1 min-w-0 bg-slate-900 border border-slate-700 rounded px-2 py-0.5 text-[10px] font-mono text-white focus:outline-none focus:border-indigo-500"
                            />
                            <button
                              type="submit"
                              className="px-2 py-0.5 rounded bg-indigo-600 hover:bg-indigo-500 text-[10px] font-semibold text-white"
                            >
                              OK
                            </button>
                          </form>
                        )}
                      </div>
                    ) : (
                      <div className="text-[10px] text-slate-400 flex items-center justify-between gap-2 font-mono">
                        {liveMetrics.hasWinrateData ? (
                          <>
                            <span
                              className={`font-semibold ${
                                liveMetrics.totalBbWon >= 0 ? "text-emerald-400" : "text-rose-400"
                              }`}
                            >
                              {liveMetrics.totalBbWon >= 0 ? "+" : ""}
                              {liveMetrics.totalBbWon.toFixed(1)} BB
                            </span>
                            {liveMetrics.evBb100 !== null ? (
                              <span className="text-sky-300">
                                EV {liveMetrics.evBb100 >= 0 ? "+" : ""}
                                {liveMetrics.evBb100.toFixed(1)} bb/100
                              </span>
                            ) : (
                              <span className="text-slate-500 font-sans">Manual</span>
                            )}
                          </>
                        ) : (
                          <span className="font-sans text-slate-500">
                            {pt4Connected
                              ? "Se calcula automáticamente con PT4"
                              : "Tocá «Manual ±» para cargar BB"}
                          </span>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* 3. Manos / Hora */}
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
                  {liveMetrics.handsPerTableHour !== null ? (
                    <>
                      <span>Por mesa:</span>
                      <span className="font-mono text-slate-200">
                        ~{liveMetrics.handsPerTableHour} h/h
                      </span>
                    </>
                  ) : hphDeltaVsHist !== null ? (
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

              {/* 4. Mesas Simultáneas Promedio */}
              <div className="bg-slate-950/90 border border-slate-800/90 rounded-xl p-3.5 flex flex-col justify-between space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span className="flex items-center gap-1 font-medium">
                    <Layers className="w-3 h-3 text-indigo-400" />
                    Mesas Simultáneas
                  </span>
                  <span
                    className={`text-[10px] font-mono ${
                      liveSession.currentTables > 0 ? "text-sky-300" : "text-slate-500"
                    }`}
                  >
                    Ahora: {liveSession.currentTables}
                  </span>
                </div>

                <div className="flex items-baseline gap-1.5">
                  <span className="text-2xl sm:text-3xl font-black font-mono text-indigo-300 tabular-nums">
                    {liveMetrics.avgTables > 0 ? liveMetrics.avgTables.toFixed(1) : "—"}
                  </span>
                  <span className="text-[11px] text-slate-400">mesas prom.</span>
                </div>

                <div className="text-[10px] text-slate-400 flex items-center justify-between gap-2">
                  {liveMetrics.avgTables > 0 ? (
                    <span>Promedio simultáneo de esta sesión</span>
                  ) : isReadingPt4TablesAuto ? (
                    <span>Detectando mesas simultáneas en PT4</span>
                  ) : (
                    <span>Promedio de mesas abiertas al mismo tiempo</span>
                  )}
                  {onResetTableAverage && liveMetrics.trackedTableSeconds > 0 && (
                    <button
                      type="button"
                      onClick={onResetTableAverage}
                      className="text-[10px] text-slate-500 hover:text-amber-300 transition-colors shrink-0"
                      title="Reiniciar solo el promedio de mesas de esta sesión sin perder el reloj ni las manos"
                    >
                      Reset prom.
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Barra inferior: Mesas abiertas en este momento (Auto PT4 o ajuste rápido) */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/70 text-[11px]">
              <div className="flex items-center gap-2">
                <span className="text-slate-400">Mesas simultáneas ahora:</span>
                <div className="flex items-center gap-1 bg-slate-950 px-1.5 py-0.5 rounded-lg border border-slate-800">
                  <button
                    type="button"
                    onClick={() => onSetCurrentTables(liveSession.currentTables - 1)}
                    className="w-5 h-5 rounded bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white font-bold flex items-center justify-center transition-colors"
                    title="Restar 1 mesa abierta"
                  >
                    -
                  </button>
                  <span className="w-6 text-center font-mono font-bold text-white">
                    {liveSession.currentTables}
                  </span>
                  <button
                    type="button"
                    onClick={() => onSetCurrentTables(liveSession.currentTables + 1)}
                    className="w-5 h-5 rounded bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white font-bold flex items-center justify-center transition-colors"
                    title="Sumar 1 mesa abierta"
                  >
                    +
                  </button>
                </div>

                {isReadingPt4TablesAuto ? (
                  <span className="px-2 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-[10px] font-medium">
                    Auto PT4
                  </span>
                ) : pt4Connected ? (
                  <button
                    type="button"
                    onClick={onUseAutoPt4Tables}
                    className="px-2 py-0.5 rounded-md bg-slate-800 hover:bg-slate-700 text-sky-300 text-[10px] font-medium transition-colors"
                    title="Volver a leer mesas automáticamente desde PT4"
                  >
                    Manual · Volver a Auto PT4
                  </button>
                ) : (
                  <span className="text-[10px] text-slate-500">
                    Ajusta cuando abras o cierres mesas
                  </span>
                )}
              </div>

              {onOpenPt4Recovery && (
                <button
                  type="button"
                  onClick={onOpenPt4Recovery}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-950 hover:bg-slate-800 border border-emerald-500/30 text-[11px] font-medium text-emerald-300 hover:text-emerald-200 transition-colors"
                  title="Detectar sesiones jugadas en PokerTracker 4 cuando olvidaste iniciar el reloj"
                >
                  <Database className="w-3 h-3" />
                  <span>¿Olvidaste el reloj? Recuperar de PT4</span>
                </button>
              )}
            </div>
          </div>

          {/* Card de Diferencial por Cantidad de Manos y Mesas + Historial */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <BarChart2 className="w-4 h-4 text-indigo-400" />
                <h3 className="text-sm font-semibold text-white">
                  Análisis por mesas simultáneas y por volumen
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
                  Análisis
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
                      Por Mesas Simultáneas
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
                    <button
                      type="button"
                      onClick={() => setDiffMode("WARMUP")}
                      className={`px-2.5 py-1 rounded-lg border transition-colors ${
                        diffMode === "WARMUP"
                          ? "bg-indigo-500/15 text-indigo-300 border-indigo-500/40 font-semibold"
                          : "bg-slate-950 text-slate-400 border-slate-800 hover:text-white"
                      }`}
                    >
                      Por Warm-up
                    </button>
                  </div>

                  <div className="flex items-center gap-3">
                    {onOpenPt4Recovery && (
                      <button
                        type="button"
                        onClick={onOpenPt4Recovery}
                        className="text-[11px] text-emerald-400 hover:text-emerald-300 font-medium inline-flex items-center gap-1 transition-colors"
                      >
                        <Database className="w-3 h-3" />
                        <span>Recuperar de PT4</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowManualLogForm((v) => !v)}
                      className="text-[11px] text-slate-400 hover:text-indigo-300 transition-colors"
                    >
                      + Cargar sesión manual
                    </button>
                  </div>
                </div>

                {showManualLogForm && (
                  <form
                    onSubmit={handleSubmitManualLog}
                    className="bg-slate-950 border border-slate-800 rounded-xl p-3 space-y-2.5"
                  >
                    <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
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
                        <label className="text-[10px] text-slate-400 block mb-1">Manos</label>
                        <input
                          type="number"
                          min={1}
                          value={manualHands}
                          onChange={(e) => setManualHands(e.target.value)}
                          className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-xs text-white font-mono"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-400 block mb-1">Mesas prom.</label>
                        <input
                          type="number"
                          step="0.1"
                          min={0.5}
                          max={24}
                          value={manualAvgTables}
                          onChange={(e) => setManualAvgTables(e.target.value)}
                          placeholder="4.5"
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
                      <div>
                        <label className="text-[10px] text-slate-400 block mb-1">Warm-up</label>
                        <select
                          value={manualWarmupStatus}
                          onChange={(e) => setManualWarmupStatus(e.target.value as WarmupStatus)}
                          className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-xs text-white"
                        >
                          <option value="COMPLETED">Completo</option>
                          <option value="PARTIAL">Incompleto</option>
                          <option value="SKIPPED">Sin warm-up</option>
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
                      Al finalizar tu sesión, presiona <strong className="text-indigo-300">Terminar Sesión</strong> y completa tu <strong className="text-white">Cool-down</strong>. Aquí verás tu rendimiento (BB/100 y EV BB/100) agrupado por mesas promedio y volumen de manos para detectar dónde juegas mejor.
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
                            +{differentialInsight.diff} {differentialInsight.metricLabel}
                          </strong>
                          : rindes mejor en{" "}
                          <strong className="text-white">{differentialInsight.best.label}</strong> (
                          <span className="font-mono text-emerald-300">
                            {differentialInsight.bestVal >= 0 ? "+" : ""}
                            {differentialInsight.bestVal} {differentialInsight.metricLabel}
                          </span>
                          ) frente a{" "}
                          <strong className="text-white">{differentialInsight.worst.label}</strong> (
                          <span className="font-mono text-rose-300">
                            {differentialInsight.worstVal >= 0 ? "+" : ""}
                            {differentialInsight.worstVal} {differentialInsight.metricLabel}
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
                                  EV bb/100
                                </span>
                                <span
                                  className={`font-bold ${
                                    b.evBb100 >= 0 ? "text-sky-300" : "text-rose-300"
                                  }`}
                                >
                                  {b.evBb100 >= 0 ? "+" : ""}
                                  {b.evBb100} bb/100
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
              /* Historial de Sesiones Guardadas con bb/100 destacado por sesión */
              <div className="space-y-3">
                {historySummary && (
                  <div className="bg-slate-950/80 border border-slate-800 rounded-xl px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="text-slate-400">
                      Acumulado ({sessionHistory.length}{" "}
                      {sessionHistory.length === 1 ? "sesión" : "sesiones"} ·{" "}
                      <strong className="text-slate-200 font-mono">
                        {historySummary.totalHands.toLocaleString()}
                      </strong>{" "}
                      manos)
                    </span>
                    <div className="flex items-center gap-2.5 font-mono">
                      {historySummary.overallBb100 !== null ? (
                        <>
                          <span
                            className={`font-bold ${
                              historySummary.totalBbWon >= 0 ? "text-emerald-400" : "text-rose-400"
                            }`}
                          >
                            {historySummary.totalBbWon >= 0 ? "+" : ""}
                            {historySummary.totalBbWon} BB
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-md font-bold border ${
                              historySummary.overallBb100 >= 0
                                ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/35"
                                : "bg-rose-500/15 text-rose-300 border-rose-500/35"
                            }`}
                          >
                            {historySummary.overallBb100 >= 0 ? "+" : ""}
                            {historySummary.overallBb100.toFixed(1)} bb/100
                          </span>
                        </>
                      ) : (
                        <span className="text-slate-500">Sin BB registradas</span>
                      )}
                    </div>
                  </div>
                )}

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
                      const sessionBb100 =
                        rec.bb100 !== null
                          ? rec.bb100
                          : rec.bbWon !== null && rec.hands > 0
                          ? Number(((rec.bbWon / rec.hands) * 100).toFixed(1))
                          : null;

                      const isEditingRec = editingSessionId === rec.id;

                      return (
                        <div
                          key={rec.id}
                          className="bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                        >
                          <div className="space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2">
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
                              {rec.warmup && (
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[9px] font-semibold border ${
                                    rec.warmup.status === "COMPLETED"
                                      ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/35"
                                      : rec.warmup.status === "PARTIAL"
                                      ? "bg-amber-500/15 text-amber-300 border-amber-500/35"
                                      : "bg-rose-500/15 text-rose-300 border-rose-500/35"
                                  }`}
                                >
                                  {rec.warmup.status === "COMPLETED"
                                    ? `✓ Warm-up (${rec.warmup.completedCount}/${rec.warmup.totalCount})`
                                    : rec.warmup.status === "PARTIAL"
                                    ? `⚠ Warm-up incompleto (${rec.warmup.completedCount}/${rec.warmup.totalCount})`
                                    : `✗ Sin warm-up (${rec.warmup.completedCount}/${rec.warmup.totalCount})`}
                                </span>
                              )}
                            </div>

                            {isEditingRec ? (
                              <form
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  if (!onUpdateSession) return;
                                  const m = Number(editSessionMinutes.replace(",", "."));
                                  const t = Number(editSessionTables.replace(",", "."));
                                  const bRaw = editSessionBb.trim();
                                  const b = bRaw === "" ? null : Number(bRaw.replace(",", "."));
                                  onUpdateSession(rec.id, {
                                    durationMinutes:
                                      !Number.isNaN(m) && m >= 1
                                        ? Math.round(m)
                                        : Math.max(1, Math.round(rec.durationSeconds / 60)),
                                    avgTables: !Number.isNaN(t) && t >= 0 ? t : rec.avgTables,
                                    bbWon: b === null || !Number.isNaN(b) ? b : rec.bbWon,
                                  });
                                  setEditingSessionId(null);
                                }}
                                className="flex flex-wrap items-center gap-2 pt-1"
                              >
                                <label className="flex items-center gap-1 text-[10px] text-slate-400">
                                  <span>Min:</span>
                                  <input
                                    type="number"
                                    min={1}
                                    max={900}
                                    value={editSessionMinutes}
                                    onChange={(e) => setEditSessionMinutes(e.target.value)}
                                    className="w-16 bg-slate-900 border border-indigo-500/60 rounded px-1.5 py-0.5 text-[11px] font-mono text-white"
                                  />
                                </label>
                                <label className="flex items-center gap-1 text-[10px] text-slate-400">
                                  <span>Mesas:</span>
                                  <input
                                    type="number"
                                    step="0.1"
                                    min={0}
                                    max={24}
                                    value={editSessionTables}
                                    onChange={(e) => setEditSessionTables(e.target.value)}
                                    className="w-16 bg-slate-900 border border-indigo-500/60 rounded px-1.5 py-0.5 text-[11px] font-mono text-white"
                                  />
                                </label>
                                <label className="flex items-center gap-1 text-[10px] text-slate-400">
                                  <span>BB:</span>
                                  <input
                                    type="number"
                                    step="0.1"
                                    value={editSessionBb}
                                    onChange={(e) => setEditSessionBb(e.target.value)}
                                    placeholder="Opcional"
                                    className="w-20 bg-slate-900 border border-slate-700 rounded px-1.5 py-0.5 text-[11px] font-mono text-white"
                                  />
                                </label>
                                <button
                                  type="submit"
                                  className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-[10px] font-semibold text-white"
                                >
                                  Guardar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingSessionId(null)}
                                  className="px-1.5 py-0.5 text-[10px] text-slate-400 hover:text-white"
                                >
                                  Cancelar
                                </button>
                              </form>
                            ) : (
                              <div className="text-[11px] text-slate-400 font-mono">
                                {rec.hands.toLocaleString()} manos ·{" "}
                                <span className="text-amber-300">{rec.handsPerHour} h/hr</span> ·{" "}
                                <span className="text-indigo-300">
                                  {rec.avgTables.toFixed(1)} mesas simult.
                                </span>
                              </div>
                            )}
                            {rec.notes && (
                              <p className="text-[11px] text-slate-400 italic">{rec.notes}</p>
                            )}
                          </div>

                          <div className="flex items-center gap-2">
                            <div className="text-right font-mono space-y-0.5">
                              {sessionBb100 !== null ? (
                                <span
                                  className={`inline-block px-2 py-0.5 rounded-md text-[11px] font-bold border ${
                                    sessionBb100 >= 0
                                      ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/35"
                                      : "bg-rose-500/15 text-rose-300 border-rose-500/35"
                                  }`}
                                >
                                  {sessionBb100 >= 0 ? "+" : ""}
                                  {sessionBb100.toFixed(1)} bb/100
                                </span>
                              ) : (
                                <span className="inline-block px-2 py-0.5 rounded-md text-[10px] text-slate-500 bg-slate-900 border border-slate-800">
                                  — bb/100
                                </span>
                              )}

                              <div className="text-[10px] flex items-center justify-end gap-1.5">
                                {rec.bbWon !== null && (
                                  <span
                                    className={
                                      rec.bbWon >= 0 ? "text-emerald-400/90" : "text-rose-400/90"
                                    }
                                  >
                                    {rec.bbWon >= 0 ? "+" : ""}
                                    {rec.bbWon} BB
                                  </span>
                                )}
                                {rec.evBb100 !== null && (
                                  <span className="text-sky-300/90">
                                    · EV {rec.evBb100 >= 0 ? "+" : ""}
                                    {rec.evBb100.toFixed(1)}
                                  </span>
                                )}
                              </div>
                            </div>
                            {onUpdateSession && !isEditingRec && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingSessionId(rec.id);
                                  setEditSessionMinutes(
                                    String(Math.max(1, Math.round(rec.durationSeconds / 60)))
                                  );
                                  setEditSessionTables(String(rec.avgTables));
                                  setEditSessionBb(rec.bbWon !== null ? String(rec.bbWon) : "");
                                }}
                                className="p-1 text-slate-500 hover:text-indigo-400 transition-colors"
                                title="Editar duración, mesas simultáneas o BB de esta sesión"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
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

            {/* Barra de progreso + vinculación con la sesión */}
            <div className="space-y-1.5">
              <div className="w-full bg-slate-950 h-1.5 rounded-full overflow-hidden border border-slate-800">
                <div
                  className={`h-full transition-all duration-300 ${
                    completedCount === totalCount && totalCount > 0 ? "bg-emerald-500" : "bg-amber-500"
                  }`}
                  style={{
                    width: `${totalCount > 0 ? (completedCount / totalCount) * 100 : 0}%`,
                  }}
                />
              </div>
              <div className="flex items-center justify-between text-[10px]">
                <span
                  className={
                    liveWarmup.status === "COMPLETED"
                      ? "text-emerald-400 font-medium"
                      : liveWarmup.status === "PARTIAL"
                      ? "text-amber-300"
                      : "text-slate-500"
                  }
                >
                  {liveWarmup.status === "COMPLETED"
                    ? "✓ Warm-up completo para esta sesión"
                    : liveWarmup.status === "PARTIAL"
                    ? `⚠ Warm-up incompleto (${completedCount}/${totalCount})`
                    : "Sin marcar todavía"}
                </span>
                <span className="text-slate-500">Se reinicia al terminar sesión</span>
              </div>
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
