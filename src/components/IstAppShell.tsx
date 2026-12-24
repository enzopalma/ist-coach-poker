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
import PoolPlayersHub from "@/components/PoolPlayersHub";
import SessionCooldown from "@/components/SessionCooldown";
import BankrollTracker from "@/components/BankrollTracker";
import ExploitGuide from "@/components/ExploitGuide";
import Pt4ConnectionModal from "@/components/Pt4ConnectionModal";
import Pt4SessionRecoveryModal from "@/components/Pt4SessionRecoveryModal";
import { DetectedPt4Session } from "@/lib/pt4SessionDetector";
import {
  ActiveSessionState,
  DEFAULT_WARMUP_ITEMS,
  PendingCooldownSession,
  SavedSessionRecord,
  SessionQuality,
  WarmupChecklistItem,
  WarmupSnapshot,
  computeLiveSessionMetrics,
  computeWarmupSnapshot,
  createInitialSessionState,
  extractPt4Anchor,
  flushTableSegment,
  formatClock,
  getElapsedSeconds,
  isLivePt4Source,
  loadActiveSession,
  loadPendingCooldown,
  loadSessionHistory,
  loadWarmupItems,
  persistActiveSession,
  persistPendingCooldown,
  persistSessionHistory,
  persistWarmupItems,
} from "@/lib/sessionTracker";
import SceneCanvas from "@/components/scene/SceneCanvas";
import { StationId } from "@/components/scene/sceneConfig";
import { StationLiveSummary } from "@/components/scene/StationNode";
import { ExternalLink, Sparkles } from "lucide-react";

const DEFAULT_SUBVIEWS: Record<StationId, string> = {
  session: "session",
  cooldown: "cooldown",
  pool: "pool",
  leaks: "leaks",
  preflop: "preflop",
  study: "drills",
};

interface IstAppShellProps {
  userEmail: string;
}

export default function IstAppShell({ userEmail }: IstAppShellProps) {
  const [selectedStationId, setSelectedStationId] = useState<StationId | null>(null);
  const [subViewByStation, setSubViewByStation] =
    useState<Record<StationId, string>>(DEFAULT_SUBVIEWS);

  const openStation = useCallback((id: StationId, subView?: string) => {
    if (subView) {
      setSubViewByStation((prev) => ({ ...prev, [id]: subView }));
    }
    setSelectedStationId(id);
  }, []);

  const [selectedScenarioId, setSelectedScenarioId] = useState<string>("BTN_RFI");
  const [selectedPostflopSpotId, setSelectedPostflopSpotId] = useState<string>(
    "BTN_VS_BB_SRP_AK7R"
  );
  const [selectedStudySpotId, setSelectedStudySpotId] = useState<string | null>(null);

  const [dbSummary, setDbSummary] = useState<Pt4DatabaseSummary>(DEMO_PT4_DATABASE);
  const [baselineSummary, setBaselineSummary] = useState<Pt4DatabaseSummary>(DEMO_PT4_DATABASE);
  const [sampleFilter, setSampleFilter] = useState<SampleFilterState>({ preset: "ALL_TIME" });
  const [isDbModalOpen, setIsDbModalOpen] = useState(false);
  const [isRecoveryModalOpen, setIsRecoveryModalOpen] = useState(false);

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
  const [warmupItems, setWarmupItems] = useState<WarmupChecklistItem[]>(DEFAULT_WARMUP_ITEMS);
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
        if (filterToUse.customFrom) params.set("from", filterToUse.customFrom);
        if (filterToUse.customTo) params.set("to", filterToUse.customTo);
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
      setWarmupItems(loadWarmupItems());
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

  // Sincronizar cambios de rangos editados desde la ventana flotante (/rangos)
  useEffect(() => {
    function onStorage(e: StorageEvent) {
      if (e.key === OVERRIDES_KEY) {
        try {
          setOverrides(e.newValue ? JSON.parse(e.newValue) : {});
        } catch {
          /* ignorar */
        }
      }
    }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  function handleOpenFloatingRanges() {
    const url = `/rangos?spot=${encodeURIComponent(activeScenario.id)}`;
    const popup = window.open(
      url,
      "IST_RANGES_POPUP",
      "width=620,height=740,menubar=no,toolbar=no,location=no,status=no,resizable=yes"
    );
    if (popup) {
      popup.focus();
    }
  }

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
        Boolean(prevAnchor) &&
        prevAnchor!.playerName.trim().toLowerCase() ===
          currentAnchor.playerName.trim().toLowerCase();

      // Si el reloj está pausado:
      // - Dentro de los 90s posteriores a pausar, acreditar manos que llegaron con lag de sincronización nube
      // - Pasados 90s en pausa, solo actualizar el ancla sin sumar manos jugadas fuera del reloj
      if (!prev.isRunning) {
        const nextTables = prev.manualTableOverride ? prev.currentTables : liveTables;
        const withinPauseGrace =
          typeof prev.pausedAtMs === "number" &&
          prev.startedAtIso !== null &&
          now - prev.pausedAtMs <= 90_000;

        if (withinPauseGrace && sameStream && prevAnchor) {
          const deltaHands = Math.max(0, currentAnchor.totalHands - prevAnchor.totalHands);
          if (deltaHands > 0) {
            const deltaBb = Number((currentAnchor.totalBbWon - prevAnchor.totalBbWon).toFixed(2));
            const deltaEvBb = Number(
              (currentAnchor.totalEvBbWon - prevAnchor.totalEvBbWon).toFixed(2)
            );
            const deltaUsd = Number((currentAnchor.netWonUsd - prevAnchor.netWonUsd).toFixed(2));
            return {
              ...prev,
              currentTables: nextTables,
              pt4Hands: prev.pt4Hands + deltaHands,
              pt4BbWon: Number((prev.pt4BbWon + deltaBb).toFixed(2)),
              pt4EvBbWon: Number((prev.pt4EvBbWon + deltaEvBb).toFixed(2)),
              pt4NetWonUsd: Number((prev.pt4NetWonUsd + deltaUsd).toFixed(2)),
              lastPt4Anchor: currentAnchor,
            };
          }
        }

        if (
          sameStream &&
          prevAnchor &&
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

      // Si aún no había ancla o cambió el jugador, anclar ahora sin sumar saltos falsos
      if (!sameStream || !prevAnchor) {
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
      // Pausar: consolidar segundos de reloj y tramo actual de mesas abiertas desde prev (sin stale closure)
      setLiveSession((prev) => {
        const elapsed = getElapsedSeconds(prev, now);
        const flushed = flushTableSegment(prev, now, false);
        return {
          ...flushed,
          isRunning: false,
          accumulatedSeconds: elapsed,
          segmentStartedAtMs: null,
          pausedAtMs: now,
        };
      });
    } else {
      // Iniciar / Reanudar: anclar PT4 actual (si no es reanudación inmediata), leer mesas abiertas y activar polling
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

        // Si reanuda dentro de los 90s tras pausar, conservar el ancla anterior para no perder manos en tránsito
        const keepPrevAnchor =
          Boolean(prev.lastPt4Anchor) &&
          typeof prev.pausedAtMs === "number" &&
          now - prev.pausedAtMs <= 90_000;

        return {
          ...prev,
          isRunning: true,
          startedAtIso: prev.startedAtIso || new Date(now).toISOString(),
          segmentStartedAtMs: now,
          pausedAtMs: null,
          currentTables: resolvedTables,
          tableSegmentStartedAtMs: now,
          lastPt4Anchor: keepPrevAnchor
            ? prev.lastPt4Anchor
            : currentAnchor ?? prev.lastPt4Anchor,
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

  function handleAdjustManualBb(delta: number) {
    setLiveSession((prev) => ({
      ...prev,
      manualBbOffset: Number(((prev.manualBbOffset || 0) + delta).toFixed(1)),
    }));
  }

  function handleSetManualBb(targetTotalBb: number) {
    setLiveSession((prev) => ({
      ...prev,
      manualBbOffset: Number((targetTotalBb - prev.pt4BbWon).toFixed(1)),
    }));
  }

  function handleUpdateWarmupItems(nextItems: WarmupChecklistItem[]) {
    setWarmupItems(nextItems);
    persistWarmupItems(nextItems);
  }

  function handleFinishSessionToCooldown() {
    const now = Date.now();
    const metrics = computeLiveSessionMetrics(liveSession, now);
    const hasPt4Bb = liveSession.pt4Hands > 0;
    const resolvedBbWon = metrics.hasWinrateData ? metrics.totalBbWon : null;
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

    // Guardar estado del warm-up de esta sesión y resetear checklist para la próxima
    const warmupSnapshot = computeWarmupSnapshot(warmupItems);
    const resetWarmup = warmupItems.map((it) => ({ ...it, completed: false }));
    handleUpdateWarmupItems(resetWarmup);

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
      warmup: warmupSnapshot,
    };

    setPendingCooldown(pending);
    persistPendingCooldown(pending);
    handleResetSession();
    openStation("cooldown");
  }

  function handleCompleteCooldown(payload: {
    sessionId?: string;
    gameQuality: SessionQuality;
    respectedPlan: boolean;
    bbResult: number | null;
    avgTables?: number;
    durationMinutes: number;
    warmup?: WarmupSnapshot;
    notes: string;
  }) {
    if (pendingCooldown) {
      const hands = pendingCooldown.hands;
      const originalMinutes = Math.max(1, Math.round(pendingCooldown.durationSeconds / 60));
      const resolvedDurationSeconds =
        payload.durationMinutes > 0 && payload.durationMinutes !== originalMinutes
          ? Math.round(payload.durationMinutes * 60)
          : pendingCooldown.durationSeconds;
      const resolvedHandsPerHour =
        resolvedDurationSeconds >= 10 && hands > 0
          ? Math.round(hands / (resolvedDurationSeconds / 3600))
          : pendingCooldown.handsPerHour;
      const resolvedBbWon = payload.bbResult !== null ? payload.bbResult : pendingCooldown.bbWon;
      const resolvedBb100 =
        resolvedBbWon !== null && hands > 0
          ? Number(((resolvedBbWon / hands) * 100).toFixed(1))
          : pendingCooldown.bb100;
      const resolvedAvgTables =
        typeof payload.avgTables === "number" && !Number.isNaN(payload.avgTables) && payload.avgTables >= 0
          ? Number(payload.avgTables.toFixed(1))
          : pendingCooldown.avgTables;

      const savedRecord: SavedSessionRecord = {
        id: pendingCooldown.id,
        startedAtIso: pendingCooldown.startedAtIso,
        endedAtIso: pendingCooldown.endedAtIso,
        durationSeconds: resolvedDurationSeconds,
        hands: pendingCooldown.hands,
        handsPerHour: resolvedHandsPerHour,
        avgTables: resolvedAvgTables,
        tableTimeBreakdown: pendingCooldown.tableTimeBreakdown,
        bbWon: resolvedBbWon,
        evBbWon: pendingCooldown.evBbWon,
        bb100: resolvedBb100,
        evBb100: pendingCooldown.evBb100,
        netWonUsd: pendingCooldown.netWonUsd,
        source: pendingCooldown.source,
        warmup: payload.warmup ?? pendingCooldown.warmup,
        gameQuality: payload.gameQuality,
        respectedPlan: payload.respectedPlan,
        notes: payload.notes.trim() || undefined,
      };

      const nextHistory = [
        savedRecord,
        ...sessionHistory.filter((r) => r.id !== savedRecord.id),
      ].sort((a, b) => new Date(b.endedAtIso).getTime() - new Date(a.endedAtIso).getTime());
      setSessionHistory(nextHistory);
      persistSessionHistory(nextHistory);
      setPendingCooldown(null);
      persistPendingCooldown(null);
    }
  }

  function handleRecoverSessionToCooldown(session: DetectedPt4Session) {
    const pending: PendingCooldownSession = {
      id: session.id,
      startedAtIso: session.startedAtIso,
      endedAtIso: session.endedAtIso,
      durationSeconds: session.durationSeconds,
      hands: session.hands,
      handsPerHour: session.handsPerHour,
      avgTables: session.avgTables,
      tableTimeBreakdown:
        Object.keys(session.tableTimeBreakdown).length > 0
          ? session.tableTimeBreakdown
          : undefined,
      bbWon: session.bbWon,
      evBbWon: session.evBbWon,
      bb100: session.bb100,
      evBb100: session.evBb100,
      netWonUsd: session.netWonUsd,
      source: session.source,
      recoveredFromPt4: true,
    };
    setPendingCooldown(pending);
    persistPendingCooldown(pending);
    openStation("cooldown");
  }

  function handleSaveRecoveredSessionDirectly(session: DetectedPt4Session) {
    const record: SavedSessionRecord = {
      id: session.id,
      startedAtIso: session.startedAtIso,
      endedAtIso: session.endedAtIso,
      durationSeconds: session.durationSeconds,
      hands: session.hands,
      handsPerHour: session.handsPerHour,
      avgTables: session.avgTables,
      tableTimeBreakdown:
        Object.keys(session.tableTimeBreakdown).length > 0
          ? session.tableTimeBreakdown
          : undefined,
      bbWon: session.bbWon,
      evBbWon: session.evBbWon,
      bb100: session.bb100,
      evBb100: session.evBb100,
      netWonUsd: session.netWonUsd,
      source: session.source,
    };
    const nextHistory = [
      record,
      ...sessionHistory.filter((r) => r.id !== record.id),
    ].sort((a, b) => new Date(b.endedAtIso).getTime() - new Date(a.endedAtIso).getTime());
    setSessionHistory(nextHistory);
    persistSessionHistory(nextHistory);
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

  function handleUpdateHistoryRecord(
    id: string,
    patch: { avgTables?: number; bbWon?: number | null; durationMinutes?: number }
  ) {
    const nextHistory = sessionHistory.map((r) => {
      if (r.id !== id) return r;
      const nextAvgTables =
        typeof patch.avgTables === "number" && !Number.isNaN(patch.avgTables) && patch.avgTables >= 0
          ? Number(patch.avgTables.toFixed(1))
          : r.avgTables;
      const nextBbWon = patch.bbWon !== undefined ? patch.bbWon : r.bbWon;
      const nextBb100 =
        nextBbWon !== null && r.hands > 0
          ? Number(((nextBbWon / r.hands) * 100).toFixed(1))
          : nextBbWon === null
          ? null
          : r.bb100;
      const nextDurationSeconds =
        typeof patch.durationMinutes === "number" &&
        !Number.isNaN(patch.durationMinutes) &&
        patch.durationMinutes >= 1
          ? Math.round(patch.durationMinutes * 60)
          : r.durationSeconds;
      const nextHandsPerHour =
        nextDurationSeconds >= 10 && r.hands > 0
          ? Math.round(r.hands / (nextDurationSeconds / 3600))
          : r.handsPerHour;
      return {
        ...r,
        durationSeconds: nextDurationSeconds,
        handsPerHour: nextHandsPerHour,
        avgTables: nextAvgTables,
        bbWon: nextBbWon,
        bb100: nextBb100,
      };
    });
    setSessionHistory(nextHistory);
    persistSessionHistory(nextHistory);
  }

  function handleResetLiveTableAverage() {
    const now = Date.now();
    setSessionNowMs(now);
    const liveTables = dbSummary.activeTablesLive ?? baselineSummary.activeTablesLive ?? 0;
    setLiveSession((prev) => ({
      ...prev,
      currentTables: prev.manualTableOverride ? prev.currentTables : liveTables,
      tableSecondsAccumulated: 0,
      trackedTableSeconds: 0,
      tableTimeBreakdown: {},
      tableSegmentStartedAtMs: prev.isRunning ? now : null,
    }));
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
      openStation("preflop", "preflop");
    }
  }

  function handleJumpToPostflopSpot(spotId: string) {
    setSelectedPostflopSpotId(spotId);
    openStation("preflop", "postflop");
  }

  const liveClockCompact = formatClock(liveMetrics.elapsedSeconds).compact;

  const dbLabel =
    dbSummary.source === "POSTGRES_LIVE"
      ? `${dbSummary.playerName} (Local)`
      : dbSummary.source === "SUPABASE_CLOUD"
      ? `${dbSummary.playerName} (Nube)`
      : cloudNeedsAuth
      ? "PT4 Nube (Bloqueado)"
      : "PT4 Demo";

  const dbTone: "live" | "amber" | "neutral" =
    dbSummary.source === "POSTGRES_LIVE" || dbSummary.source === "SUPABASE_CLOUD"
      ? "live"
      : cloudNeedsAuth
      ? "amber"
      : "neutral";

  const overrideCount = Object.keys(overrides).length;

  const stationSummaries = useMemo<Record<StationId, StationLiveSummary>>(
    () => ({
      session: {
        badge: liveSession.isRunning ? "EN VIVO" : "LISTO",
        badgeTone: liveSession.isRunning ? "live" : "neutral",
        metricLabel: liveSession.isRunning
          ? `${liveSession.currentTables} mesas · ${liveMetrics.totalHands} m`
          : "Reloj & Banca",
        metricValue: liveSession.isRunning
          ? liveClockCompact
          : `${sessionHistory.length} reg`,
      },
      cooldown: {
        badge: pendingCooldown ? "PENDIENTE" : undefined,
        badgeTone: pendingCooldown ? "amber" : "neutral",
        metricLabel: pendingCooldown
          ? `${pendingCooldown.hands} manos sin cerrar`
          : "Registro",
        metricValue: pendingCooldown
          ? "Completar"
          : `${sessionHistory.length} sesiones`,
      },
      pool: {
        badge: "MDA & NOTAS",
        badgeTone: "amber",
        metricLabel: "Pool · Perfiles · Notas",
        metricValue: "Jugadores",
      },
      leaks: {
        badge: isLiveActive ? "PT4 LIVE" : "PT4 STATS",
        badgeTone: isLiveActive ? "live" : "neutral",
        metricLabel: `${dbSummary.totalHands.toLocaleString()} manos`,
        metricValue: `${dbSummary.bb100 >= 0 ? "+" : ""}${dbSummary.bb100.toFixed(1)} bb/100`,
      },
      preflop: {
        badge: overrideCount > 0 ? `${overrideCount} custom` : `${ALL_SPOTS.length} SPOTS`,
        badgeTone: "neutral",
        metricLabel: "Spot activo",
        metricValue: activeScenario.shortTitle || activeScenario.id,
      },
      study: {
        badge: "DRILLS",
        badgeTone: "neutral",
        metricLabel: "Entrenador & Exploits",
        metricValue: "6-Max 100bb",
      },
    }),
    [
      liveSession.isRunning,
      liveSession.currentTables,
      liveMetrics.totalHands,
      liveClockCompact,
      sessionHistory.length,
      pendingCooldown,
      isLiveActive,
      dbSummary.totalHands,
      dbSummary.bb100,
      overrideCount,
      activeScenario.shortTitle,
      activeScenario.id,
    ]
  );

  const activeSubViewId = selectedStationId
    ? subViewByStation[selectedStationId]
    : "";

  function renderStationContent(stationId: StationId, subViewId: string) {
    switch (stationId) {
      case "session":
        if (subViewId === "bankroll") {
          return <BankrollTracker />;
        }
        return (
          <WarmupRoutine
            dbSummary={dbSummary}
            onOpenDbModal={() => setIsDbModalOpen(true)}
            liveSession={liveSession}
            liveMetrics={liveMetrics}
            sessionHistory={sessionHistory}
            pendingCooldown={pendingCooldown}
            warmupItems={warmupItems}
            onUpdateWarmupItems={handleUpdateWarmupItems}
            onToggleTimer={handleToggleSessionTimer}
            onFinishSession={handleFinishSessionToCooldown}
            onGoToCooldown={() => openStation("cooldown")}
            onResetSession={handleResetSession}
            onSetCurrentTables={handleSetCurrentTables}
            onUseAutoPt4Tables={handleUseAutoPt4Tables}
            onResetTableAverage={handleResetLiveTableAverage}
            onAdjustManualHands={handleAdjustManualHands}
            onAdjustManualBb={handleAdjustManualBb}
            onSetManualBb={handleSetManualBb}
            onAddManualSession={handleAddManualHistoryRecord}
            onUpdateSession={handleUpdateHistoryRecord}
            onDeleteSession={handleDeleteHistoryRecord}
            onManualRefreshPt4={() => {
              void refreshLiveStats();
            }}
            isRefreshingPt4={isRefreshing}
            onOpenPt4Recovery={() => setIsRecoveryModalOpen(true)}
          />
        );

      case "cooldown":
        return (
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
            onGoToSession={() => openStation("session", "session")}
            onOpenPt4Recovery={() => setIsRecoveryModalOpen(true)}
          />
        );

      case "pool":
        return (
          <PoolPlayersHub
            dataMode={dataMode}
            onOpenDbModal={() => setIsDbModalOpen(true)}
          />
        );

      case "leaks":
        return (
          <Pt4AnalyticsDashboard
            dbSummary={dbSummary}
            baselineSummary={baselineSummary}
            sampleFilter={sampleFilter}
            onSampleFilterChange={handleFilterChange}
            onOpenPreflopScenario={handleJumpToPreflopScenario}
            onOpenPostflopSpot={handleJumpToPostflopSpot}
            onOpenStudyRoom={(spotId) => {
              if (spotId) setSelectedStudySpotId(spotId);
              openStation("study", "drills");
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
        );

      case "preflop":
        if (subViewId === "postflop") {
          return (
            <div className="space-y-6">
              <div className="bg-[#151b23] border border-[#ece7dd]/10 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <span className="text-[11px] font-mono uppercase tracking-wider text-[#d4943a] block">
                    Laboratorio Postflop · Texturas de Flop, Turn y River
                  </span>
                  <h2 className="text-lg font-semibold text-[#ece7dd] mt-0.5">
                    Estrategia Postflop y Tamaños de Apuesta
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => openStation("study", "drills")}
                  className="px-4 py-2 rounded-lg bg-[#0d1117] hover:border-[#d4943a]/60 border border-[#ece7dd]/15 text-[#ece7dd] text-xs font-medium flex items-center gap-2 self-start sm:self-center transition-colors"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#d4943a]" />
                  <span>Practicar en Sala de Estudio</span>
                </button>
              </div>

              <PostflopExplorer initialSpotId={selectedPostflopSpotId} />
            </div>
          );
        }

        return (
          <>
            <RangeMatrix13x13
              scenario={activeScenario}
              onSaveOverride={(ov) =>
                saveOverrides({ ...overrides, [activeScenario.id]: ov })
              }
              onResetOverride={() => {
                const next = { ...overrides };
                delete next[activeScenario.id];
                saveOverrides(next);
              }}
              isOverridden={!!overrides[activeScenario.id]}
              spotControls={
                <div className="bg-[#151b23] border border-[#ece7dd]/10 rounded-xl p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="text-sm font-semibold text-[#ece7dd] truncate">
                        {activeScenario.title}
                      </h2>
                      <span className="text-[11px] font-mono text-[#d4943a]">
                        {activeScenario.sizing}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={handleOpenFloatingRanges}
                        className="inline-flex items-center gap-1 rounded-md border border-[#d4943a]/60 bg-[#d4943a]/15 px-2.5 py-1 text-[11px] font-semibold text-[#ecc488] hover:bg-[#d4943a]/25 hover:text-white transition-colors"
                        title="Abre una ventana compacta del tamaño exacto de la tabla para usar en sesión"
                      >
                        <ExternalLink className="h-3 w-3 text-[#d4943a]" />
                        <span>Ventana flotante</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsImportOpen(true)}
                        className="text-[11px] text-[#ece7dd]/70 hover:text-[#ece7dd] border border-[#ece7dd]/14 hover:border-[#d4943a]/60 rounded-md px-2 py-1 transition-colors"
                      >
                        Importar
                      </button>
                    </div>
                  </div>

                  <QuickSpotBar
                    spots={spots}
                    activeId={activeScenario.id}
                    importedIds={new Set(Object.keys(overrides))}
                    onSelect={setSelectedScenarioId}
                    compact
                  />
                </div>
              }
            />

            <RangeImportModal
              isOpen={isImportOpen}
              spot={activeScenario}
              isImported={!!overrides[activeScenario.id]}
              onClose={() => setIsImportOpen(false)}
              onSave={(ov) =>
                saveOverrides({ ...overrides, [activeScenario.id]: ov })
              }
              onReset={() => {
                const next = { ...overrides };
                delete next[activeScenario.id];
                saveOverrides(next);
              }}
            />
          </>
        );

      case "study":
        if (subViewId === "exploits") {
          return <ExploitGuide />;
        }
        return (
          <StudyRoomTrainer
            initialSpotId={selectedStudySpotId}
            dbSummary={dbSummary}
          />
        );
    }
  }

  return (
    <>
      <SceneCanvas
        selectedStationId={selectedStationId}
        activeSubViewId={activeSubViewId}
        onSelectStation={(id) => openStation(id)}
        onCloseStation={() => setSelectedStationId(null)}
        onSelectSubView={(sv) => {
          if (!selectedStationId) return;
          setSubViewByStation((prev) => ({ ...prev, [selectedStationId]: sv }));
        }}
        stationSummaries={stationSummaries}
        isSessionLive={liveSession.isRunning}
        liveClockCompact={liveClockCompact}
        dbLabel={dbLabel}
        dbHandsLabel={`${dbSummary.totalHands.toLocaleString()} manos`}
        dbTone={dbTone}
        userEmail={userEmail}
        onOpenDbModal={() => setIsDbModalOpen(true)}
        disableEscape={isDbModalOpen || isImportOpen || isRecoveryModalOpen}
        renderStationContent={renderStationContent}
      />

      {/* PT4 Database Connection Modal */}
      <Pt4ConnectionModal
        isOpen={isDbModalOpen}
        onClose={() => setIsDbModalOpen(false)}
        currentDb={dbSummary}
        onSelectDatabase={handleSelectDatabase}
      />

      {/* PT4 Session Recovery Modal */}
      <Pt4SessionRecoveryModal
        isOpen={isRecoveryModalOpen}
        onClose={() => setIsRecoveryModalOpen(false)}
        dataMode={dataMode}
        sessionHistory={sessionHistory}
        onSendToCooldown={handleRecoverSessionToCooldown}
        onSaveDirectly={handleSaveRecoveredSessionDirectly}
      />
    </>
  );
}
