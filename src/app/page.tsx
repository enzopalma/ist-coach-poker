"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  DEMO_PT4_DATABASE,
  Pt4DatabaseSummary,
  SampleFilterState,
} from "@/data/pt4Analytics";
import {
  ALL_SPOTS,
  OVERRIDES_KEY,
  RangeOverride,
  applyOverride,
} from "@/data/spots";
import RangeMatrix13x13 from "@/components/RangeMatrix13x13";
import QuickSpotBar from "@/components/QuickSpotBar";
import RangeImportModal from "@/components/RangeImportModal";
import PostflopExplorer from "@/components/PostflopExplorer";
import Pt4AnalyticsDashboard from "@/components/Pt4AnalyticsDashboard";
import StudyRoomTrainer from "@/components/StudyRoomTrainer";
import WarmupRoutine from "@/components/WarmupRoutine";
import HandAnalysisLab from "@/components/HandAnalysisLab";
import SessionCooldown from "@/components/SessionCooldown";
import BankrollTracker from "@/components/BankrollTracker";
import ExploitGuide from "@/components/ExploitGuide";
import Pt4ConnectionModal from "@/components/Pt4ConnectionModal";
import {
  ActiveSessionState,
  PendingCooldownSession,
  SavedSessionRecord,
  SessionQuality,
  computeLiveSessionMetrics,
  createInitialSessionState,
  extractPt4Anchor,
  flushTableSegment,
  formatClock,
  getElapsedSeconds,
  isLivePt4Source,
  loadActiveSession,
  loadPendingCooldown,
  loadSessionHistory,
  persistActiveSession,
  persistPendingCooldown,
  persistSessionHistory,
} from "@/lib/sessionTracker";
import {
  Timer,
  Coffee,
  FileSearch,
  BarChart3,
  Grid,
  Compass,
  Crosshair,
  Coins,
  Brain,
  Database,
  Menu,
  X,
  Sparkles,
} from "lucide-react";

type MainTab =
  | "WARMUP"
  | "COOLDOWN"
  | "HAND_ANALYSIS"
  | "PT4_LEAKS"
  | "PREFLOP"
  | "POSTFLOP"
  | "EXPLOITS"
  | "BANKROLL"
  | "STUDY_ROOM";

export default function HomePage() {
  const [activeTab, setActiveTab] = useState<MainTab>("WARMUP");
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const [selectedScenarioId, setSelectedScenarioId] = useState<string>("BTN_RFI");
  const [selectedPostflopSpotId, setSelectedPostflopSpotId] = useState<string>(
    "BTN_VS_BB_SRP_AK7R"
  );
  const [selectedStudySpotId, setSelectedStudySpotId] = useState<string | null>(null);

  const [dbSummary, setDbSummary] = useState<Pt4DatabaseSummary>(DEMO_PT4_DATABASE);
  const [baselineSummary, setBaselineSummary] = useState<Pt4DatabaseSummary>(DEMO_PT4_DATABASE);
  const [sampleFilter, setSampleFilter] = useState<SampleFilterState>({ preset: "ALL_TIME" });
  const [isDbModalOpen, setIsDbModalOpen] = useState(false);

  // Sincronización en vivo PT4
  const [isLiveActive, setIsLiveActive] = useState(false);
  const [lastLiveSyncTime, setLastLiveSyncTime] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [dataMode, setDataMode] = useState<"AUTO" | "LOCAL" | "CLOUD">("AUTO");
  const [cloudNeedsAuth, setCloudNeedsAuth] = useState(false);
  const sampleFilterRef = useRef<SampleFilterState>(sampleFilter);
  const dataModeRef = useRef<"AUTO" | "LOCAL" | "CLOUD">(dataMode);
  const inFlightRef = useRef(false);

  useEffect(() => {
    sampleFilterRef.current = sampleFilter;
  }, [sampleFilter]);

  useEffect(() => {
    dataModeRef.current = dataMode;
  }, [dataMode]);

  // Rangos importados por el usuario
  const [overrides, setOverrides] = useState<Record<string, RangeOverride>>({});
  const [isImportOpen, setIsImportOpen] = useState(false);

  // Sesión en vivo & tracking real de manos (persistido entre pestañas y recargas)
  const [liveSession, setLiveSession] = useState<ActiveSessionState>(() =>
    createInitialSessionState()
  );
  const [sessionHistory, setSessionHistory] = useState<SavedSessionRecord[]>([]);
  const [pendingCooldown, setPendingCooldown] = useState<PendingCooldownSession | null>(null);
  const [sessionNowMs, setSessionNowMs] = useState<number>(() => Date.now());
  const sessionHydratedRef = useRef(false);

  function formatNowTime() {
    return new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  }

  function handleSelectDatabase(newDb: Pt4DatabaseSummary) {
    setDbSummary(newDb);
    if (!newDb.samplePreset || newDb.samplePreset === "ALL_TIME") {
      setBaselineSummary(newDb);
    }
    if (newDb.source === "POSTGRES_LIVE") {
      setDataMode("LOCAL");
      dataModeRef.current = "LOCAL";
      setCloudNeedsAuth(false);
      setLiveError(null);
      setIsLiveActive(true);
      setLastLiveSyncTime(formatNowTime());
    } else if (newDb.source === "SUPABASE_CLOUD") {
      setDataMode("CLOUD");
      dataModeRef.current = "CLOUD";
      setCloudNeedsAuth(false);
      setLiveError(null);
      setIsLiveActive(true);
      setLastLiveSyncTime(formatNowTime());
    } else {
      setIsLiveActive(false);
      setLiveError(null);
    }
    try {
      localStorage.setItem("ist-coach-current-db", JSON.stringify(newDb));
    } catch {}
  }

  const fetchFromCloud = useCallback(
    async (filterToUse: SampleFilterState): Promise<"OK" | "AUTH" | "NOT_CONFIGURED" | "ERROR"> => {
      try {
        const params = new URLSearchParams({
          preset: filterToUse.preset,
          includeBaseline: filterToUse.preset !== "ALL_TIME" ? "1" : "0",
        });
        const res = await fetch(`/api/pt4/cloud?${params.toString()}`, {
          method: "GET",
          cache: "no-store",
        });
        const data = await res.json();
        if (res.status === 401 && data.requiresAuth) {
          setCloudNeedsAuth(true);
          setDataMode("CLOUD");
          dataModeRef.current = "CLOUD";
          setLiveError(null);
          return "AUTH";
        }
        if (data.notConfigured) {
          return "NOT_CONFIGURED";
        }
        if (data.ok && data.summary) {
          setDbSummary(data.summary);
          if (data.baseline) {
            setBaselineSummary(data.baseline);
          } else if (filterToUse.preset === "ALL_TIME") {
            setBaselineSummary(data.summary);
          }
          setCloudNeedsAuth(false);
          setDataMode("CLOUD");
          dataModeRef.current = "CLOUD";
          setLiveError(null);
          setLastLiveSyncTime(formatNowTime());
          try {
            if (filterToUse.preset === "ALL_TIME") {
              localStorage.setItem("ist-coach-current-db", JSON.stringify(data.summary));
            }
          } catch {}
          return "OK";
        }
        setLiveError(data.error || "No se pudo leer tu snapshot desde Supabase.");
        return "ERROR";
      } catch {
        setLiveError("Error de red al consultar Supabase Cloud.");
        return "ERROR";
      }
    },
    []
  );

  const refreshLiveStats = useCallback(
    async (filterOverride?: SampleFilterState): Promise<boolean> => {
      if (inFlightRef.current) return false;
      inFlightRef.current = true;
      const activeFilter = filterOverride || sampleFilterRef.current;

      try {
        setIsRefreshing(true);

        // Si ya estamos en modo CLOUD (ej: PC del trabajo / Vercel), consultar Supabase directo
        if (dataModeRef.current === "CLOUD") {
          const cloudResult = await fetchFromCloud(activeFilter);
          return cloudResult === "OK";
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
            action: "fetch_stats",
            sampleFilter: activeFilter,
            includeBaseline: activeFilter.preset !== "ALL_TIME",
          }),
        });
        const data = await res.json();
        if (data.ok && data.summary) {
          setDbSummary(data.summary);
          if (data.baseline) {
            setBaselineSummary(data.baseline);
          } else if (activeFilter.preset === "ALL_TIME") {
            setBaselineSummary(data.summary);
          }
          setDataMode("LOCAL");
          dataModeRef.current = "LOCAL";
          setCloudNeedsAuth(false);
          setLiveError(null);
          setLastLiveSyncTime(formatNowTime());
          try {
            if (activeFilter.preset === "ALL_TIME") {
              localStorage.setItem("ist-coach-current-db", JSON.stringify(data.summary));
            }
          } catch {}
          return true;
        }

        // En modo AUTO (inicio de la app), si PostgreSQL local no responde, intentar Supabase Cloud
        if (dataModeRef.current === "AUTO") {
          const cloudResult = await fetchFromCloud(activeFilter);
          if (cloudResult === "OK") return true;
          if (cloudResult === "AUTH") return false;
        }

        setLiveError(data.error || "No se pudo leer la base de datos de PT4.");
        return false;
      } catch {
        if (dataModeRef.current === "AUTO") {
          const cloudResult = await fetchFromCloud(activeFilter);
          if (cloudResult === "OK") return true;
          if (cloudResult === "AUTH") return false;
        }
        setLiveError(
          "No hay conexión con /api/pt4 local ni con Supabase Cloud."
        );
        return false;
      } finally {
        setIsRefreshing(false);
        inFlightRef.current = false;
      }
    },
    [fetchFromCloud]
  );

  async function handleUnlockCloud(token: string): Promise<{ ok: boolean; error?: string }> {
    try {
      const res = await fetch("/api/pt4/cloud", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "unlock", token }),
      });
      const data = await res.json();
      if (!data.ok) {
        return { ok: false, error: data.error || "Clave incorrecta." };
      }
      setCloudNeedsAuth(false);
      setDataMode("CLOUD");
      dataModeRef.current = "CLOUD";
      const ok = await refreshLiveStats(sampleFilterRef.current);
      if (ok) setIsLiveActive(true);
      return { ok: true };
    } catch {
      return { ok: false, error: "Error de conexión al validar la clave." };
    }
  }

  // Al cambiar filtro de muestra, consultar PostgreSQL local o Supabase Cloud
  function handleFilterChange(nextFilter: SampleFilterState) {
    setSampleFilter(nextFilter);
    sampleFilterRef.current = nextFilter;
    if (
      isLiveActive ||
      dbSummary.source === "POSTGRES_LIVE" ||
      dbSummary.source === "SUPABASE_CLOUD"
    ) {
      void refreshLiveStats(nextFilter);
    }
  }

  // Polling: cada 5s en local PT4, cada 30s en Supabase Cloud
  useEffect(() => {
    if (!isLiveActive) return;
    const ms = dataMode === "CLOUD" ? 30000 : 5000;
    const interval = setInterval(() => {
      void refreshLiveStats();
    }, ms);
    return () => clearInterval(interval);
  }, [isLiveActive, dataMode, refreshLiveStats]);

  // Carga inicial y auto-conexión a PokerTracker 4 local
  useEffect(() => {
    try {
      const savedDb = localStorage.getItem("ist-coach-current-db");
      if (savedDb) {
        const parsed = JSON.parse(savedDb);
        setDbSummary(parsed);
        setBaselineSummary(parsed);
      }

      const saved = localStorage.getItem(OVERRIDES_KEY);
      if (saved) setOverrides(JSON.parse(saved));
      const last = localStorage.getItem("ist-coach-last-spot");
      if (last && ALL_SPOTS.some((s) => s.id === last)) setSelectedScenarioId(last);

      setLiveSession(loadActiveSession());
      setSessionHistory(loadSessionHistory());
      setPendingCooldown(loadPendingCooldown());
      setSessionNowMs(Date.now());
      sessionHydratedRef.current = true;
    } catch {
      sessionHydratedRef.current = true;
    }

    // Intentar conexión automática al PostgreSQL local de PT4 al abrir la app
    void refreshLiveStats({ preset: "ALL_TIME" }).then((connected) => {
      if (connected) {
        setIsLiveActive(true);
      }
    });
  }, [refreshLiveStats]);

  useEffect(() => {
    try {
      localStorage.setItem("ist-coach-last-spot", selectedScenarioId);
    } catch {
      /* ignorar */
    }
  }, [selectedScenarioId]);

  // Persistir sesión en vivo cuando cambia
  useEffect(() => {
    if (!sessionHydratedRef.current) return;
    persistActiveSession(liveSession);
  }, [liveSession]);

  // Tick del reloj basado en timestamps (sin drift aunque la pestaña esté en segundo plano)
  useEffect(() => {
    if (!liveSession.isRunning) return;
    setSessionNowMs(Date.now());
    const interval = setInterval(() => {
      setSessionNowMs(Date.now());
    }, 1000);
    const onVisChange = () => {
      if (!document.hidden) setSessionNowMs(Date.now());
    };
    document.addEventListener("visibilitychange", onVisChange);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisChange);
    };
  }, [liveSession.isRunning]);

  // Sincronizar manos reales, resultados BB y cantidad de mesas abiertas desde PT4
  useEffect(() => {
    if (!sessionHydratedRef.current) return;
    const currentAnchor = extractPt4Anchor(baselineSummary);
    if (!currentAnchor) return;

    const liveTables = dbSummary.activeTablesLive ?? baselineSummary.activeTablesLive ?? 0;
    const now = Date.now();

    setLiveSession((prev) => {
      const prevAnchor = prev.lastPt4Anchor;
      const sameStream =
        prevAnchor &&
        prevAnchor.source === currentAnchor.source &&
        prevAnchor.playerName === currentAnchor.playerName;

      // Si el reloj está pausado, solo actualizar el ancla y el conteo actual de mesas (sin acumular tiempo)
      if (!prev.isRunning) {
        const nextTables = prev.manualTableOverride ? prev.currentTables : liveTables;
        if (
          sameStream &&
          prevAnchor.totalHands === currentAnchor.totalHands &&
          prevAnchor.totalBbWon === currentAnchor.totalBbWon &&
          prev.currentTables === nextTables
        ) {
          return prev;
        }
        return {
          ...prev,
          currentTables: nextTables,
          lastPt4Anchor: currentAnchor,
        };
      }

      // Si el reloj está corriendo y cambió el número de mesas activas en PT4, cerrar tramo anterior e iniciar el nuevo
      let nextState = prev;
      if (!prev.manualTableOverride && liveTables !== prev.currentTables) {
        const flushed = flushTableSegment(prev, now, true);
        nextState = {
          ...flushed,
          currentTables: liveTables,
        };
      }

      // Si aún no había ancla o cambió la fuente/jugador, anclar ahora sin sumar saltos falsos
      if (!sameStream) {
        return {
          ...nextState,
          lastPt4Anchor: currentAnchor,
        };
      }

      const deltaHands = Math.max(0, currentAnchor.totalHands - prevAnchor.totalHands);
      const deltaBb =
        deltaHands > 0 ? Number((currentAnchor.totalBbWon - prevAnchor.totalBbWon).toFixed(2)) : 0;
      const deltaEvBb =
        deltaHands > 0 ? Number((currentAnchor.totalEvBbWon - prevAnchor.totalEvBbWon).toFixed(2)) : 0;
      const deltaUsd =
        deltaHands > 0 ? Number((currentAnchor.netWonUsd - prevAnchor.netWonUsd).toFixed(2)) : 0;

      if (deltaHands === 0 && nextState === prev) {
        return prev;
      }

      return {
        ...nextState,
        pt4Hands: nextState.pt4Hands + deltaHands,
        pt4BbWon: Number((nextState.pt4BbWon + deltaBb).toFixed(2)),
        pt4EvBbWon: Number((nextState.pt4EvBbWon + deltaEvBb).toFixed(2)),
        pt4NetWonUsd: Number((nextState.pt4NetWonUsd + deltaUsd).toFixed(2)),
        lastPt4Anchor: deltaHands > 0 ? currentAnchor : prevAnchor,
      };
    });
  }, [baselineSummary, dbSummary.activeTablesLive, dbSummary.syncedAt]);

  const liveMetrics = useMemo(
    () => computeLiveSessionMetrics(liveSession, sessionNowMs),
    [liveSession, sessionNowMs]
  );

  function handleToggleSessionTimer() {
    const now = Date.now();
    setSessionNowMs(now);

    if (liveSession.isRunning) {
      // Pausar: consolidar segundos de reloj y tramo actual de mesas abiertas
      const elapsed = getElapsedSeconds(liveSession, now);
      setLiveSession((prev) => {
        const flushed = flushTableSegment(prev, now, false);
        return {
          ...flushed,
          isRunning: false,
          accumulatedSeconds: elapsed,
          segmentStartedAtMs: null,
        };
      });
    } else {
      // Iniciar / Reanudar: anclar PT4 actual, leer mesas abiertas y activar polling
      const currentAnchor = extractPt4Anchor(baselineSummary);
      const liveTables = dbSummary.activeTablesLive ?? baselineSummary.activeTablesLive ?? 0;

      setLiveSession((prev) => {
        const resolvedTables = prev.manualTableOverride
          ? prev.currentTables
          : currentAnchor
          ? liveTables
          : prev.currentTables > 0
          ? prev.currentTables
          : 4;

        return {
          ...prev,
          isRunning: true,
          startedAtIso: prev.startedAtIso || new Date(now).toISOString(),
          segmentStartedAtMs: now,
          currentTables: resolvedTables,
          tableSegmentStartedAtMs: now,
          lastPt4Anchor: currentAnchor ?? prev.lastPt4Anchor,
        };
      });

      if (!isLiveActive) {
        void refreshLiveStats().then((connected) => {
          if (connected) setIsLiveActive(true);
        });
      } else {
        void refreshLiveStats();
      }
    }
  }

  function handleResetSession() {
    const currentAnchor = extractPt4Anchor(baselineSummary);
    const liveTables = dbSummary.activeTablesLive ?? baselineSummary.activeTablesLive ?? 0;
    setLiveSession({
      ...createInitialSessionState(currentAnchor ? liveTables : 0),
      lastPt4Anchor: currentAnchor,
    });
  }

  function handleSetCurrentTables(tables: number) {
    const clamped = Math.max(0, Math.min(24, Math.round(tables)));
    const now = Date.now();
    setSessionNowMs(now);
    setLiveSession((prev) => {
      const flushed = prev.isRunning ? flushTableSegment(prev, now, true) : prev;
      return {
        ...flushed,
        currentTables: clamped,
        manualTableOverride: true,
      };
    });
  }

  function handleUseAutoPt4Tables() {
    const liveTables = dbSummary.activeTablesLive ?? baselineSummary.activeTablesLive ?? 0;
    const now = Date.now();
    setSessionNowMs(now);
    setLiveSession((prev) => {
      const flushed = prev.isRunning ? flushTableSegment(prev, now, true) : prev;
      return {
        ...flushed,
        currentTables: liveTables,
        manualTableOverride: false,
      };
    });
  }

  function handleAdjustManualHands(delta: number) {
    setLiveSession((prev) => {
      const nextTotal = Math.max(0, prev.pt4Hands + prev.manualHandsOffset + delta);
      return {
        ...prev,
        manualHandsOffset: nextTotal - prev.pt4Hands,
      };
    });
  }

  function handleFinishSessionToCooldown() {
    const now = Date.now();
    const metrics = computeLiveSessionMetrics(liveSession, now);
    const hasPt4Bb = liveSession.pt4Hands > 0;
    const resolvedBbWon = hasPt4Bb ? liveSession.pt4BbWon : null;
    const resolvedEvBbWon = hasPt4Bb ? liveSession.pt4EvBbWon : null;
    const resolvedBb100 =
      resolvedBbWon !== null && metrics.totalHands > 0
        ? Number(((resolvedBbWon / metrics.totalHands) * 100).toFixed(1))
        : null;
    const resolvedEvBb100 =
      resolvedEvBbWon !== null && metrics.totalHands > 0
        ? Number(((resolvedEvBbWon / metrics.totalHands) * 100).toFixed(1))
        : null;

    const source: PendingCooldownSession["source"] = isLivePt4Source(baselineSummary.source)
      ? baselineSummary.source
      : "MANUAL";

    const breakdownRecord: Record<string, number> = {};
    for (const entry of metrics.tableBreakdown) {
      breakdownRecord[String(entry.tables)] = entry.seconds;
    }

    const pending: PendingCooldownSession = {
      id: `sess-${now}`,
      startedAtIso:
        liveSession.startedAtIso || new Date(now - metrics.elapsedSeconds * 1000).toISOString(),
      endedAtIso: new Date(now).toISOString(),
      durationSeconds: Math.max(1, metrics.elapsedSeconds),
      hands: metrics.totalHands,
      handsPerHour: metrics.handsPerHour,
      avgTables: metrics.avgTables,
      tableTimeBreakdown: Object.keys(breakdownRecord).length > 0 ? breakdownRecord : undefined,
      bbWon: resolvedBbWon,
      evBbWon: resolvedEvBbWon,
      bb100: resolvedBb100,
      evBb100: resolvedEvBb100,
      netWonUsd: hasPt4Bb ? liveSession.pt4NetWonUsd : null,
      source,
    };

    setPendingCooldown(pending);
    persistPendingCooldown(pending);
    handleResetSession();
    setActiveTab("COOLDOWN");
  }

  function handleCompleteCooldown(payload: {
    sessionId?: string;
    gameQuality: SessionQuality;
    respectedPlan: boolean;
    bbResult: number | null;
    durationMinutes: number;
    notes: string;
  }) {
    if (pendingCooldown) {
      const hands = pendingCooldown.hands;
      const resolvedBbWon = payload.bbResult !== null ? payload.bbResult : pendingCooldown.bbWon;
      const resolvedBb100 =
        resolvedBbWon !== null && hands > 0
          ? Number(((resolvedBbWon / hands) * 100).toFixed(1))
          : pendingCooldown.bb100;

      const savedRecord: SavedSessionRecord = {
        ...pendingCooldown,
        bbWon: resolvedBbWon,
        bb100: resolvedBb100,
        gameQuality: payload.gameQuality,
        respectedPlan: payload.respectedPlan,
        notes: payload.notes.trim() || undefined,
      };

      const nextHistory = [savedRecord, ...sessionHistory];
      setSessionHistory(nextHistory);
      persistSessionHistory(nextHistory);
      setPendingCooldown(null);
      persistPendingCooldown(null);
    }
  }

  function handleDiscardPendingCooldown() {
    setPendingCooldown(null);
    persistPendingCooldown(null);
  }

  function handleAddManualHistoryRecord(record: SavedSessionRecord) {
    const nextHistory = [record, ...sessionHistory];
    setSessionHistory(nextHistory);
    persistSessionHistory(nextHistory);
  }

  function handleDeleteHistoryRecord(id: string) {
    const nextHistory = sessionHistory.filter((r) => r.id !== id);
    setSessionHistory(nextHistory);
    persistSessionHistory(nextHistory);
  }

  function saveOverrides(next: Record<string, RangeOverride>) {
    setOverrides(next);
    try {
      localStorage.setItem(OVERRIDES_KEY, JSON.stringify(next));
    } catch {
      /* ignorar */
    }
  }

  const spots = useMemo(
    () => ALL_SPOTS.map((s) => (overrides[s.id] ? applyOverride(s, overrides[s.id]) : s)),
    [overrides]
  );

  const activeScenario = spots.find((s) => s.id === selectedScenarioId) || spots[0];

  function handleJumpToPreflopScenario(scenarioId: string) {
    const found = spots.find((s) => s.id === scenarioId);
    if (found) {
      setSelectedScenarioId(found.id);
      setActiveTab("PREFLOP");
    }
  }

  function handleJumpToPostflopSpot(spotId: string) {
    setSelectedPostflopSpotId(spotId);
    setActiveTab("POSTFLOP");
  }

  function selectTab(tab: MainTab) {
    setActiveTab(tab);
    setIsMobileMenuOpen(false);
  }

  return (
    <div className="min-h-screen flex bg-slate-950 text-slate-100">
      {/* Mobile Drawer Overlay */}
      {isMobileMenuOpen && (
        <div
          onClick={() => setIsMobileMenuOpen(false)}
          className="fixed inset-0 bg-black/70 z-40 md:hidden"
        />
      )}

      {/* Sidebar Fija Izquierda */}
      <aside
        className={`fixed md:sticky top-0 left-0 z-50 md:z-10 h-screen w-64 bg-slate-950 border-r border-slate-800 flex flex-col justify-between shrink-0 transition-transform duration-200 ease-in-out ${
          isMobileMenuOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"
        }`}
      >
        {/* Encabezado Logo */}
        <div>
          <div className="p-4 border-b border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <svg width="34" height="34" viewBox="0 0 40 40" aria-label="IST Coach" className="shrink-0">
                <defs>
                  <mask id="istMoonMask">
                    <rect width="40" height="40" fill="white" />
                    <circle cx="27" cy="16" r="13" fill="black" />
                  </mask>
                </defs>
                <circle cx="20" cy="20" r="16" fill="#cbd5e1" mask="url(#istMoonMask)" />
                <g transform="translate(20.5 11) scale(0.62)">
                  <path
                    d="M12 2C12 2 4 9 4 14a4 4 0 0 0 7 2.5L10 22h4l-1-5.5a4 4 0 0 0 7-2.5C20 9 12 2 12 2z"
                    fill="#f43f5e"
                  />
                </g>
              </svg>
              <div>
                <span className="font-bold text-white text-sm tracking-tight block">IST COACH</span>
                <span className="text-[10px] text-slate-400 font-mono">Cash 6-Max 100bb</span>
              </div>
            </div>

            <button
              onClick={() => setIsMobileMenuOpen(false)}
              className="md:hidden text-slate-400 hover:text-white p-1"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Menú de Navegación Vertical */}
          <nav className="p-3 space-y-6 overflow-y-auto max-h-[calc(100vh-140px)]">
            {/* Grupo 1: Sesión en Vivo */}
            <div className="space-y-1">
              <span className="px-3 text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                Sesión en Vivo
              </span>

              <button
                onClick={() => selectTab("WARMUP")}
                className={`w-full px-3 py-2 rounded-lg text-xs font-medium transition-colors flex items-center justify-between gap-2 ${
                  activeTab === "WARMUP"
                    ? "bg-slate-800 text-white font-semibold"
                    : "text-slate-400 hover:text-white hover:bg-slate-900"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Timer className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Sesión & Reloj</span>
                </span>
                {liveSession.isRunning && (
                  <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-mono text-[10px] tabular-nums flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    {formatClock(liveMetrics.elapsedSeconds).compact}
                  </span>
                )}
              </button>

              <button
                onClick={() => selectTab("COOLDOWN")}
                className={`w-full px-3 py-2 rounded-lg text-xs font-medium transition-colors flex items-center justify-between gap-2 ${
                  activeTab === "COOLDOWN"
                    ? "bg-slate-800 text-white font-semibold"
                    : "text-slate-400 hover:text-white hover:bg-slate-900"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Coffee className="w-4 h-4 text-indigo-400 shrink-0" />
                  <span>Cool-down</span>
                </span>
                {pendingCooldown && (
                  <span className="px-1.5 py-0.5 rounded-md bg-indigo-500/20 text-indigo-300 border border-indigo-500/40 text-[10px] font-semibold flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 animate-pulse" />
                    Pendiente
                  </span>
                )}
              </button>
            </div>

            {/* Grupo 2: Estudio & Datos */}
            <div className="space-y-1">
              <span className="px-3 text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                Estudio & Datos
              </span>

              <button
                onClick={() => selectTab("HAND_ANALYSIS")}
                className={`w-full px-3 py-2 rounded-lg text-xs font-medium transition-colors flex items-center gap-2.5 ${
                  activeTab === "HAND_ANALYSIS"
                    ? "bg-slate-800 text-white font-semibold"
                    : "text-slate-400 hover:text-white hover:bg-slate-900"
                }`}
              >
                <FileSearch className="w-4 h-4 text-amber-400 shrink-0" />
                <span>Laboratorio de Manos</span>
              </button>

              <button
                onClick={() => selectTab("PT4_LEAKS")}
                className={`w-full px-3 py-2 rounded-lg text-xs font-medium transition-colors flex items-center gap-2.5 ${
                  activeTab === "PT4_LEAKS"
                    ? "bg-slate-800 text-white font-semibold"
                    : "text-slate-400 hover:text-white hover:bg-slate-900"
                }`}
              >
                <BarChart3 className="w-4 h-4 text-indigo-400 shrink-0" />
                <span>Leaks & Spots</span>
              </button>

              <button
                onClick={() => selectTab("PREFLOP")}
                className={`w-full px-3 py-2 rounded-lg text-xs font-medium transition-colors flex items-center gap-2.5 ${
                  activeTab === "PREFLOP"
                    ? "bg-slate-800 text-white font-semibold"
                    : "text-slate-400 hover:text-white hover:bg-slate-900"
                }`}
              >
                <Grid className="w-4 h-4 text-slate-400 shrink-0" />
                <span>Tablas Preflop</span>
              </button>

              <button
                onClick={() => selectTab("POSTFLOP")}
                className={`w-full px-3 py-2 rounded-lg text-xs font-medium transition-colors flex items-center gap-2.5 ${
                  activeTab === "POSTFLOP"
                    ? "bg-slate-800 text-white font-semibold"
                    : "text-slate-400 hover:text-white hover:bg-slate-900"
                }`}
              >
                <Compass className="w-4 h-4 text-teal-400 shrink-0" />
                <span>Estrategia Postflop</span>
              </button>

              <button
                onClick={() => selectTab("EXPLOITS")}
                className={`w-full px-3 py-2 rounded-lg text-xs font-medium transition-colors flex items-center gap-2.5 ${
                  activeTab === "EXPLOITS"
                    ? "bg-slate-800 text-white font-semibold"
                    : "text-slate-400 hover:text-white hover:bg-slate-900"
                }`}
              >
                <Crosshair className="w-4 h-4 text-amber-400 shrink-0" />
                <span>Guía de Exploits</span>
              </button>

              <button
                onClick={() => selectTab("BANKROLL")}
                className={`w-full px-3 py-2 rounded-lg text-xs font-medium transition-colors flex items-center gap-2.5 ${
                  activeTab === "BANKROLL"
                    ? "bg-slate-800 text-white font-semibold"
                    : "text-slate-400 hover:text-white hover:bg-slate-900"
                }`}
              >
                <Coins className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>Gestión de Banca</span>
              </button>

              <button
                onClick={() => selectTab("STUDY_ROOM")}
                className={`w-full px-3 py-2 rounded-lg text-xs font-medium transition-colors flex items-center gap-2.5 ${
                  activeTab === "STUDY_ROOM"
                    ? "bg-slate-800 text-white font-semibold"
                    : "text-slate-400 hover:text-white hover:bg-slate-900"
                }`}
              >
                <Brain className="w-4 h-4 text-rose-400 shrink-0" />
                <span>Sala de Estudio</span>
              </button>
            </div>
          </nav>
        </div>

        {/* Footer PT4 en el fondo de la barra lateral */}
        <div className="p-3 border-t border-slate-800 bg-slate-950">
          <button
            onClick={() => setIsDbModalOpen(true)}
            className="w-full p-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-left transition-colors flex items-center justify-between group"
            title="Configurar conexión con PokerTracker 4"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  dbSummary.source === "POSTGRES_LIVE"
                    ? "bg-emerald-400"
                    : dbSummary.source === "SUPABASE_CLOUD"
                    ? "bg-sky-400"
                    : "bg-indigo-400"
                }`}
              />
              <div className="min-w-0">
                <span className="text-[11px] font-semibold text-slate-200 block truncate">
                  {dbSummary.source === "POSTGRES_LIVE"
                    ? `${dbSummary.playerName} (Local)`
                    : dbSummary.source === "SUPABASE_CLOUD"
                    ? `${dbSummary.playerName} (Nube)`
                    : cloudNeedsAuth
                    ? "PT4 Nube (Bloqueado)"
                    : "PT4 Demo"}
                </span>
                <span className="text-[10px] text-slate-400 font-mono block">
                  {dbSummary.totalHands.toLocaleString()} manos
                </span>
              </div>
            </div>
            <Database className="w-3.5 h-3.5 text-slate-500 group-hover:text-indigo-400 transition-colors shrink-0" />
          </button>
        </div>
      </aside>

      {/* Área de Contenido Principal */}
      <div className="flex-1 flex flex-col min-w-0 overflow-y-auto">
        {/* Barra superior solo para Mobile */}
        <div className="md:hidden flex items-center justify-between p-3.5 bg-slate-950 border-b border-slate-800 sticky top-0 z-30">
          <div className="flex items-center gap-2">
            <span className="font-bold text-white text-sm">IST COACH</span>
          </div>
          <button
            onClick={() => setIsMobileMenuOpen(true)}
            className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-300"
          >
            <Menu className="w-5 h-5" />
          </button>
        </div>

        {/* Contenido Dinámico */}
        <main className="flex-1 max-w-[1440px] w-full mx-auto p-4 sm:p-6 lg:p-8">
          {activeTab === "WARMUP" && (
            <WarmupRoutine
              dbSummary={dbSummary}
              onOpenDbModal={() => setIsDbModalOpen(true)}
              liveSession={liveSession}
              liveMetrics={liveMetrics}
              sessionHistory={sessionHistory}
              pendingCooldown={pendingCooldown}
              onToggleTimer={handleToggleSessionTimer}
              onFinishSession={handleFinishSessionToCooldown}
              onGoToCooldown={() => setActiveTab("COOLDOWN")}
              onResetSession={handleResetSession}
              onSetCurrentTables={handleSetCurrentTables}
              onUseAutoPt4Tables={handleUseAutoPt4Tables}
              onAdjustManualHands={handleAdjustManualHands}
              onAddManualSession={handleAddManualHistoryRecord}
              onDeleteSession={handleDeleteHistoryRecord}
              onManualRefreshPt4={() => {
                void refreshLiveStats();
              }}
              isRefreshingPt4={isRefreshing}
            />
          )}

          {activeTab === "COOLDOWN" && (
            <SessionCooldown
              pendingSession={pendingCooldown}
              hasActiveLiveSession={
                liveSession.isRunning ||
                liveMetrics.elapsedSeconds > 0 ||
                liveMetrics.totalHands > 0
              }
              onCompleteCooldown={handleCompleteCooldown}
              onDiscardPending={handleDiscardPendingCooldown}
              onFinishLiveSessionNow={handleFinishSessionToCooldown}
              onGoToSession={() => setActiveTab("WARMUP")}
            />
          )}

          {activeTab === "HAND_ANALYSIS" && <HandAnalysisLab />}

          {activeTab === "PT4_LEAKS" && (
            <Pt4AnalyticsDashboard
              dbSummary={dbSummary}
              baselineSummary={baselineSummary}
              sampleFilter={sampleFilter}
              onSampleFilterChange={handleFilterChange}
              onOpenPreflopScenario={handleJumpToPreflopScenario}
              onOpenPostflopSpot={handleJumpToPostflopSpot}
              onOpenStudyRoom={(spotId) => {
                if (spotId) setSelectedStudySpotId(spotId);
                setActiveTab("STUDY_ROOM");
              }}
              onOpenDbModal={() => setIsDbModalOpen(true)}
              isLiveActive={isLiveActive}
              onToggleLive={() => {
                setIsLiveActive((prev) => {
                  const next = !prev;
                  if (next) void refreshLiveStats();
                  return next;
                });
              }}
              lastLiveSyncTime={lastLiveSyncTime}
              onManualRefresh={() => {
                void refreshLiveStats();
              }}
              isRefreshing={isRefreshing}
              liveError={liveError}
              cloudNeedsAuth={cloudNeedsAuth}
              onUnlockCloud={handleUnlockCloud}
            />
          )}

          {activeTab === "PREFLOP" && (
            <div className="space-y-4">
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
                <div className="flex items-center justify-between gap-3 mb-3">
                  <span className="text-[11px] text-slate-500">Visor Preflop · Cash 6-Max 100bb</span>
                  <button
                    onClick={() => setIsImportOpen(true)}
                    className="text-[11px] text-slate-400 hover:text-white border border-slate-700 rounded px-2 py-1"
                  >
                    Importar rango
                  </button>
                </div>

                <QuickSpotBar
                  spots={spots}
                  activeId={activeScenario.id}
                  importedIds={new Set(Object.keys(overrides))}
                  onSelect={setSelectedScenarioId}
                />

                <div className="flex items-baseline gap-3 mt-4 pt-3 border-t border-slate-800">
                  <h1 className="text-lg font-semibold text-white">{activeScenario.title}</h1>
                  <span className="text-xs text-slate-500">{activeScenario.sizing}</span>
                  <span className="text-[11px] text-slate-600 ml-auto">
                    {overrides[activeScenario.id] ? "Rango importado" : "Referencia aproximada"}
                  </span>
                </div>
              </div>

              <RangeMatrix13x13
                scenario={activeScenario}
                onSaveOverride={(ov) => saveOverrides({ ...overrides, [activeScenario.id]: ov })}
                onResetOverride={() => {
                  const next = { ...overrides };
                  delete next[activeScenario.id];
                  saveOverrides(next);
                }}
                isOverridden={!!overrides[activeScenario.id]}
              />

              <RangeImportModal
                isOpen={isImportOpen}
                spot={activeScenario}
                isImported={!!overrides[activeScenario.id]}
                onClose={() => setIsImportOpen(false)}
                onSave={(ov) => saveOverrides({ ...overrides, [activeScenario.id]: ov })}
                onReset={() => {
                  const next = { ...overrides };
                  delete next[activeScenario.id];
                  saveOverrides(next);
                }}
              />
            </div>
          )}

          {activeTab === "POSTFLOP" && (
            <div className="space-y-6">
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <span className="text-[11px] font-medium text-emerald-400 block">
                    Laboratorio Postflop · Texturas de Flop, Turn y River
                  </span>
                  <h1 className="text-lg font-semibold text-white mt-0.5">
                    Estrategia Postflop y Tamaños de Apuesta
                  </h1>
                </div>
                <button
                  onClick={() => setActiveTab("STUDY_ROOM")}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-medium flex items-center gap-2 self-start sm:self-center"
                >
                  <Sparkles className="w-3.5 h-3.5 text-rose-400" />
                  <span>Practicar en Sala de Estudio</span>
                </button>
              </div>

              <PostflopExplorer initialSpotId={selectedPostflopSpotId} />
            </div>
          )}

          {activeTab === "EXPLOITS" && <ExploitGuide />}

          {activeTab === "BANKROLL" && <BankrollTracker />}

          {activeTab === "STUDY_ROOM" && (
            <StudyRoomTrainer
              initialSpotId={selectedStudySpotId}
              dbSummary={dbSummary}
            />
          )}
        </main>

        {/* Marca de agua */}
        <footer className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-4 border-t border-slate-900/80 text-center">
          <p className="text-[11px] text-slate-500/70 tracking-wide select-none">
            creado por Enzo Palma
          </p>
        </footer>
      </div>

      {/* PT4 Database Connection Modal */}
      <Pt4ConnectionModal
        isOpen={isDbModalOpen}
        onClose={() => setIsDbModalOpen(false)}
        currentDb={dbSummary}
        onSelectDatabase={handleSelectDatabase}
      />
    </div>
  );
}
