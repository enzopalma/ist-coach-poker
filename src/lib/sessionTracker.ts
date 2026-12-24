import { Pt4DatabaseSummary } from "@/data/pt4Analytics";

export type SessionQuality = "A_GAME" | "B_GAME" | "C_GAME";

export type WarmupStatus = "COMPLETED" | "PARTIAL" | "SKIPPED";

export interface WarmupSnapshot {
  status: WarmupStatus;
  completedCount: number;
  totalCount: number;
}

export interface WarmupChecklistItem {
  id: string;
  label: string;
  completed: boolean;
}

export const DEFAULT_WARMUP_ITEMS: WarmupChecklistItem[] = [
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

export const WARMUP_ITEMS_STORAGE_KEY = "ist-coach-warmup-items-v3";

export interface Pt4AnchorSnapshot {
  source: "POSTGRES_LIVE" | "SUPABASE_CLOUD";
  playerName: string;
  totalHands: number;
  totalBbWon: number;
  totalEvBbWon: number;
  netWonUsd: number;
  syncedAt?: string;
}

export interface ActiveSessionState {
  isRunning: boolean;
  startedAtIso: string | null;
  accumulatedSeconds: number;
  segmentStartedAtMs: number | null;
  pausedAtMs?: number | null;
  // Tracking de mesas abiertas ponderado por tiempo (mesas * segundos)
  currentTables: number;
  tableSecondsAccumulated: number;
  trackedTableSeconds: number;
  tableSegmentStartedAtMs: number | null;
  tableTimeBreakdown: Record<string, number>;
  manualTableOverride: boolean;
  // Tracking real de manos y resultado desde PT4
  pt4Hands: number;
  manualHandsOffset: number;
  pt4BbWon: number;
  manualBbOffset: number;
  pt4EvBbWon: number;
  pt4NetWonUsd: number;
  lastPt4Anchor: Pt4AnchorSnapshot | null;
}

export interface SavedSessionRecord {
  id: string;
  startedAtIso: string;
  endedAtIso: string;
  durationSeconds: number;
  hands: number;
  handsPerHour: number;
  avgTables: number;
  tableTimeBreakdown?: Record<string, number>;
  bbWon: number | null;
  evBbWon: number | null;
  bb100: number | null;
  evBb100: number | null;
  netWonUsd: number | null;
  source: "POSTGRES_LIVE" | "SUPABASE_CLOUD" | "MANUAL";
  gameQuality?: SessionQuality;
  respectedPlan?: boolean;
  notes?: string;
  warmup?: WarmupSnapshot;
}

export interface PendingCooldownSession {
  id: string;
  startedAtIso: string;
  endedAtIso: string;
  durationSeconds: number;
  hands: number;
  handsPerHour: number;
  avgTables: number;
  tableTimeBreakdown?: Record<string, number>;
  bbWon: number | null;
  evBbWon: number | null;
  bb100: number | null;
  evBb100: number | null;
  netWonUsd: number | null;
  source: "POSTGRES_LIVE" | "SUPABASE_CLOUD" | "MANUAL";
  warmup?: WarmupSnapshot;
  recoveredFromPt4?: boolean;
}

export interface TableBreakdownEntry {
  tables: number;
  seconds: number;
}

export interface LiveSessionMetrics {
  elapsedSeconds: number;
  totalHands: number;
  handsPerHour: number;
  handsPerTableHour: number | null;
  avgTables: number;
  trackedTableSeconds: number;
  tableBreakdown: TableBreakdownEntry[];
  isCalibrating: boolean;
  totalBbWon: number;
  hasWinrateData: boolean;
  bb100: number | null;
  evBb100: number | null;
}

export interface DifferentialBucket {
  id: string;
  label: string;
  sessionsCount: number;
  totalHands: number;
  totalMinutes: number;
  avgHandsPerHour: number;
  avgTables: number;
  handsWithBb: number;
  totalBbWon: number;
  bb100: number | null;
  evBb100: number | null;
  aGamePct: number | null;
}

export const ACTIVE_SESSION_STORAGE_KEY = "ist-coach-live-session-v3";
export const SESSION_HISTORY_STORAGE_KEY = "ist-coach-session-history-v1";
export const PENDING_COOLDOWN_STORAGE_KEY = "ist-coach-pending-cooldown-v1";

export function createInitialSessionState(initialTables = 0): ActiveSessionState {
  return {
    isRunning: false,
    startedAtIso: null,
    accumulatedSeconds: 0,
    segmentStartedAtMs: null,
    pausedAtMs: null,
    currentTables: initialTables,
    tableSecondsAccumulated: 0,
    trackedTableSeconds: 0,
    tableSegmentStartedAtMs: null,
    tableTimeBreakdown: {},
    manualTableOverride: false,
    pt4Hands: 0,
    manualHandsOffset: 0,
    pt4BbWon: 0,
    manualBbOffset: 0,
    pt4EvBbWon: 0,
    pt4NetWonUsd: 0,
    lastPt4Anchor: null,
  };
}

export function isLivePt4Source(
  source: Pt4DatabaseSummary["source"] | undefined
): source is "POSTGRES_LIVE" | "SUPABASE_CLOUD" {
  return source === "POSTGRES_LIVE" || source === "SUPABASE_CLOUD";
}

export function extractPt4Anchor(summary: Pt4DatabaseSummary): Pt4AnchorSnapshot | null {
  if (!isLivePt4Source(summary.source)) return null;
  const totalBbWon =
    typeof summary.totalBbWon === "number"
      ? summary.totalBbWon
      : Number(((summary.bb100 * summary.totalHands) / 100).toFixed(2));
  const totalEvBbWon =
    typeof summary.totalEvBbWon === "number"
      ? summary.totalEvBbWon
      : Number(((summary.evBb100 * summary.totalHands) / 100).toFixed(2));

  return {
    source: summary.source,
    playerName: summary.playerName,
    totalHands: summary.totalHands,
    totalBbWon,
    totalEvBbWon,
    netWonUsd: summary.netWonUsd,
    syncedAt: summary.syncedAt,
  };
}

export function getElapsedSeconds(session: ActiveSessionState, nowMs: number): number {
  if (!session.isRunning || session.segmentStartedAtMs === null) {
    return Math.max(0, Math.floor(session.accumulatedSeconds));
  }
  const activeDelta = Math.max(0, Math.floor((nowMs - session.segmentStartedAtMs) / 1000));
  return Math.max(0, Math.floor(session.accumulatedSeconds) + activeDelta);
}

/**
 * Consolida el tramo actual de mesas abiertas (mesas * segundos) dentro del estado
 * antes de pausar, cambiar de cantidad de mesas o guardar la sesión.
 */
export function flushTableSegment(
  session: ActiveSessionState,
  nowMs: number,
  keepRunningSegment: boolean
): ActiveSessionState {
  if (!session.isRunning || session.tableSegmentStartedAtMs === null) {
    return {
      ...session,
      tableSegmentStartedAtMs: keepRunningSegment ? nowMs : null,
    };
  }

  const segSecs = Math.max(0, (nowMs - session.tableSegmentStartedAtMs) / 1000);
  if (session.currentTables > 0 && segSecs > 0) {
    const key = String(session.currentTables);
    const prevBreakdown = session.tableTimeBreakdown || {};
    return {
      ...session,
      tableSecondsAccumulated: session.tableSecondsAccumulated + session.currentTables * segSecs,
      trackedTableSeconds: session.trackedTableSeconds + segSecs,
      tableTimeBreakdown: {
        ...prevBreakdown,
        [key]: (prevBreakdown[key] || 0) + segSecs,
      },
      tableSegmentStartedAtMs: keepRunningSegment ? nowMs : null,
    };
  }

  return {
    ...session,
    tableSegmentStartedAtMs: keepRunningSegment ? nowMs : null,
  };
}

export function computeLiveSessionMetrics(
  session: ActiveSessionState,
  nowMs: number
): LiveSessionMetrics {
  const elapsedSeconds = getElapsedSeconds(session, nowMs);
  const totalHands = Math.max(0, session.pt4Hands + session.manualHandsOffset);

  const handsPerHour =
    elapsedSeconds >= 10 && totalHands > 0
      ? Math.round(totalHands / (elapsedSeconds / 3600))
      : 0;

  // Integración en vivo de mesas * tiempo (ponderado por segundos/minutos exactos)
  const activeSegSecs =
    session.isRunning && session.tableSegmentStartedAtMs !== null
      ? Math.max(0, (nowMs - session.tableSegmentStartedAtMs) / 1000)
      : 0;

  const liveTableSecs =
    session.tableSecondsAccumulated +
    (session.currentTables > 0 ? session.currentTables * activeSegSecs : 0);
  const liveTrackedSecs =
    session.trackedTableSeconds + (session.currentTables > 0 ? activeSegSecs : 0);

  const avgTables =
    liveTrackedSecs > 0
      ? Number((liveTableSecs / liveTrackedSecs).toFixed(1))
      : session.currentTables > 0
      ? Number(session.currentTables.toFixed(1))
      : 0;

  // Desglose por cantidad de mesas (ej: 4 mesas -> 30m, 5 mesas -> 30m)
  const mergedBreakdown: Record<string, number> = { ...(session.tableTimeBreakdown || {}) };
  if (session.currentTables > 0 && activeSegSecs > 0) {
    const k = String(session.currentTables);
    mergedBreakdown[k] = (mergedBreakdown[k] || 0) + activeSegSecs;
  }

  const tableBreakdown: TableBreakdownEntry[] = Object.entries(mergedBreakdown)
    .map(([k, secs]) => ({ tables: Number(k), seconds: Math.round(secs) }))
    .filter((entry) => entry.tables > 0 && entry.seconds >= 1)
    .sort((a, b) => a.tables - b.tables);

  const handsPerTableHour =
    handsPerHour > 0 && avgTables > 0 ? Math.round(handsPerHour / avgTables) : null;

  const isCalibrating = totalHands > 0 && elapsedSeconds > 0 && elapsedSeconds < 120;

  const manualBbOffset =
    typeof session.manualBbOffset === "number" && !Number.isNaN(session.manualBbOffset)
      ? session.manualBbOffset
      : 0;
  const totalBbWon = Number((session.pt4BbWon + manualBbOffset).toFixed(2));
  const hasWinrateData = session.pt4Hands > 0 || manualBbOffset !== 0;

  const bb100 =
    totalHands > 0 && hasWinrateData
      ? Number(((totalBbWon / totalHands) * 100).toFixed(1))
      : null;

  const evBb100 =
    session.pt4Hands > 0
      ? Number(((session.pt4EvBbWon / session.pt4Hands) * 100).toFixed(1))
      : null;

  return {
    elapsedSeconds,
    totalHands,
    handsPerHour,
    handsPerTableHour,
    avgTables,
    trackedTableSeconds: Math.round(liveTrackedSecs),
    tableBreakdown,
    isCalibrating,
    totalBbWon,
    hasWinrateData,
    bb100,
    evBb100,
  };
}

export function formatClock(secs: number) {
  const safe = Math.max(0, Math.floor(secs));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  const hours = h.toString().padStart(2, "0");
  const minutes = m.toString().padStart(2, "0");
  const seconds = s.toString().padStart(2, "0");
  return {
    hours,
    minutes,
    seconds,
    compact: h > 0 ? `${hours}:${minutes}:${seconds}` : `${minutes}:${seconds}`,
    full: `${hours}:${minutes}:${seconds}`,
  };
}

export function formatDurationShort(secs: number): string {
  const safe = Math.max(0, Math.floor(secs));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  if (h > 0) return `${h}h ${m.toString().padStart(2, "0")}m`;
  if (m > 0) return `${m}m`;
  return `${safe}s`;
}

export function loadActiveSession(): ActiveSessionState {
  try {
    const raw = localStorage.getItem(ACTIVE_SESSION_STORAGE_KEY);
    if (!raw) return createInitialSessionState();
    const parsed = JSON.parse(raw) as Partial<ActiveSessionState>;
    const base = createInitialSessionState();
    return {
      ...base,
      ...parsed,
      currentTables:
        typeof parsed.currentTables === "number" && parsed.currentTables >= 0
          ? parsed.currentTables
          : 0,
      tableSecondsAccumulated:
        typeof parsed.tableSecondsAccumulated === "number" ? parsed.tableSecondsAccumulated : 0,
      trackedTableSeconds:
        typeof parsed.trackedTableSeconds === "number" ? parsed.trackedTableSeconds : 0,
      tableTimeBreakdown:
        parsed.tableTimeBreakdown && typeof parsed.tableTimeBreakdown === "object"
          ? parsed.tableTimeBreakdown
          : {},
      manualBbOffset:
        typeof parsed.manualBbOffset === "number" && !Number.isNaN(parsed.manualBbOffset)
          ? parsed.manualBbOffset
          : 0,
    };
  } catch {
    return createInitialSessionState();
  }
}

export function persistActiveSession(session: ActiveSessionState): void {
  try {
    localStorage.setItem(ACTIVE_SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Ignorar errores de cuota
  }
}

export function loadSessionHistory(): SavedSessionRecord[] {
  try {
    const raw = localStorage.getItem(SESSION_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedSessionRecord[]) : [];
  } catch {
    return [];
  }
}

export function persistSessionHistory(records: SavedSessionRecord[]): void {
  try {
    localStorage.setItem(SESSION_HISTORY_STORAGE_KEY, JSON.stringify(records));
  } catch {
    // Ignorar errores de cuota
  }
}

export function loadPendingCooldown(): PendingCooldownSession | null {
  try {
    const raw = localStorage.getItem(PENDING_COOLDOWN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingCooldownSession;
    return parsed && typeof parsed.id === "string" ? parsed : null;
  } catch {
    return null;
  }
}

export function persistPendingCooldown(pending: PendingCooldownSession | null): void {
  try {
    if (pending) {
      localStorage.setItem(PENDING_COOLDOWN_STORAGE_KEY, JSON.stringify(pending));
    } else {
      localStorage.removeItem(PENDING_COOLDOWN_STORAGE_KEY);
    }
  } catch {
    // Ignorar errores de cuota
  }
}

export function loadWarmupItems(): WarmupChecklistItem[] {
  try {
    const raw = localStorage.getItem(WARMUP_ITEMS_STORAGE_KEY);
    if (!raw) return DEFAULT_WARMUP_ITEMS;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed as WarmupChecklistItem[];
    }
    return DEFAULT_WARMUP_ITEMS;
  } catch {
    return DEFAULT_WARMUP_ITEMS;
  }
}

export function persistWarmupItems(items: WarmupChecklistItem[]): void {
  try {
    localStorage.setItem(WARMUP_ITEMS_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignorar errores de cuota
  }
}

export function computeWarmupSnapshot(items: WarmupChecklistItem[]): WarmupSnapshot {
  const totalCount = items.length;
  const completedCount = items.filter((it) => it.completed).length;
  const status: WarmupStatus =
    totalCount > 0 && completedCount === totalCount
      ? "COMPLETED"
      : completedCount > 0
      ? "PARTIAL"
      : "SKIPPED";
  return { status, completedCount, totalCount };
}

export function computeDifferentialBuckets(
  records: SavedSessionRecord[],
  mode: "TABLES" | "HANDS" | "WARMUP"
): DifferentialBucket[] {
  const specs =
    mode === "TABLES"
      ? [
          {
            id: "t-1",
            label: "1 mesa",
            match: (r: SavedSessionRecord) => r.avgTables > 0 && r.avgTables < 1.5,
          },
          {
            id: "t-2",
            label: "2 mesas",
            match: (r: SavedSessionRecord) => r.avgTables >= 1.5 && r.avgTables < 2.5,
          },
          {
            id: "t-3",
            label: "3 mesas",
            match: (r: SavedSessionRecord) => r.avgTables >= 2.5 && r.avgTables < 3.5,
          },
          {
            id: "t-4",
            label: "4 mesas",
            match: (r: SavedSessionRecord) => r.avgTables >= 3.5 && r.avgTables < 4.5,
          },
          {
            id: "t-5",
            label: "5 mesas",
            match: (r: SavedSessionRecord) => r.avgTables >= 4.5 && r.avgTables < 5.5,
          },
          {
            id: "t-6",
            label: "6 mesas",
            match: (r: SavedSessionRecord) => r.avgTables >= 5.5 && r.avgTables < 6.5,
          },
          {
            id: "t-7",
            label: "7 mesas",
            match: (r: SavedSessionRecord) => r.avgTables >= 6.5 && r.avgTables < 7.5,
          },
          {
            id: "t-8plus",
            label: "8+ mesas",
            match: (r: SavedSessionRecord) => r.avgTables >= 7.5,
          },
        ]
      : mode === "HANDS"
      ? [
          {
            id: "h-short",
            label: "< 250 manos",
            match: (r: SavedSessionRecord) => r.hands < 250,
          },
          {
            id: "h-mid",
            label: "250 – 500 manos",
            match: (r: SavedSessionRecord) => r.hands >= 250 && r.hands < 500,
          },
          {
            id: "h-long",
            label: "500 – 900 manos",
            match: (r: SavedSessionRecord) => r.hands >= 500 && r.hands < 900,
          },
          {
            id: "h-marathon",
            label: "900+ manos",
            match: (r: SavedSessionRecord) => r.hands >= 900,
          },
        ]
      : [
          {
            id: "w-completed",
            label: "Warm-up completo",
            match: (r: SavedSessionRecord) => r.warmup?.status === "COMPLETED",
          },
          {
            id: "w-partial",
            label: "Warm-up incompleto",
            match: (r: SavedSessionRecord) => r.warmup?.status === "PARTIAL",
          },
          {
            id: "w-skipped",
            label: "Sin warm-up",
            match: (r: SavedSessionRecord) => r.warmup?.status === "SKIPPED",
          },
        ];

  const buckets: DifferentialBucket[] = [];

  for (const spec of specs) {
    const matched = records.filter(spec.match);
    if (matched.length === 0) continue;

    let totalHands = 0;
    let totalSeconds = 0;
    let weightedTablesSum = 0;
    let handsWithBb = 0;
    let totalBbWon = 0;
    let handsWithEv = 0;
    let totalEvBbWon = 0;
    let qualityCount = 0;
    let aGameCount = 0;

    for (const r of matched) {
      totalHands += r.hands;
      totalSeconds += r.durationSeconds;
      const weight = Math.max(1, r.durationSeconds);
      weightedTablesSum += r.avgTables * weight;

      if (typeof r.bbWon === "number" && r.hands > 0) {
        handsWithBb += r.hands;
        totalBbWon += r.bbWon;
      }
      if (typeof r.evBbWon === "number" && r.hands > 0) {
        handsWithEv += r.hands;
        totalEvBbWon += r.evBbWon;
      }
      if (r.gameQuality) {
        qualityCount += 1;
        if (r.gameQuality === "A_GAME") aGameCount += 1;
      }
    }

    const totalHours = totalSeconds / 3600;
    const avgHandsPerHour = totalHours > 0 ? Math.round(totalHands / totalHours) : 0;
    const avgTables =
      totalSeconds > 0
        ? Number((weightedTablesSum / totalSeconds).toFixed(1))
        : Number((matched.reduce((acc, r) => acc + r.avgTables, 0) / matched.length).toFixed(1));

    buckets.push({
      id: spec.id,
      label: spec.label,
      sessionsCount: matched.length,
      totalHands,
      totalMinutes: Math.round(totalSeconds / 60),
      avgHandsPerHour,
      avgTables,
      handsWithBb,
      totalBbWon: Number(totalBbWon.toFixed(1)),
      bb100: handsWithBb > 0 ? Number(((totalBbWon / handsWithBb) * 100).toFixed(1)) : null,
      evBb100: handsWithEv > 0 ? Number(((totalEvBbWon / handsWithEv) * 100).toFixed(1)) : null,
      aGamePct: qualityCount > 0 ? Math.round((aGameCount / qualityCount) * 100) : null,
    });
  }

  return buckets;
}
