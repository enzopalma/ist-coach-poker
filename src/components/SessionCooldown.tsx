"use client";

import React, { useState, useEffect } from "react";
import {
  CheckCircle,
  History,
  Trash2,
  Save,
  Smile,
  Meh,
  Frown,
  Timer,
  Lock,
  Square,
  ArrowRight,
  Layers,
  Zap,
  X,
  Flame,
  Database,
} from "lucide-react";
import {
  PendingCooldownSession,
  SessionQuality,
  WarmupSnapshot,
  WarmupStatus,
  formatDurationShort,
} from "@/lib/sessionTracker";

export interface CooldownRecord {
  id: string;
  sessionId?: string;
  date: string;
  gameQuality: SessionQuality;
  respectedPlan: boolean;
  bbResult: number;
  durationMinutes: number;
  hands?: number;
  handsPerHour?: number;
  avgTables?: number;
  tableTimeBreakdown?: Record<string, number>;
  bb100?: number | null;
  warmup?: WarmupSnapshot;
  notes: string;
}

const STORAGE_KEY = "ist-coach-cooldown-history-v1";

interface SessionCooldownProps {
  pendingSession: PendingCooldownSession | null;
  hasActiveLiveSession: boolean;
  onCompleteCooldown: (payload: {
    sessionId?: string;
    gameQuality: SessionQuality;
    respectedPlan: boolean;
    bbResult: number | null;
    avgTables?: number;
    durationMinutes: number;
    warmup?: WarmupSnapshot;
    notes: string;
  }) => void;
  onDiscardPending: () => void;
  onFinishLiveSessionNow: () => void;
  onGoToSession: () => void;
  onOpenPt4Recovery?: () => void;
}

export default function SessionCooldown({
  pendingSession,
  hasActiveLiveSession,
  onCompleteCooldown,
  onDiscardPending,
  onFinishLiveSessionNow,
  onGoToSession,
  onOpenPt4Recovery,
}: SessionCooldownProps) {
  const [history, setHistory] = useState<CooldownRecord[]>([]);
  const [manualOverrideOpen, setManualOverrideOpen] = useState(false);

  // Formulario actual
  const [gameQuality, setGameQuality] = useState<SessionQuality>("A_GAME");
  const [respectedPlan, setRespectedPlan] = useState<boolean>(true);
  const [bbResult, setBbResult] = useState<string>("");
  const [avgTablesInput, setAvgTablesInput] = useState<string>("");
  const [manualHandsInput, setManualHandsInput] = useState<string>("");
  const [manualWarmupStatus, setManualWarmupStatus] = useState<WarmupStatus>("COMPLETED");
  const [durationMinutes, setDurationMinutes] = useState<number>(60);
  const [notes, setNotes] = useState<string>("");
  const [savedSuccess, setSavedSuccess] = useState<boolean>(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) setHistory(parsed);
      }
    } catch {
      // Ignorar error
    }
  }, []);

  // Auto-cargar los datos reales cuando llega una sesión terminada desde el reloj
  useEffect(() => {
    if (!pendingSession) return;
    setManualOverrideOpen(false);
    setDurationMinutes(Math.max(1, Math.round(pendingSession.durationSeconds / 60)));
    setBbResult(
      pendingSession.bbWon !== null ? pendingSession.bbWon.toFixed(1) : ""
    );
    setAvgTablesInput(
      pendingSession.avgTables > 0 ? pendingSession.avgTables.toFixed(1) : ""
    );
    setGameQuality("A_GAME");
    setRespectedPlan(true);
    setManualWarmupStatus(pendingSession.warmup?.status ?? "COMPLETED");
    setNotes("");
  }, [pendingSession]);

  const isFormEnabled = pendingSession !== null || manualOverrideOpen;

  function saveRecord(e: React.FormEvent) {
    e.preventDefault();
    const parsedBb =
      bbResult.trim() === "" ? null : Number(bbResult.replace(",", "."));
    const validBb = parsedBb !== null && !Number.isNaN(parsedBb) ? parsedBb : null;
    const numericBb = validBb ?? 0;

    const parsedManualHands =
      manualHandsInput.trim() === "" ? undefined : Math.max(0, Math.round(Number(manualHandsInput)));
    const hands =
      pendingSession?.hands ??
      (parsedManualHands && !Number.isNaN(parsedManualHands) && parsedManualHands > 0
        ? parsedManualHands
        : undefined);
    const computedBb100 =
      validBb !== null && typeof hands === "number" && hands > 0
        ? Number(((validBb / hands) * 100).toFixed(1))
        : pendingSession?.bb100 ?? null;

    const parsedAvgTables =
      avgTablesInput.trim() === "" ? undefined : Number(avgTablesInput.replace(",", "."));
    const validAvgTables =
      parsedAvgTables !== undefined && !Number.isNaN(parsedAvgTables) && parsedAvgTables >= 0
        ? Number(parsedAvgTables.toFixed(1))
        : pendingSession?.avgTables;

    const resolvedPendingWarmup: WarmupSnapshot | undefined = pendingSession
      ? pendingSession.recoveredFromPt4 && !pendingSession.warmup
        ? {
            status: manualWarmupStatus,
            completedCount: manualWarmupStatus === "COMPLETED" ? 1 : 0,
            totalCount: 1,
          }
        : pendingSession.warmup
      : undefined;

    const recordDate = pendingSession?.endedAtIso ? new Date(pendingSession.endedAtIso) : new Date();

    const record: CooldownRecord = {
      id: `cool-${Date.now()}`,
      sessionId: pendingSession?.id,
      date: recordDate.toLocaleDateString("es-ES", {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      }),
      gameQuality,
      respectedPlan,
      bbResult: numericBb,
      durationMinutes,
      ...(pendingSession
        ? {
            hands: pendingSession.hands,
            handsPerHour:
              durationMinutes > 0 && pendingSession.hands > 0
                ? Math.round(pendingSession.hands / (durationMinutes / 60))
                : pendingSession.handsPerHour,
            avgTables: validAvgTables ?? pendingSession.avgTables,
            tableTimeBreakdown: pendingSession.tableTimeBreakdown,
            bb100: computedBb100,
            warmup: resolvedPendingWarmup,
          }
        : {
            ...(hands
              ? {
                  hands,
                  handsPerHour:
                    durationMinutes > 0 ? Math.round(hands / (durationMinutes / 60)) : undefined,
                  avgTables: validAvgTables,
                  bb100: computedBb100,
                }
              : {}),
            warmup: {
              status: manualWarmupStatus,
              completedCount: manualWarmupStatus === "COMPLETED" ? 1 : 0,
              totalCount: 1,
            },
          }),
      notes: notes.trim(),
    };

    const next = [record, ...history];
    setHistory(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignorar
    }

    if (pendingSession) {
      onCompleteCooldown({
        sessionId: pendingSession.id,
        gameQuality,
        respectedPlan,
        bbResult: validBb,
        avgTables: validAvgTables,
        durationMinutes,
        warmup: resolvedPendingWarmup,
        notes: notes.trim(),
      });
    }

    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 3500);
    setManualOverrideOpen(false);
    setNotes("");
    setBbResult("");
    setAvgTablesInput("");
    setManualHandsInput("");
  }

  function deleteRecord(id: string) {
    const next = history.filter((h) => h.id !== id);
    setHistory(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignorar
    }
  }

  const previewBbNum =
    bbResult.trim() === "" ? pendingSession?.bbWon ?? null : Number(bbResult.replace(",", "."));
  const previewBbValid =
    previewBbNum !== null && !Number.isNaN(previewBbNum) ? previewBbNum : null;
  const previewHands = pendingSession?.hands ?? 0;
  const previewBb100 =
    previewBbValid !== null && previewHands > 0
      ? Number(((previewBbValid / previewHands) * 100).toFixed(1))
      : pendingSession?.bb100 ?? null;

  return (
    <div className="w-full space-y-6">
      {/* Encabezado */}
      <div className="border-b border-slate-800 pb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-white tracking-tight">
            Cool-down Post-Sesión
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Se habilita al presionar <strong className="text-slate-200">Terminar Sesión</strong> en el reloj para vincular tu cierre mental con las manos, ritmo y mesas promedio reales.
          </p>
        </div>

        {savedSuccess && (
          <span className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 flex items-center gap-1.5">
            <CheckCircle className="w-4 h-4" />
            ¡Sesión y Cool-down vinculados y guardados!
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Columna Izquierda: Estado Bloqueado o Formulario Habilitado (5 cols) */}
        <div className="lg:col-span-5">
          {!isFormEnabled ? (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4 text-center">
              <div className="w-11 h-11 rounded-2xl bg-slate-950 border border-slate-800 flex items-center justify-center mx-auto">
                <Lock className="w-5 h-5 text-indigo-400" />
              </div>

              <div className="space-y-1.5">
                <h2 className="text-sm font-semibold text-white">
                  Cool-down en espera de fin de sesión
                </h2>
                <p className="text-xs text-slate-400 leading-relaxed max-w-sm mx-auto">
                  {hasActiveLiveSession
                    ? "Tienes una sesión activa en el reloj. Toca «Terminar Sesión» para cerrar el tracking de manos/mesas y habilitar tu Cool-down vinculado."
                    : "Inicia el reloj cuando comiences a jugar. Al tocar «Terminar Sesión», este formulario se habilitará automáticamente con tus manos, Manos/Hora y Mesas Promedio."}
                </p>
              </div>

              <div className="flex flex-col gap-2 pt-1">
                {hasActiveLiveSession ? (
                  <>
                    <button
                      type="button"
                      onClick={onFinishLiveSessionNow}
                      className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs flex items-center justify-center gap-2 transition-colors"
                    >
                      <Square className="w-3.5 h-3.5 fill-current" />
                      <span>Terminar Sesión y habilitar Cool-down</span>
                    </button>
                    <button
                      type="button"
                      onClick={onGoToSession}
                      className="w-full py-2 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium text-xs flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <Timer className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Volver al Reloj en Vivo</span>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={onGoToSession}
                    className="w-full py-2.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Timer className="w-4 h-4" />
                    <span>Ir a Sesión & Reloj</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="pt-2 border-t border-slate-800/80 flex flex-col items-center gap-2">
                {onOpenPt4Recovery && (
                  <button
                    type="button"
                    onClick={onOpenPt4Recovery}
                    className="w-full py-2 px-3 rounded-xl bg-slate-800/90 hover:bg-slate-700 border border-emerald-500/30 text-emerald-300 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Database className="w-3.5 h-3.5" />
                    <span>¿Olvidaste el reloj? Recuperar sesión de PT4</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setManualOverrideOpen(true)}
                  className="text-[11px] text-slate-500 hover:text-slate-300 transition-colors"
                >
                  ¿Registrar un cierre manual sin reloj?
                </button>
              </div>
            </div>
          ) : (
            <form
              onSubmit={saveRecord}
              className="bg-slate-900 border border-indigo-500/35 rounded-2xl p-5 space-y-4 shadow-sm"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-indigo-400 animate-pulse" />
                  <span className="text-sm font-semibold text-white">
                    {pendingSession
                      ? pendingSession.recoveredFromPt4
                        ? "Cool-down de Sesión Recuperada (PT4)"
                        : "Cool-down de Sesión Terminada"
                      : "Evaluación Manual de Sesión"}
                  </span>
                </div>
                {pendingSession ? (
                  <button
                    type="button"
                    onClick={onDiscardPending}
                    title="Descartar esta sesión sin guardar"
                    className="text-[11px] text-slate-500 hover:text-rose-400 flex items-center gap-1 transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Descartar</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setManualOverrideOpen(false)}
                    className="text-[11px] text-slate-500 hover:text-white"
                  >
                    Cancelar
                  </button>
                )}
              </div>

              {/* Resumen de la sesión vinculada desde el reloj */}
              {pendingSession && (
                <div className="bg-slate-950 border border-indigo-500/30 rounded-xl p-3 space-y-2">
                  <div className="flex items-center justify-between text-[10px] text-indigo-300 font-semibold uppercase tracking-wider">
                    <span className="flex items-center gap-1">
                      {pendingSession.recoveredFromPt4 ? (
                        <Database className="w-3 h-3 text-emerald-400" />
                      ) : (
                        <Timer className="w-3 h-3" />
                      )}
                      {pendingSession.recoveredFromPt4
                        ? "Datos recuperados desde PT4"
                        : "Datos vinculados del reloj"}
                    </span>
                    <span className="font-mono text-slate-400 normal-case">
                      {pendingSession.recoveredFromPt4
                        ? `${new Date(pendingSession.startedAtIso).toLocaleDateString("es-ES", {
                            day: "2-digit",
                            month: "short",
                          })} · ${new Date(pendingSession.startedAtIso).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}–${new Date(pendingSession.endedAtIso).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })} (${formatDurationShort(pendingSession.durationSeconds)})`
                        : formatDurationShort(pendingSession.durationSeconds)}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                    <div className="bg-slate-900/80 rounded-lg py-1.5 px-2 border border-slate-800">
                      <span className="text-[10px] text-slate-400 block">Manos</span>
                      <span className="text-sm font-bold font-mono text-white">
                        {pendingSession.hands.toLocaleString()}
                      </span>
                    </div>
                    <div className="bg-slate-900/80 rounded-lg py-1.5 px-2 border border-slate-800">
                      <span className="text-[10px] text-slate-400 block">bb/100</span>
                      <span
                        className={`text-sm font-bold font-mono ${
                          previewBb100 === null
                            ? "text-slate-400"
                            : previewBb100 >= 0
                            ? "text-emerald-400"
                            : "text-rose-400"
                        }`}
                      >
                        {previewBb100 !== null
                          ? `${previewBb100 >= 0 ? "+" : ""}${previewBb100.toFixed(1)}`
                          : "—"}
                      </span>
                    </div>
                    <div className="bg-slate-900/80 rounded-lg py-1.5 px-2 border border-slate-800">
                      <span className="text-[10px] text-slate-400 flex items-center justify-center gap-0.5">
                        <Zap className="w-2.5 h-2.5 text-amber-400" />
                        Manos/Hr
                      </span>
                      <span className="text-sm font-bold font-mono text-amber-300">
                        {pendingSession.handsPerHour > 0
                          ? pendingSession.handsPerHour.toLocaleString()
                          : "—"}
                      </span>
                    </div>
                    <div className="bg-slate-900/80 rounded-lg py-1.5 px-2 border border-slate-800">
                      <span className="text-[10px] text-slate-400 flex items-center justify-center gap-0.5">
                        <Layers className="w-2.5 h-2.5 text-indigo-400" />
                        Mesas Simult.
                      </span>
                      <span className="text-sm font-bold font-mono text-indigo-300">
                        {pendingSession.avgTables > 0
                          ? pendingSession.avgTables.toFixed(1)
                          : "—"}
                      </span>
                    </div>
                  </div>

                  {pendingSession.evBbWon !== null && (
                    <div className="text-[10px] text-sky-300 font-mono text-center">
                      PT4 EV de sesión: {pendingSession.evBbWon >= 0 ? "+" : ""}
                      {pendingSession.evBbWon.toFixed(1)} BB
                      {pendingSession.evBb100 !== null &&
                        ` (${pendingSession.evBb100 >= 0 ? "+" : ""}${pendingSession.evBb100} EV bb/100)`}
                    </div>
                  )}

                  {pendingSession.warmup && (
                    <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1.5 border-t border-slate-800/80 text-[10px]">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-semibold border ${
                          pendingSession.warmup.status === "COMPLETED"
                            ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/35"
                            : pendingSession.warmup.status === "PARTIAL"
                            ? "bg-amber-500/15 text-amber-300 border-amber-500/35"
                            : "bg-rose-500/15 text-rose-300 border-rose-500/35"
                        }`}
                      >
                        <Flame className="w-3 h-3" />
                        <span>
                          {pendingSession.warmup.status === "COMPLETED"
                            ? `Warm-up completo (${pendingSession.warmup.completedCount}/${pendingSession.warmup.totalCount})`
                            : pendingSession.warmup.status === "PARTIAL"
                            ? `Warm-up incompleto (${pendingSession.warmup.completedCount}/${pendingSession.warmup.totalCount})`
                            : `Sin warm-up (${pendingSession.warmup.completedCount}/${pendingSession.warmup.totalCount})`}
                        </span>
                      </span>
                      <span className="text-slate-500">
                        Checklist reiniciado para la próxima sesión
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* Calidad de Juego */}
              <div>
                <label className="text-[11px] text-slate-400 block mb-2">
                  Nivel de Juego Desarrollado
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setGameQuality("A_GAME")}
                    className={`py-2 px-3 rounded-lg text-xs font-semibold border flex flex-col items-center gap-1 transition-all ${
                      gameQuality === "A_GAME"
                        ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/50"
                        : "bg-slate-950 text-slate-400 border-slate-800 hover:text-white"
                    }`}
                  >
                    <Smile className="w-4 h-4 text-emerald-400" />
                    <span>A-Game</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setGameQuality("B_GAME")}
                    className={`py-2 px-3 rounded-lg text-xs font-semibold border flex flex-col items-center gap-1 transition-all ${
                      gameQuality === "B_GAME"
                        ? "bg-amber-500/20 text-amber-300 border-amber-500/50"
                        : "bg-slate-950 text-slate-400 border-slate-800 hover:text-white"
                    }`}
                  >
                    <Meh className="w-4 h-4 text-amber-400" />
                    <span>B-Game</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setGameQuality("C_GAME")}
                    className={`py-2 px-3 rounded-lg text-xs font-semibold border flex flex-col items-center gap-1 transition-all ${
                      gameQuality === "C_GAME"
                        ? "bg-rose-500/20 text-rose-300 border-rose-500/50"
                        : "bg-slate-950 text-slate-400 border-slate-800 hover:text-white"
                    }`}
                  >
                    <Frown className="w-4 h-4 text-rose-400" />
                    <span>C-Game</span>
                  </button>
                </div>
              </div>

              {/* Cumplimiento de Reglas */}
              <div>
                <label className="text-[11px] text-slate-400 block mb-1.5">
                  ¿Respetaste tu plan técnico y Stop-Loss?
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setRespectedPlan(true)}
                    className={`py-2 rounded-lg text-xs font-medium border transition-colors ${
                      respectedPlan
                        ? "bg-indigo-600 text-white border-indigo-500"
                        : "bg-slate-950 text-slate-400 border-slate-800"
                    }`}
                  >
                    ✓ Sí, jugué disciplinado
                  </button>
                  <button
                    type="button"
                    onClick={() => setRespectedPlan(false)}
                    className={`py-2 rounded-lg text-xs font-medium border transition-colors ${
                      !respectedPlan
                        ? "bg-rose-600 text-white border-rose-500"
                        : "bg-slate-950 text-slate-400 border-slate-800"
                    }`}
                  >
                    ✗ No, me desvié / hubo tilt
                  </button>
                </div>
              </div>

              {/* Resultado, Mesas Simultáneas, Manos (manual) y Tiempo */}
              <div className={`grid gap-3 ${pendingSession ? "grid-cols-3" : "grid-cols-2 sm:grid-cols-4"}`}>
                <div>
                  <label className="text-[11px] text-slate-400 block mb-1">
                    Balance en BBs {pendingSession?.bbWon !== null && pendingSession ? "(PT4)" : ""}
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    value={bbResult}
                    onChange={(e) => setBbResult(e.target.value)}
                    placeholder="+150 o -80"
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="text-[11px] text-slate-400 block mb-1">
                    Mesas simult.
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    max={24}
                    value={avgTablesInput}
                    onChange={(e) => setAvgTablesInput(e.target.value)}
                    placeholder="Ej: 4"
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-indigo-500"
                  />
                </div>

                {!pendingSession && (
                  <div>
                    <label className="text-[11px] text-slate-400 block mb-1">
                      Manos (para bb/100)
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={manualHandsInput}
                      onChange={(e) => setManualHandsInput(e.target.value)}
                      placeholder="Ej: 450"
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                )}

                <div>
                  <label className="text-[11px] text-slate-400 block mb-1">
                    Duración (min)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={600}
                    value={durationMinutes}
                    onChange={(e) => setDurationMinutes(Number(e.target.value))}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              {/* Warm-up en cierre manual o sesión recuperada desde PT4 */}
              {(!pendingSession || (pendingSession.recoveredFromPt4 && !pendingSession.warmup)) && (
                <div>
                  <label className="text-[11px] text-slate-400 block mb-1.5">
                    ¿Hiciste el Warm-up antes de esta sesión?
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: "COMPLETED", label: "✓ Completo", active: "bg-emerald-500/20 text-emerald-300 border-emerald-500/50" },
                        { id: "PARTIAL", label: "⚠ Incompleto", active: "bg-amber-500/20 text-amber-300 border-amber-500/50" },
                        { id: "SKIPPED", label: "✗ Sin warm-up", active: "bg-rose-500/20 text-rose-300 border-rose-500/50" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setManualWarmupStatus(opt.id)}
                        className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold border transition-colors ${
                          manualWarmupStatus === opt.id
                            ? opt.active
                            : "bg-slate-950 text-slate-400 border-slate-800 hover:text-white"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Reflexión o Nota */}
              <div>
                <label className="text-[11px] text-slate-400 block mb-1">
                  Aprendizaje clave / Cierre mental
                </label>
                <textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="¿Cómo sentiste el ritmo y la cantidad de mesas? ¿Qué spot te generó dudas?"
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-500 resize-none"
                />
              </div>

              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs transition-colors flex items-center justify-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5" />
                <span>
                  {pendingSession
                    ? "Guardar Cierre y Vincular al Análisis"
                    : "Registrar Cierre de Sesión"}
                </span>
              </button>
            </form>
          )}
        </div>

        {/* Historial de Sesiones (7 cols) */}
        <div className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between pb-2 border-b border-slate-800">
            <div className="flex items-center gap-2 text-white font-semibold text-sm">
              <History className="w-4 h-4 text-slate-400" />
              <span>Bitácora de Sesiones Anteriores</span>
            </div>
            <span className="text-xs text-slate-500 font-mono">
              {history.length} registradas
            </span>
          </div>

          {history.length === 0 ? (
            <div className="py-10 text-center text-slate-500 text-xs">
              Aún no has registrado cierres de sesión. Al terminar tu sesión en el reloj, completa el Cool-down para guardar el registro vinculado aquí y en tu análisis por mesas simultáneas y volumen.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[540px] overflow-y-auto pr-1">
              {history.map((rec) => {
                return (
                  <div
                    key={rec.id}
                    className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            rec.gameQuality === "A_GAME"
                              ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                              : rec.gameQuality === "B_GAME"
                              ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                              : "bg-rose-500/20 text-rose-300 border border-rose-500/40"
                          }`}
                        >
                          {rec.gameQuality.replace("_", " ")}
                        </span>

                        {rec.warmup && (
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${
                              rec.warmup.status === "COMPLETED"
                                ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/35"
                                : rec.warmup.status === "PARTIAL"
                                ? "bg-amber-500/15 text-amber-300 border-amber-500/35"
                                : "bg-rose-500/15 text-rose-300 border-rose-500/35"
                            }`}
                          >
                            {rec.warmup.status === "COMPLETED"
                              ? rec.warmup.totalCount > 1
                                ? `✓ Warm-up (${rec.warmup.completedCount}/${rec.warmup.totalCount})`
                                : "✓ Warm-up completo"
                              : rec.warmup.status === "PARTIAL"
                              ? rec.warmup.totalCount > 1
                                ? `⚠ Warm-up incompleto (${rec.warmup.completedCount}/${rec.warmup.totalCount})`
                                : "⚠ Warm-up incompleto"
                              : rec.warmup.totalCount > 1
                              ? `✗ Sin warm-up (${rec.warmup.completedCount}/${rec.warmup.totalCount})`
                              : "✗ Sin warm-up"}
                          </span>
                        )}

                        <span className="text-slate-400 text-[11px]">{rec.date}</span>
                        <span className="text-slate-600">·</span>
                        <span className="text-slate-400 text-[11px]">
                          {rec.durationMinutes} min
                        </span>

                        {typeof rec.hands === "number" && (
                          <>
                            <span className="text-slate-600">·</span>
                            <span className="text-indigo-300 font-mono text-[11px]">
                              {rec.hands.toLocaleString()} manos · {rec.handsPerHour ?? 0} h/hr ·{" "}
                              {rec.avgTables ?? 0} mesas
                            </span>
                          </>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <div className="text-right font-mono space-y-0.5">
                          {(() => {
                            const computedRecBb100 =
                              typeof rec.bb100 === "number"
                                ? rec.bb100
                                : typeof rec.hands === "number" && rec.hands > 0
                                ? Number(((rec.bbResult / rec.hands) * 100).toFixed(1))
                                : null;
                            return (
                              <>
                                {computedRecBb100 !== null && (
                                  <span
                                    className={`inline-block px-2 py-0.5 rounded-md text-[11px] font-bold border ${
                                      computedRecBb100 >= 0
                                        ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/35"
                                        : "bg-rose-500/15 text-rose-300 border-rose-500/35"
                                    }`}
                                  >
                                    {computedRecBb100 >= 0 ? "+" : ""}
                                    {computedRecBb100.toFixed(1)} bb/100
                                  </span>
                                )}
                                <span
                                  className={`block text-[11px] font-bold ${
                                    rec.bbResult > 0
                                      ? "text-emerald-400"
                                      : rec.bbResult < 0
                                      ? "text-rose-400"
                                      : "text-slate-400"
                                  }`}
                                >
                                  {rec.bbResult > 0 ? `+${rec.bbResult}` : rec.bbResult} BB
                                </span>
                              </>
                            );
                          })()}
                        </div>
                        <button
                          onClick={() => deleteRecord(rec.id)}
                          className="text-slate-500 hover:text-rose-400 p-1 transition-colors"
                          title="Eliminar registro"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {rec.notes && (
                      <p className="text-xs text-slate-300 bg-slate-900/80 p-2 rounded border border-slate-800 leading-relaxed">
                        {rec.notes}
                      </p>
                    )}

                    <div className="text-[10px] text-slate-500 flex items-center gap-1.5">
                      {rec.respectedPlan ? (
                        <span className="text-emerald-400">
                          ✓ Plan y disciplina respetados
                        </span>
                      ) : (
                        <span className="text-rose-400">
                          ⚠ Hubo desvíos del plan de juego
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
