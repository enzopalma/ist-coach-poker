"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Coffee,
  Database,
  Layers,
  RefreshCw,
  Save,
  X,
  Zap,
  AlertCircle,
} from "lucide-react";
import {
  DetectedPt4Session,
  isPt4SessionAlreadyRecorded,
} from "@/lib/pt4SessionDetector";
import { SavedSessionRecord, formatDurationShort } from "@/lib/sessionTracker";

interface Pt4SessionRecoveryModalProps {
  isOpen: boolean;
  onClose: () => void;
  dataMode: "AUTO" | "LOCAL" | "CLOUD";
  sessionHistory: SavedSessionRecord[];
  onSendToCooldown: (session: DetectedPt4Session) => void;
  onSaveDirectly: (session: DetectedPt4Session) => void;
}

function formatSessionDateRange(startIso: string, endIso: string): {
  dateLabel: string;
  timeRange: string;
} {
  const start = new Date(startIso);
  const end = new Date(endIso);
  const dateLabel = start.toLocaleDateString("es-ES", {
    weekday: "short",
    day: "2-digit",
    month: "short",
  });
  const startTime = start.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
  const endTime = end.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
  return { dateLabel, timeRange: `${startTime} – ${endTime}` };
}

function formatBreakdownSummary(breakdown: Record<string, number>): string {
  const entries = Object.entries(breakdown)
    .map(([tables, secs]) => ({ tables: Number(tables), mins: Math.round(secs / 60) }))
    .filter((e) => e.tables > 0 && e.mins >= 1)
    .sort((a, b) => b.mins - a.mins)
    .slice(0, 3);
  if (entries.length === 0) return "";
  return entries.map((e) => `${e.tables}m: ${e.mins}min`).join(" · ");
}

export default function Pt4SessionRecoveryModal({
  isOpen,
  onClose,
  dataMode,
  sessionHistory,
  onSendToCooldown,
  onSaveDirectly,
}: Pt4SessionRecoveryModalProps) {
  const [days, setDays] = useState<number>(14);
  const [gapMinutes, setGapMinutes] = useState<number>(30);
  const [onlyUnrecorded, setOnlyUnrecorded] = useState<boolean>(false);

  const [sessions, setSessions] = useState<DetectedPt4Session[]>([]);
  const [resolvedSource, setResolvedSource] = useState<"POSTGRES_LIVE" | "SUPABASE_CLOUD" | null>(
    null
  );
  const [playerName, setPlayerName] = useState<string>("");
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [justSavedIds, setJustSavedIds] = useState<Record<string, boolean>>({});

  const fetchSessions = useCallback(
    async (reqDays: number, reqGap: number) => {
      setIsLoading(true);
      setError(null);

      const tryCloud = async (): Promise<boolean> => {
        try {
          const res = await fetch("/api/pt4/cloud?action=list_sessions", {
            method: "GET",
            cache: "no-store",
          });
          const data = await res.json();
          if (data.ok && Array.isArray(data.sessions)) {
            setSessions(data.sessions);
            setResolvedSource("SUPABASE_CLOUD");
            setPlayerName(data.playerName || "");
            return true;
          }
          setError(data.error || "No se encontraron sesiones recientes sincronizadas en la nube.");
          return false;
        } catch {
          setError("Error de red al consultar sesiones recientes en Supabase Cloud.");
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
            action: "list_sessions",
            days: reqDays,
            gapMinutes: reqGap,
          }),
        });
        const data = await res.json();
        if (data.ok && Array.isArray(data.sessions)) {
          setSessions(data.sessions);
          setResolvedSource("POSTGRES_LIVE");
          setPlayerName(data.playerName || "");
          return;
        }

        if (dataMode === "AUTO") {
          const cloudOk = await tryCloud();
          if (cloudOk) return;
        }

        setError(data.error || "No se pudieron leer las sesiones recientes de PokerTracker 4.");
      } catch {
        if (dataMode === "AUTO") {
          const cloudOk = await tryCloud();
          if (cloudOk) return;
        }
        setError("No se pudo conectar a PokerTracker 4 local ni a la nube.");
      } finally {
        setIsLoading(false);
      }
    },
    [dataMode]
  );

  useEffect(() => {
    if (!isOpen) return;
    setJustSavedIds({});
    void fetchSessions(days, gapMinutes);
  }, [isOpen, days, gapMinutes, fetchSessions]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  const annotatedSessions = useMemo(
    () =>
      sessions.map((s) => ({
        session: s,
        alreadyRecorded:
          justSavedIds[s.id] === true || isPt4SessionAlreadyRecorded(s, sessionHistory),
      })),
    [sessions, sessionHistory, justSavedIds]
  );

  const unrecordedCount = useMemo(
    () => annotatedSessions.filter((x) => !x.alreadyRecorded).length,
    [annotatedSessions]
  );

  const visibleSessions = useMemo(
    () =>
      onlyUnrecorded
        ? annotatedSessions.filter((x) => !x.alreadyRecorded)
        : annotatedSessions,
    [annotatedSessions, onlyUnrecorded]
  );

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[88vh] flex flex-col bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-800 flex items-start justify-between gap-3 bg-slate-950/60">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Database className="w-4 h-4 text-emerald-400" />
              <h2 className="text-sm sm:text-base font-bold text-white">
                Recuperar sesión desde PokerTracker 4
              </h2>
              {resolvedSource && (
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                    resolvedSource === "POSTGRES_LIVE"
                      ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/35"
                      : "bg-sky-500/15 text-sky-300 border-sky-500/35"
                  }`}
                >
                  {resolvedSource === "POSTGRES_LIVE"
                    ? `PT4 Local${playerName ? ` · ${playerName}` : ""}`
                    : `PT4 Cloud${playerName ? ` · ${playerName}` : ""}`}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400">
              Detecta automáticamente tus sesiones por horario, duración, manos, mesas simultáneas promedio, BB y EV. Elegí la que olvidaste cronometrar para llevarla al Cool-down o guardarla directo.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            title="Cerrar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Controls Bar */}
        <div className="px-5 py-3 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-2 bg-slate-900/90 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 bg-slate-950 p-0.5 rounded-lg border border-slate-800 text-[11px]">
              <button
                type="button"
                onClick={() => setOnlyUnrecorded(false)}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                  !onlyUnrecorded
                    ? "bg-slate-800 text-white"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                Todas ({annotatedSessions.length})
              </button>
              <button
                type="button"
                onClick={() => setOnlyUnrecorded(true)}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                  onlyUnrecorded
                    ? "bg-amber-500/20 text-amber-300"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                Sin registrar ({unrecordedCount})
              </button>
            </div>

            {resolvedSource !== "SUPABASE_CLOUD" && (
              <>
                <label className="flex items-center gap-1.5 text-[11px] text-slate-400">
                  <span>Ventana:</span>
                  <select
                    value={days}
                    onChange={(e) => setDays(Number(e.target.value))}
                    className="bg-slate-950 border border-slate-800 rounded-lg px-2 py-1 text-[11px] text-slate-200 focus:outline-none focus:border-indigo-500"
                  >
                    <option value={3}>3 días</option>
                    <option value={7}>7 días</option>
                    <option value={14}>14 días</option>
                    <option value={30}>30 días</option>
                  </select>
                </label>

                <label
                  className="flex items-center gap-1.5 text-[11px] text-slate-400"
                  title="Tiempo mínimo sin manos para separar dos sesiones distintas (PT4 usa 30 min)"
                >
                  <span>Corte:</span>
                  <select
                    value={gapMinutes}
                    onChange={(e) => setGapMinutes(Number(e.target.value))}
                    className="bg-slate-950 border border-slate-800 rounded-lg px-2 py-1 text-[11px] text-slate-200 focus:outline-none focus:border-indigo-500"
                  >
                    <option value={20}>20 min</option>
                    <option value={30}>30 min</option>
                    <option value={45}>45 min</option>
                  </select>
                </label>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => void fetchSessions(days, gapMinutes)}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-800 text-[11px] text-slate-300 hover:text-white transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin text-emerald-400" : ""}`} />
            <span>Actualizar</span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-2.5">
          {isLoading ? (
            <div className="py-12 text-center space-y-2">
              <RefreshCw className="w-6 h-6 text-emerald-400 animate-spin mx-auto" />
              <p className="text-xs text-slate-400">
                Analizando manos y reconstruyendo sesiones desde PokerTracker 4…
              </p>
            </div>
          ) : error ? (
            <div className="bg-rose-500/10 border border-rose-500/30 rounded-xl p-4 flex items-start gap-2.5 text-xs text-rose-200">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold">No se pudieron cargar sesiones de PT4</p>
                <p className="text-rose-200/80 leading-relaxed">{error}</p>
              </div>
            </div>
          ) : visibleSessions.length === 0 ? (
            <div className="py-10 text-center space-y-1.5 text-xs text-slate-400">
              <p className="font-medium text-slate-300">
                {onlyUnrecorded
                  ? "Todas las sesiones detectadas ya están registradas en tu historial."
                  : "No se encontraron sesiones en esta ventana de tiempo."}
              </p>
              {onlyUnrecorded && annotatedSessions.length > 0 && (
                <button
                  type="button"
                  onClick={() => setOnlyUnrecorded(false)}
                  className="text-indigo-400 hover:text-indigo-300 underline text-[11px]"
                >
                  Ver todas las sesiones ({annotatedSessions.length})
                </button>
              )}
            </div>
          ) : (
            visibleSessions.map(({ session, alreadyRecorded }) => {
              const { dateLabel, timeRange } = formatSessionDateRange(
                session.startedAtIso,
                session.endedAtIso
              );
              const breakdownText = formatBreakdownSummary(session.tableTimeBreakdown);

              return (
                <div
                  key={session.id}
                  className={`rounded-xl border p-3.5 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    alreadyRecorded
                      ? "bg-slate-950/50 border-slate-800/70 opacity-75 hover:opacity-100"
                      : "bg-slate-950 border-slate-800 hover:border-indigo-500/50"
                  }`}
                >
                  <div className="space-y-1.5 min-w-0">
                    {/* Fecha, horario y estado */}
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold text-white capitalize">{dateLabel}</span>
                      <span className="text-slate-400 font-mono text-[11px]">{timeRange}</span>
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-300 font-mono text-[10px]">
                        <Clock className="w-2.5 h-2.5 text-slate-400" />
                        {formatDurationShort(session.durationSeconds)}
                      </span>
                      {alreadyRecorded ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/35">
                          <CheckCircle2 className="w-3 h-3" />
                          Ya registrada
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/35">
                          Sin registrar
                        </span>
                      )}
                    </div>

                    {/* Métricas */}
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono">
                      <span className="text-slate-200 font-semibold">
                        {session.hands.toLocaleString()} manos
                      </span>
                      <span className="text-amber-300 inline-flex items-center gap-0.5">
                        <Zap className="w-3 h-3" />
                        {session.handsPerHour} h/hr
                      </span>
                      <span className="text-indigo-300 inline-flex items-center gap-0.5">
                        <Layers className="w-3 h-3" />
                        {session.avgTables.toFixed(1)} mesas
                      </span>
                      <span
                        className={`font-bold ${
                          session.bbWon >= 0 ? "text-emerald-400" : "text-rose-400"
                        }`}
                      >
                        {session.bbWon >= 0 ? "+" : ""}
                        {session.bbWon.toFixed(1)} BB ({session.bb100 >= 0 ? "+" : ""}
                        {session.bb100.toFixed(1)} bb/100)
                      </span>
                      <span className="text-sky-300">
                        EV {session.evBb100 >= 0 ? "+" : ""}
                        {session.evBb100.toFixed(1)}
                      </span>
                    </div>

                    {breakdownText && (
                      <div className="text-[10px] text-slate-500 font-mono">
                        Distribución de mesas: {breakdownText}
                      </div>
                    )}
                  </div>

                  {/* Acciones */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        onSendToCooldown(session);
                        onClose();
                      }}
                      className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors"
                      title="Cargar esta sesión en Cool-down para completar A/B/C-Game, Warm-up y notas"
                    >
                      <Coffee className="w-3.5 h-3.5" />
                      <span>Ir al Cool-down</span>
                    </button>
                    {!alreadyRecorded && (
                      <button
                        type="button"
                        onClick={() => {
                          onSaveDirectly(session);
                          setJustSavedIds((prev) => ({ ...prev, [session.id]: true }));
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-medium inline-flex items-center gap-1 transition-colors"
                        title="Guardar directo al Historial y Análisis sin pasar por Cool-down"
                      >
                        <Save className="w-3 h-3 text-emerald-400" />
                        <span>Guardar</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
