"use client";

import React, { useMemo, useState } from "react";
import {
  Pt4DatabaseSummary,
  GTO_6MAX_TARGETS,
  SPOT_OPTIMAL_FREQ_RANGES,
  SPOT_FOLD_BASELINE_BB100,
  SampleFilterPreset,
  SampleFilterState,
  SpotStat,
  getFilteredSummary,
  calculateSampleComparison,
} from "@/data/pt4Analytics";
import { Position } from "@/data/pokerRanges";
import {
  TrendingUp,
  TrendingDown,
  Database,
  Target,
  BarChart3,
  Calendar,
  RotateCcw,
  Sparkles,
  ChevronDown,
  Filter,
  Radio,
  RefreshCw,
} from "lucide-react";

interface Pt4AnalyticsDashboardProps {
  dbSummary: Pt4DatabaseSummary;
  baselineSummary?: Pt4DatabaseSummary;
  sampleFilter?: SampleFilterState;
  onSampleFilterChange?: (filter: SampleFilterState) => void;
  onOpenPreflopScenario: (scenarioId: string) => void;
  onOpenPostflopSpot: (spotId: string) => void;
  onOpenStudyRoom: () => void;
  onOpenDbModal: () => void;
  isLiveActive?: boolean;
  onToggleLive?: () => void;
  lastLiveSyncTime?: string | null;
  onManualRefresh?: () => void;
  isRefreshing?: boolean;
  liveError?: string | null;
  cloudNeedsAuth?: boolean;
  onUnlockCloud?: (token: string) => Promise<{ ok: boolean; error?: string }>;
}

export default function Pt4AnalyticsDashboard({
  dbSummary,
  baselineSummary: baselineSummaryProp,
  sampleFilter: controlledFilter,
  onSampleFilterChange,
  onOpenPreflopScenario,
  onOpenPostflopSpot,
  onOpenStudyRoom,
  onOpenDbModal,
  isLiveActive = false,
  onToggleLive,
  lastLiveSyncTime,
  onManualRefresh,
  isRefreshing = false,
  liveError = null,
  cloudNeedsAuth = false,
  onUnlockCloud,
}: Pt4AnalyticsDashboardProps) {
  const [cloudTokenInput, setCloudTokenInput] = useState("");
  const [cloudAuthError, setCloudAuthError] = useState<string | null>(null);
  const [unlockingCloud, setUnlockingCloud] = useState(false);

  async function submitCloudUnlock(e: React.FormEvent) {
    e.preventDefault();
    if (!onUnlockCloud || !cloudTokenInput.trim()) return;
    setUnlockingCloud(true);
    setCloudAuthError(null);
    const result = await onUnlockCloud(cloudTokenInput.trim());
    setUnlockingCloud(false);
    if (!result.ok) {
      setCloudAuthError(result.error || "Clave incorrecta.");
    } else {
      setCloudTokenInput("");
    }
  }
  // Filtro de muestra (Hoy, Ayer, Últimos 7 dias, Últimos 30 dias, Este año, Desde - Hasta)
  const [localFilterState, setLocalFilterState] = useState<SampleFilterState>({
    preset: "ALL_TIME",
  });
  const filterState = controlledFilter || localFilterState;
  const setFilterState = (next: SampleFilterState) => {
    setLocalFilterState(next);
    if (onSampleFilterChange) onSampleFilterChange(next);
  };

  const todayIso = new Date().toISOString().slice(0, 10);
  const [customFrom, setCustomFrom] = useState("2026-10-01");
  const [customTo, setCustomTo] = useState(todayIso);

  const isLivePg =
    dbSummary.source === "POSTGRES_LIVE" || dbSummary.source === "SUPABASE_CLOUD";
  const isCloudSource = dbSummary.source === "SUPABASE_CLOUD";
  const baselineSummary = baselineSummaryProp || dbSummary;

  // En modo POSTGRES_LIVE o SUPABASE_CLOUD usamos SIEMPRE los datos reales.
  // Solo en DEMO/CSV aplicamos el filtro simulado.
  const currentSummary = useMemo(
    () => (isLivePg ? dbSummary : getFilteredSummary(baselineSummary, filterState)),
    [isLivePg, dbSummary, baselineSummary, filterState]
  );

  // Comparación matemática de la muestra vs histórico
  const comparison = useMemo(
    () => calculateSampleComparison(currentSummary, baselineSummary, filterState),
    [currentSummary, baselineSummary, filterState]
  );

  const positionsOrder: Position[] = ["UTG", "MP", "CO", "BTN", "SB", "BB"];

  const positionToScenarioMap: Record<Position, string> = {
    UTG: "UTG_RFI",
    MP: "MP_RFI",
    CO: "CO_RFI",
    BTN: "BTN_RFI",
    SB: "SB_VS_BTN",
    BB: "BB_VS_BTN",
  };

  const [selectedSpotCategory, setSelectedSpotCategory] = useState<string>("ALL");
  const [spotMetricMode, setSpotMetricMode] = useState<"EV" | "REAL">("EV");

  // Spots reales consultados directamente en PostgreSQL / Supabase con filtros exactos de PT4
  const customSpots: SpotStat[] = currentSummary.spots || [];
  const baselineSpots: SpotStat[] = baselineSummary.spots || [];

  const spotCategories = Array.from(new Set(customSpots.map((s) => s.category)));
  const visibleSpots =
    selectedSpotCategory === "ALL"
      ? customSpots
      : customSpots.filter((s) => s.category === selectedSpotCategory);

  const spotsWithTarget = customSpots.filter(
    (s) => typeof s.expectedBb100 === "number" && s.hands > 0
  );
  const spotsOnTargetCount = spotsWithTarget.filter((s) => {
    const val = spotMetricMode === "EV" ? s.evBb100 : s.bb100;
    return val >= (s.expectedBb100 as number);
  }).length;

  function applyPreset(preset: SampleFilterPreset) {
    if (preset === "CUSTOM_DATE") {
      setFilterState({
        preset: "CUSTOM_DATE",
        customFrom,
        customTo,
      });
    } else {
      setFilterState({ preset });
    }
  }

  function handleApplyCustomRange() {
    setFilterState({
      preset: "CUSTOM_DATE",
      customFrom,
      customTo,
    });
  }

  return (
    <div className="space-y-6">
      {/* ---------------- SAMPLE FILTER BAR ---------------- */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 sm:p-5 shadow-lg">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 w-full md:w-auto">
            <div className="flex items-center gap-2">
              <span className="p-2 rounded-lg bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
                <Filter className="w-4 h-4" />
              </span>
              <label
                htmlFor="sample-dropdown"
                className="text-xs sm:text-sm font-semibold text-white whitespace-nowrap"
              >
                Muestra:
              </label>
            </div>

            {/* Barra desplegable simple y unificada sin subtítulos */}
            <div className="relative w-full sm:w-[260px] md:w-[290px]">
              <select
                id="sample-dropdown"
                value={filterState.preset}
                onChange={(e) => applyPreset(e.target.value as SampleFilterPreset)}
                className="w-full appearance-none bg-slate-950 border border-slate-700 hover:border-indigo-500 focus:border-indigo-500 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-medium text-white shadow-inner focus:outline-none focus:ring-2 focus:ring-indigo-500/30 transition-all cursor-pointer pr-10"
              >
                <option value="ALL_TIME">Toda la muestra</option>
                <option value="TODAY">Hoy</option>
                <option value="YESTERDAY">Ayer</option>
                <option value="THIS_WEEK">Esta semana</option>
                <option value="LAST_7_DAYS">Últimos 7 días</option>
                <option value="THIS_MONTH">Este mes</option>
                <option value="LAST_30_DAYS">Últimos 30 días</option>
                <option value="LAST_1K">Últimas 1,000 manos</option>
                <option value="LAST_5K">Últimas 5,000 manos</option>
                <option value="LAST_10K">Últimas 10,000 manos</option>
                <option value="THIS_YEAR">Este año</option>
                <option value="CUSTOM_DATE">Desde - Hasta</option>
              </select>
              <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>

            {/* Botón rápido para volver al histórico si hay un filtro aplicado */}
            {comparison.isFiltered && (
              <button
                onClick={() => applyPreset("ALL_TIME")}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-xs font-medium border border-slate-700 transition-all shrink-0"
                title="Volver a toda la muestra acumulada"
              >
                <RotateCcw className="w-3.5 h-3.5 text-indigo-400" />
                <span>Restablecer</span>
              </button>
            )}
          </div>

          {/* Indicador de muestra activa y Modo En Vivo */}
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            {onToggleLive && (
              <button
                type="button"
                onClick={onToggleLive}
                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all ${
                  isLiveActive
                    ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300 shadow-sm shadow-emerald-500/20"
                    : "bg-slate-800/90 hover:bg-slate-700/90 border-slate-700 text-slate-300 hover:text-white"
                }`}
                title={
                  isLiveActive
                    ? "Modo en vivo activado (sincronizando con PT4 cada 5s)"
                    : "Activar sincronización en vivo mientras juegas en PokerStars"
                }
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    isLiveActive ? "bg-emerald-400 animate-pulse" : "bg-slate-500"
                  }`}
                />
                <span>{isLiveActive ? "● En Vivo (PT4)" : "Activar En Vivo"}</span>
                {isRefreshing && (
                  <RefreshCw className="w-3 h-3 text-emerald-400 animate-spin" />
                )}
              </button>
            )}

            {onManualRefresh && (
              <button
                type="button"
                onClick={onManualRefresh}
                disabled={isRefreshing}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-300 hover:text-white transition-all disabled:opacity-60"
                title="Actualizar estadísticas desde PokerTracker 4 ahora"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin text-emerald-400" : ""}`} />
                <span className="hidden sm:inline">Actualizar</span>
              </button>
            )}

            <div className="flex items-center gap-1.5">
              <span className="text-slate-400 hidden sm:inline">Muestra:</span>
              <span className="font-semibold text-white px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800">
                {currentSummary.totalHands.toLocaleString()} manos
                {comparison.isFiltered && (
                  <span className="text-emerald-400 font-bold ml-1.5">
                    ({comparison.handsRatioPct}%)
                  </span>
                )}
              </span>
            </div>
            <span
              className={`text-[10px] px-2 py-0.5 rounded-md border font-semibold ${
                dbSummary.source === "POSTGRES_LIVE"
                  ? "text-emerald-300 bg-emerald-950/50 border-emerald-700/50"
                  : isCloudSource
                  ? "text-sky-300 bg-sky-950/50 border-sky-700/50"
                  : "text-amber-300 bg-amber-950/40 border-amber-700/50"
              }`}
            >
              {dbSummary.source === "POSTGRES_LIVE"
                ? "PT4 REAL"
                : isCloudSource
                ? "PT4 CLOUD"
                : "DEMO"}
            </span>
            {lastLiveSyncTime && isLivePg && (
              <span className="text-[10px] text-emerald-400/80 bg-emerald-950/40 border border-emerald-800/40 px-2 py-0.5 rounded-md">
                Sync {lastLiveSyncTime}
              </span>
            )}
          </div>
        </div>

        {isLivePg && (currentSummary.lastHandAt || (currentSummary.handsToday ?? 0) > 0) && (
          <div className="mt-3 pt-3 border-t border-slate-800/70 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-400">
            <span>
              Hero: <strong className="text-slate-200">{currentSummary.playerName}</strong>
            </span>
            <span>
              Manos hoy: <strong className="text-emerald-400">{(currentSummary.handsToday ?? 0).toLocaleString()}</strong>
            </span>
            <span>
              Última hora: <strong className="text-white">{(currentSummary.handsLastHour ?? 0).toLocaleString()}</strong>
            </span>
            <span>
              Mesas activas: <strong className="text-indigo-300">{currentSummary.activeTablesLive ?? 0}</strong>
            </span>
            {currentSummary.lastHandAt && (
              <span>
                Última mano:{" "}
                <strong className="text-slate-200">
                  {new Date(currentSummary.lastHandAt).toLocaleString()}
                </strong>
              </span>
            )}
          </div>
        )}

        {cloudNeedsAuth && onUnlockCloud && (
          <form
            onSubmit={submitCloudUnlock}
            className="mt-3 p-3.5 rounded-xl bg-sky-950/30 border border-sky-500/30 flex flex-col sm:flex-row sm:items-center gap-3"
          >
            <div className="flex-1 text-xs text-sky-100">
              <strong className="block mb-0.5">Acceso privado a tus stats en Supabase Cloud</strong>
              <span className="text-sky-200/80">
                Ingresa tu clave privada para desbloquear tu base de datos real en este navegador (se recuerda por 1 año).
              </span>
              {cloudAuthError && (
                <span className="block text-rose-300 font-medium mt-1">{cloudAuthError}</span>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <input
                type="password"
                value={cloudTokenInput}
                onChange={(e) => setCloudTokenInput(e.target.value)}
                placeholder="Clave de acceso"
                className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white w-44"
              />
              <button
                type="submit"
                disabled={unlockingCloud}
                className="px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold disabled:opacity-60"
              >
                {unlockingCloud ? "Validando..." : "Desbloquear"}
              </button>
            </div>
          </form>
        )}

        {liveError && (
          <div className="mt-3 p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200">
            <strong>Error PT4:</strong> {liveError}
          </div>
        )}

        {/* Selector de Rango Personalizado (Desde - Hasta) */}
        {filterState.preset === "CUSTOM_DATE" && (
          <div className="mt-4 pt-3 border-t border-slate-800/80 flex flex-wrap items-center gap-3">
            <span className="text-xs text-slate-300 font-medium flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-indigo-400" /> Fechas:
            </span>
            <div className="flex items-center gap-2">
              <label className="text-[11px] text-slate-400">Desde:</label>
              <input
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1 text-xs text-white"
              />
            </div>
            <div className="flex items-center gap-2">
              <label className="text-[11px] text-slate-400">Hasta:</label>
              <input
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1 text-xs text-white"
              />
            </div>
            <button
              onClick={handleApplyCustomRange}
              className="px-3.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
            >
              Aplicar Rango
            </button>
          </div>
        )}
      </div>

      {/* ---------------- EVOLUTION & COMPARISON BANNER ---------------- */}
      {comparison.isFiltered && (
        <div className="p-4 sm:p-5 rounded-xl border border-indigo-500/30 bg-gradient-to-r from-indigo-950/40 via-slate-900 to-slate-900/90 shadow-xl">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-indigo-500 text-white">
                  {comparison.filterLabel}
                </span>
                <span className="text-xs font-semibold text-slate-300">
                  {currentSummary.totalHands.toLocaleString()} manos ({comparison.handsRatioPct}% de tu base total)
                </span>
                {customSpots.length > 0 && (
                  <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 flex items-center gap-1">
                    <Sparkles className="w-3 h-3 text-emerald-400" />
                    {customSpots.length} spot{customSpots.length === 1 ? "" : "s"} real{customSpots.length === 1 ? "" : "es"}
                  </span>
                )}
              </div>
              <p className="text-xs sm:text-sm font-medium text-slate-200 pt-1">
                {comparison.trendText}
              </p>
            </div>

            {/* Quick Metrics Comparison Diff Chips */}
            <div className="flex items-center gap-3 shrink-0">
              <div className="px-3 py-2 rounded-xl bg-slate-950/80 border border-slate-800 text-right">
                <span className="text-[10px] text-slate-400 block font-medium">
                  Winrate Muestra
                </span>
                <div className="flex items-center gap-1.5 justify-end">
                  <span className="text-base font-bold text-white">
                    {currentSummary.bb100 > 0 ? `+${currentSummary.bb100}` : currentSummary.bb100} bb/100
                  </span>
                  <span
                    className={`text-xs font-semibold flex items-center ${
                      comparison.deltaBb100 >= 0 ? "text-emerald-400" : "text-rose-400"
                    }`}
                  >
                    {comparison.deltaBb100 >= 0 ? (
                      <TrendingUp className="w-3 h-3 mr-0.5" />
                    ) : (
                      <TrendingDown className="w-3 h-3 mr-0.5" />
                    )}
                    {comparison.deltaBb100 >= 0 ? `+${comparison.deltaBb100}` : comparison.deltaBb100}
                  </span>
                </div>
              </div>

              <div className="px-3 py-2 rounded-xl bg-slate-950/80 border border-slate-800 text-right">
                <span className="text-[10px] text-slate-400 block font-medium">
                  3-Bet Global
                </span>
                <div className="flex items-center gap-1.5 justify-end">
                  <span className="text-base font-bold text-white">
                    {currentSummary.global3Bet}%
                  </span>
                  <span
                    className={`text-xs font-semibold ${
                      comparison.delta3Bet >= 0 ? "text-emerald-400" : "text-amber-400"
                    }`}
                  >
                    {comparison.delta3Bet >= 0 ? `+${comparison.delta3Bet}%` : `${comparison.delta3Bet}%`}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ---------------- TOP KPI CARDS ---------------- */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Sample Hands Card */}
        <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-slate-400">
              Muestra ({currentSummary.playerName})
            </span>
            <Database className="w-4 h-4 text-indigo-400" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-xl font-bold text-white">
              {currentSummary.totalHands.toLocaleString()} manos
            </span>
          </div>
          <div className="flex items-center justify-between mt-2 text-xs">
            <span className="text-slate-400 truncate">
              {comparison.isFiltered ? comparison.filterLabel : currentSummary.stakeLabel}
            </span>
            <button
              onClick={onOpenDbModal}
              className="text-indigo-400 hover:text-indigo-300 font-semibold underline shrink-0"
            >
              Cambiar DB
            </button>
          </div>
        </div>

        {/* Winrate & EV Card */}
        <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-slate-400">
              Winrate & All-In EV {comparison.isFiltered && "(En Muestra)"}
            </span>
            <TrendingUp className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="flex items-baseline gap-2">
            <span
              className={`text-xl font-bold ${
                currentSummary.bb100 >= 0 ? "text-emerald-400" : "text-rose-400"
              }`}
            >
              {currentSummary.bb100 > 0 ? `+${currentSummary.bb100}` : currentSummary.bb100} bb/100
            </span>
            {comparison.isFiltered && (
              <span
                className={`text-[11px] font-semibold px-1.5 py-0.5 rounded ${
                  comparison.deltaBb100 >= 0
                    ? "bg-emerald-500/20 text-emerald-300"
                    : "bg-rose-500/20 text-rose-300"
                }`}
              >
                {comparison.deltaBb100 >= 0 ? `▲ +${comparison.deltaBb100}` : `▼ ${comparison.deltaBb100}`} vs hist.
              </span>
            )}
          </div>
          <div className="mt-2 text-xs text-slate-400">
            Ganancia Neta:{" "}
            <strong className="text-white">
              ${currentSummary.netWonUsd.toLocaleString()}
            </strong>{" "}
            <span className="text-slate-500">(EV: +{currentSummary.evBb100} bb/100)</span>
          </div>
        </div>

        {/* Global Preflop Stats Card */}
        <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-slate-400">
              Stats Preflop Globales {comparison.isFiltered && "(En Muestra)"}
            </span>
            <BarChart3 className="w-4 h-4 text-rose-400" />
          </div>
          <div className="text-xl font-bold text-white">
            {currentSummary.globalVpip}%{" "}
            <span className="text-slate-500 font-normal">/</span> {currentSummary.globalPfr}%{" "}
            <span className="text-slate-500 font-normal">/</span> {currentSummary.global3Bet}%
          </div>
          <div className="mt-2 text-xs text-slate-400 flex items-center justify-between">
            <span>VPIP / PFR / 3-Bet</span>
            {comparison.isFiltered && (
              <span className="text-[10px] text-indigo-300 font-medium">
                3-Bet: {comparison.delta3Bet >= 0 ? `+${comparison.delta3Bet}%` : `${comparison.delta3Bet}%`}
              </span>
            )}
          </div>
        </div>

        {/* Custom Spots Card */}
        <div className="bg-slate-900 border border-slate-700 rounded-xl p-5">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-slate-400">
              Spots Configurados (PT4)
            </span>
            <Target className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-xl font-bold text-emerald-400">
            {customSpots.length} {customSpots.length === 1 ? "spot" : "spots"}
          </div>
          <div className="mt-2 text-xs text-slate-400">
            {spotsWithTarget.length > 0 ? (
              <>
                <span className="text-emerald-300 font-semibold">
                  {spotsOnTargetCount}/{spotsWithTarget.length}
                </span>{" "}
                en objetivo EV ·{" "}
                <span className="text-rose-300 font-semibold">
                  {spotsWithTarget.length - spotsOnTargetCount}
                </span>{" "}
                por mejorar
              </>
            ) : (
              "Sin objetivos evaluados aún"
            )}
          </div>
        </div>
      </div>

      {/* ---------------- PRINCIPALES SPOTS (FILTROS EXACTOS PT4) ---------------- */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-5 sm:p-6 overflow-x-auto">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
              <Target className="w-5 h-5 text-indigo-400" />
              Spots Personalizados (Filtros Exactos PT4)
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Calculados directamente desde PostgreSQL con filtros exactos de PokerTracker 4 y comparados contra tu objetivo óptimo en EV bb/100.
            </p>
          </div>
          <button
            onClick={onOpenStudyRoom}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold transition-all self-start sm:self-center shrink-0 border border-slate-700"
          >
            Entrenar en Sala de Estudio
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          {spotCategories.length > 1 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedSpotCategory("ALL")}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors ${
                  selectedSpotCategory === "ALL"
                    ? "bg-slate-800 text-white border-slate-600"
                    : "bg-slate-950 text-slate-400 border-slate-800 hover:text-white"
                }`}
              >
                Todos ({customSpots.length})
              </button>
              {spotCategories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedSpotCategory(cat)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors ${
                    selectedSpotCategory === cat
                      ? "bg-indigo-500/20 text-indigo-200 border-indigo-500/40"
                      : "bg-slate-950 text-slate-400 border-slate-800 hover:text-white"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          ) : (
            <div />
          )}

          {/* Selector de métrica Actual: EV bb/100 vs Real bb/100 */}
          <div className="flex items-center gap-1 bg-slate-950 p-0.5 rounded-lg border border-slate-800 text-[11px]">
            <button
              type="button"
              onClick={() => setSpotMetricMode("EV")}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                spotMetricMode === "EV"
                  ? "bg-indigo-600 text-white"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              EV bb/100
            </button>
            <button
              type="button"
              onClick={() => setSpotMetricMode("REAL")}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                spotMetricMode === "REAL"
                  ? "bg-indigo-600 text-white"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              Real bb/100
            </button>
          </div>
        </div>

        {customSpots.length === 0 ? (
          <div className="p-6 rounded-xl bg-slate-950/60 border border-slate-800 text-center text-xs text-slate-400">
            No hay spots reales sincronizados todavía para esta muestra. Ejecuta el sincronizador o conecta PT4 local para calcular tus filtros.
          </div>
        ) : (
          <>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800/80 text-[10px] uppercase tracking-wider text-slate-500">
                  <th rowSpan={2} className="py-2.5 px-3 align-bottom text-slate-400 text-[11px] normal-case tracking-normal">
                    Spot
                  </th>
                  <th
                    colSpan={3}
                    className="py-1.5 px-2 text-center text-cyan-300/80 border-l border-slate-800/70 bg-cyan-950/15"
                  >
                    Frecuencia (% manos)
                  </th>
                  <th
                    colSpan={3}
                    className="py-1.5 px-2 text-center text-indigo-300/80 border-l border-slate-800/70 bg-indigo-950/15"
                  >
                    Winrate (bb/100)
                  </th>
                  <th
                    rowSpan={2}
                    className="py-2.5 px-3 text-right align-bottom text-slate-300 text-[11px] normal-case tracking-normal border-l border-slate-800/70"
                    title="Impacto combinado en tu winrate global (bb/100): negativo = potencial de mejora, positivo = por encima del óptimo"
                  >
                    Impacto Global
                  </th>
                </tr>
                <tr className="border-b border-slate-800 text-slate-400 text-[11px]">
                  <th className="py-2 px-2.5 text-right border-l border-slate-800/70 bg-cyan-950/10">
                    Frec.
                  </th>
                  <th className="py-2 px-2.5 text-right bg-cyan-950/10">
                    Frec. óptima
                  </th>
                  <th className="py-2 px-2.5 text-right bg-cyan-950/10">
                    Dif
                  </th>
                  <th className="py-2 px-2.5 text-right border-l border-slate-800/70 bg-indigo-950/10">
                    bb/100
                  </th>
                  <th className="py-2 px-2.5 text-right bg-indigo-950/10">
                    bb/100 Óptimo
                  </th>
                  <th className="py-2 px-2.5 text-right bg-indigo-950/10">
                    Dif
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {visibleSpots.map((spot) => {
                  const baseSpot = baselineSpots.find((b) => b.id === spot.id);
                  const actualVal = spotMetricMode === "EV" ? spot.evBb100 : spot.bb100;
                  const secondaryVal = spotMetricMode === "EV" ? spot.bb100 : spot.evBb100;
                  const secondaryLabel = spotMetricMode === "EV" ? "Real" : "EV";
                  const baseVal = baseSpot
                    ? spotMetricMode === "EV"
                      ? baseSpot.evBb100
                      : baseSpot.bb100
                    : 0;
                  const deltaSample =
                    comparison.isFiltered && baseSpot
                      ? Number((actualVal - baseVal).toFixed(1))
                      : 0;

                  const freqPct =
                    currentSummary.totalHands > 0
                      ? (spot.hands / currentSummary.totalHands) * 100
                      : 0;
                  const freqRange =
                    spot.expectedFreqRange ?? SPOT_OPTIMAL_FREQ_RANGES[spot.id];
                  const freqStatus: "LOW" | "HIGH" | "OPTIMAL" | null =
                    freqRange && currentSummary.totalHands > 0
                      ? freqPct < freqRange[0]
                        ? "LOW"
                        : freqPct > freqRange[1]
                        ? "HIGH"
                        : "OPTIMAL"
                      : null;

                  // Frecuencia objetivo (borde más cercano del rango óptimo; si ya está dentro, dif = 0)
                  const targetFreq = freqRange
                    ? freqPct < freqRange[0]
                      ? freqRange[0]
                      : freqPct > freqRange[1]
                      ? freqRange[1]
                      : freqPct
                    : freqPct;
                  const freqDiff =
                    freqRange && currentSummary.totalHands > 0
                      ? Number((freqPct - targetFreq).toFixed(2))
                      : null;

                  const isRollSubRow =
                    spot.id === "ROLL_IP" ||
                    spot.id === "ROLL_OOP" ||
                    spot.id === "ROLL_MIDDLE" ||
                    spot.id === "ROLL_PF_FOLD";
                  const hasTarget = typeof spot.expectedBb100 === "number";
                  const targetBb = hasTarget ? (spot.expectedBb100 as number) : 0;
                  const bbDiff = hasTarget
                    ? Number((actualVal - targetBb).toFixed(2))
                    : null;

                  // Impacto global combinado:
                  // Efecto Juego = f * (w - w*)
                  // Efecto Frecuencia = (f - f*) * (w* - w_fold)
                  // Total = f * (w - w_fold) - f* * (w* - w_fold)
                  const foldBaseline = SPOT_FOLD_BASELINE_BB100[spot.id] ?? 0;
                  const playImpactGlobal =
                    hasTarget && spot.hands > 0 && bbDiff !== null
                      ? Number(((freqPct / 100) * bbDiff).toFixed(2))
                      : null;
                  const freqImpactGlobal =
                    hasTarget && freqRange && currentSummary.totalHands > 0
                      ? Number(
                          (((freqPct - targetFreq) / 100) * (targetBb - foldBaseline)).toFixed(2)
                        )
                      : null;
                  const combinedGlobalImpact =
                    playImpactGlobal !== null
                      ? Number((playImpactGlobal + (freqImpactGlobal ?? 0)).toFixed(2))
                      : null;

                  // Diagnóstico claro: ¿ajustar frecuencia, juego, ambos o en objetivo?
                  const needsFreqAdjust =
                    freqDiff !== null &&
                    targetFreq > 0 &&
                    Math.abs(freqDiff) >= 0.05 &&
                    Math.abs(freqDiff) / targetFreq >= 0.08;
                  const needsPlayAdjust =
                    hasTarget && spot.hands > 0 && bbDiff !== null && bbDiff < 0;

                  const adjustAction:
                    | "BOTH"
                    | "PLAY"
                    | "FREQ"
                    | "OPTIMAL"
                    | null =
                    !hasTarget && !freqRange
                      ? null
                      : needsFreqAdjust && needsPlayAdjust
                      ? "BOTH"
                      : needsPlayAdjust
                      ? "PLAY"
                      : needsFreqAdjust
                      ? "FREQ"
                      : hasTarget && spot.hands > 0
                      ? "OPTIMAL"
                      : freqRange && currentSummary.totalHands > 0
                      ? "OPTIMAL"
                      : null;

                  const categoryPillClass =
                    spot.category === "Pozos Rolleados"
                      ? "bg-cyan-500/15 text-cyan-300 border-cyan-500/30"
                      : spot.category === "Defensa & SRP"
                      ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                      : spot.category === "3-Bet Pots"
                      ? "bg-indigo-500/15 text-indigo-300 border-indigo-500/30"
                      : "bg-amber-500/15 text-amber-300 border-amber-500/30";

                  const formatSigned = (n: number, suffix = "") =>
                    n > 0 ? `+${n.toFixed(2)}${suffix}` : `${n.toFixed(2)}${suffix}`;

                  return (
                    <tr
                      key={spot.id}
                      className={`hover:bg-slate-800/40 transition-colors group ${
                        spot.id === "ROLL_TOTAL" ? "bg-cyan-950/20" : ""
                      }`}
                    >
                      {/* 1. Spot (+ manos) */}
                      <td className="py-3 px-3">
                        <div
                          className={`flex items-center gap-2 ${isRollSubRow ? "pl-3" : ""}`}
                        >
                          <span
                            className={
                              isRollSubRow
                                ? "font-medium text-slate-200 whitespace-nowrap"
                                : "font-bold text-white whitespace-nowrap"
                            }
                            title={spot.filterDescription}
                          >
                            {isRollSubRow ? `↳ ${spot.name}` : spot.name}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-semibold border whitespace-nowrap ${categoryPillClass}`}
                          >
                            {spot.category}
                          </span>
                        </div>
                        <div
                          className={`text-[10px] text-slate-500 mt-0.5 flex items-center gap-1.5 ${
                            isRollSubRow ? "pl-3" : ""
                          }`}
                        >
                          <span className="font-mono text-slate-400 font-medium whitespace-nowrap">
                            {spot.hands.toLocaleString()} manos
                          </span>
                          {spot.filterDescription && (
                            <span className="truncate max-w-[260px]" title={spot.filterDescription}>
                              · {spot.filterDescription}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* 2. Frec. */}
                      <td
                        className={`py-3 px-2.5 text-right font-mono whitespace-nowrap border-l border-slate-800/50 ${
                          freqStatus === "OPTIMAL"
                            ? "text-emerald-400 font-semibold"
                            : freqStatus === "LOW"
                            ? "text-amber-300 font-semibold"
                            : freqStatus === "HIGH"
                            ? "text-sky-300 font-semibold"
                            : "text-slate-300"
                        }`}
                      >
                        {freqPct.toFixed(2)}%
                      </td>

                      {/* 3. Frec. óptima */}
                      <td className="py-3 px-2.5 text-right font-mono text-slate-400 whitespace-nowrap">
                        {freqRange ? (
                          `${freqRange[0].toFixed(2)}–${freqRange[1].toFixed(2)}%`
                        ) : (
                          <span className="text-slate-600">—</span>
                        )}
                      </td>

                      {/* 4. Dif Frecuencia */}
                      <td className="py-3 px-2.5 text-right font-mono whitespace-nowrap">
                        {freqDiff !== null ? (
                          freqDiff === 0 ? (
                            <span className="text-emerald-400 text-[11px] font-semibold">
                              En rango
                            </span>
                          ) : (
                            <span
                              className={`font-semibold ${
                                freqDiff < 0 ? "text-amber-300" : "text-sky-300"
                              }`}
                              title={
                                freqDiff < 0
                                  ? `Te faltan ${Math.abs(freqDiff).toFixed(2)} pp para entrar al rango óptimo`
                                  : `Estás ${freqDiff.toFixed(2)} pp por encima del rango óptimo`
                              }
                            >
                              {formatSigned(freqDiff, "%")}
                            </span>
                          )
                        ) : (
                          <span className="text-slate-600">—</span>
                        )}
                      </td>

                      {/* 5. bb/100 Actual */}
                      <td className="py-3 px-2.5 text-right font-mono whitespace-nowrap border-l border-slate-800/50">
                        <div className="flex flex-col items-end">
                          <div className="flex items-center gap-1">
                            <span
                              className={`font-bold ${
                                actualVal >= 0 ? "text-emerald-400" : "text-rose-400"
                              }`}
                            >
                              {formatSigned(actualVal)}
                            </span>
                            {comparison.isFiltered && deltaSample !== 0 && (
                              <span
                                className={`text-[10px] font-semibold ${
                                  deltaSample > 0 ? "text-emerald-400" : "text-rose-400"
                                }`}
                              >
                                ({deltaSample > 0 ? `+${deltaSample}` : deltaSample})
                              </span>
                            )}
                          </div>
                          <span className="text-[10px] text-slate-500">
                            {secondaryLabel}: {formatSigned(secondaryVal)}
                          </span>
                        </div>
                      </td>

                      {/* 6. bb/100 Óptimo */}
                      <td className="py-3 px-2.5 text-right font-mono font-semibold text-slate-300 whitespace-nowrap">
                        {hasTarget ? (
                          targetBb > 0 ? `+${targetBb}` : targetBb
                        ) : (
                          <span className="text-slate-600">—</span>
                        )}
                      </td>

                      {/* 7. Dif bb/100 */}
                      <td className="py-3 px-2.5 text-right font-mono whitespace-nowrap">
                        {hasTarget && spot.hands > 0 && bbDiff !== null ? (
                          <span
                            className={`font-bold ${
                              bbDiff >= 0
                                ? "text-emerald-400"
                                : bbDiff >= -35
                                ? "text-amber-300"
                                : "text-rose-400"
                            }`}
                          >
                            {formatSigned(bbDiff)}
                          </span>
                        ) : (
                          <span className="text-slate-600">—</span>
                        )}
                      </td>

                      {/* 8. Impacto Global Combinado (Frecuencia + Juego) */}
                      <td className="py-3 px-3 text-right font-mono whitespace-nowrap border-l border-slate-800/50">
                        {combinedGlobalImpact !== null ? (
                          <div className="flex flex-col items-end gap-1">
                            <span
                              className={`font-bold text-xs ${
                                combinedGlobalImpact >= 0
                                  ? "text-emerald-400"
                                  : combinedGlobalImpact >= -0.35
                                  ? "text-amber-300"
                                  : "text-rose-400"
                              }`}
                              title={
                                combinedGlobalImpact >= 0
                                  ? `Estás +${combinedGlobalImpact.toFixed(2)} bb/100 globales por encima del óptimo combinado`
                                  : `Potencial de mejora combinado: +${Math.abs(combinedGlobalImpact).toFixed(2)} bb/100 globales`
                              }
                            >
                              {formatSigned(combinedGlobalImpact)} bb/100
                            </span>
                            {adjustAction && (
                              <span
                                className={`px-1.5 py-0.5 rounded text-[9px] font-sans font-semibold border ${
                                  adjustAction === "BOTH"
                                    ? "bg-rose-500/15 text-rose-300 border-rose-500/30"
                                    : adjustAction === "PLAY"
                                    ? "bg-orange-500/15 text-orange-300 border-orange-500/30"
                                    : adjustAction === "FREQ"
                                    ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
                                    : "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                                }`}
                              >
                                {adjustAction === "BOTH"
                                  ? "Ajustar Ambos"
                                  : adjustAction === "PLAY"
                                  ? "Ajustar Juego"
                                  : adjustAction === "FREQ"
                                  ? freqDiff !== null && freqDiff > 0
                                    ? "Bajar Frec."
                                    : "Subir Frec."
                                  : "En Objetivo"}
                              </span>
                            )}
                            <span className="text-[10px] text-slate-500">
                              Frec {formatSigned(freqImpactGlobal ?? 0)} · Juego{" "}
                              {formatSigned(playImpactGlobal ?? 0)}
                            </span>
                          </div>
                        ) : adjustAction ? (
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-sans font-semibold border ${
                              adjustAction === "FREQ"
                                ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
                                : "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                            }`}
                          >
                            {adjustAction === "FREQ"
                              ? freqDiff !== null && freqDiff > 0
                                ? "Bajar Frec."
                                : "Subir Frec."
                              : "En Objetivo"}
                          </span>
                        ) : (
                          <span className="text-slate-600">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="mt-3 text-[11px] text-slate-500 leading-relaxed">
              <span className="text-slate-400 font-semibold">Impacto Global:</span>{" "}
              combina el efecto de <span className="text-cyan-300">Frecuencia</span> +{" "}
              <span className="text-indigo-300">Juego</span> en tu winrate total (bb/100). Negativo = potencial de mejora si alcanzas el óptimo; positivo = cuánto estás por encima. En spots defensivos (BB Defend, Call 3-Bet) la frecuencia se pondera contra el coste de foldear preflop.
            </p>
          </>
        )}
      </div>

      {/* ---------------- POSITION TABLE ---------------- */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-5 sm:p-6 overflow-x-auto">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base sm:text-lg font-bold text-white">
            Rendimiento por Posición
          </h3>
        </div>

        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-800 text-slate-400 text-[11px]">
              <th className="py-3 px-3">Posición</th>
              <th className="py-3 px-3">Manos</th>
              <th className="py-3 px-3">VPIP (GTO)</th>
              <th className="py-3 px-3">PFR (GTO)</th>
              <th className="py-3 px-3">RFI %</th>
              <th className="py-3 px-3">3-Bet %</th>
              <th className="py-3 px-3">Cold Call %</th>
              <th className="py-3 px-3">Flop C-Bet</th>
              <th className="py-3 px-3">Winrate (bb/100)</th>
              <th className="py-3 px-3 text-right">Tabla</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {positionsOrder.map((pos) => {
              const st = currentSummary.positions[pos];
              const baseSt = baselineSummary.positions[pos];
              const gto = GTO_6MAX_TARGETS[pos];

              const vpipLow = st.vpip < gto.vpipRange[0] - 2;
              const coldCallHigh = st.coldCall > gto.coldCallMax + 2;
              const threeBetLow =
                pos !== "UTG" && st.threeBet < gto.threeBetRange[0] - 1.5;

              const deltaBb =
                comparison.isFiltered && baseSt
                  ? Number((st.bb100 - baseSt.bb100).toFixed(1))
                  : 0;

              return (
                <tr
                  key={pos}
                  className="hover:bg-slate-800/40 transition-colors group"
                >
                  <td className="py-3.5 px-3 font-bold text-white">
                    <span className="px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700">
                      {pos}
                    </span>
                  </td>
                  <td className="py-3.5 px-3 text-slate-300 font-medium">
                    {st.hands.toLocaleString()}
                  </td>
                  <td className="py-3.5 px-3">
                    <span
                      className={`font-medium ${
                        vpipLow ? "text-amber-400" : "text-white"
                      }`}
                    >
                      {st.vpip}%
                    </span>{" "}
                    <span className="text-slate-500 text-[11px]">
                      ({gto.vpipRange[0]}-{gto.vpipRange[1]}%)
                    </span>
                  </td>
                  <td className="py-3.5 px-3">
                    <span className="font-medium text-white">{st.pfr}%</span>{" "}
                    <span className="text-slate-500 text-[11px]">
                      ({gto.pfrRange[0]}-{gto.pfrRange[1]}%)
                    </span>
                  </td>
                  <td className="py-3.5 px-3 font-medium text-slate-200">
                    {pos === "BB" ? "—" : `${st.rfi}%`}
                  </td>
                  <td className="py-3.5 px-3">
                    <span
                      className={`font-medium ${
                        threeBetLow ? "text-rose-400" : "text-emerald-400"
                      }`}
                    >
                      {pos === "UTG" ? "—" : `${st.threeBet}%`}
                    </span>
                  </td>
                  <td className="py-3.5 px-3">
                    <span
                      className={`font-medium ${
                        coldCallHigh ? "text-rose-400" : "text-slate-200"
                      }`}
                    >
                      {st.coldCall}%
                    </span>
                  </td>
                  <td className="py-3.5 px-3 font-semibold text-slate-200">
                    {st.cbetFlop}%
                  </td>
                  <td className="py-3.5 px-3">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`font-bold ${
                          st.bb100 >= gto.targetBb100
                            ? "text-emerald-400"
                            : "text-amber-400"
                        }`}
                      >
                        {st.bb100 > 0 ? `+${st.bb100}` : st.bb100} bb/100
                      </span>
                      {comparison.isFiltered && deltaBb !== 0 && (
                        <span
                          className={`text-[10px] font-semibold ${
                            deltaBb > 0 ? "text-emerald-400" : "text-rose-400"
                          }`}
                        >
                          ({deltaBb > 0 ? `+${deltaBb}` : deltaBb})
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-3.5 px-3 text-right">
                    <button
                      onClick={() =>
                        onOpenPreflopScenario(positionToScenarioMap[pos])
                      }
                      className="px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500 text-rose-300 hover:text-white border border-slate-700 font-medium transition-all"
                    >
                      Ver Rango
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
