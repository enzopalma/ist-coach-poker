import { Pt4DatabaseSummary } from "@/data/pt4Analytics";

export type TableSpeedMode = "REGULAR" | "ZOOM";
export type SessionQuality = "A_GAME" | "B_GAME" | "C_GAME";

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
  tableSpeed: TableSpeedMode;
  handsPerTableHour: number;
  pt4Hands: number;
  manualHandsOffset: number;
  pt4BbWon: number;
  pt4EvBbWon: number;
  pt4NetWonUsd: number;
  pt4TableSamplesSum: number;
  pt4TableSamplesCount: number;
  lastSampledSyncAt: string | null;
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
  paceAvgTables: number;
  pt4AvgTables: number | null;
  tableSpeed: TableSpeedMode;
  handsPerTableHour: number;
  bbWon: number | null;
  evBbWon: number | null;
  bb100: number | null;
  evBb100: number | null;
  netWonUsd: number | null;
  source: "POSTGRES_LIVE" | "SUPABASE_CLOUD" | "MANUAL";
  gameQuality?: SessionQuality;
  notes?: string;
}

export interface LiveSessionMetrics {
  elapsedSeconds: number;
  totalHands: number;
  handsPerHour: number;
  paceAvgTables: number;
  pt4AvgTables: number | null;
  isCalibrating: boolean;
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

export const ACTIVE_SESSION_STORAGE_KEY = "ist-coach-live-session-v2";
export const SESSION_HISTORY_STORAGE_KEY = "ist-coach-session-history-v1";

export function getDefaultHandsPerTableHour(speed: TableSpeedMode): number {
  return speed === "ZOOM" ? 240 : 80;
}

export function createInitialSessionState(
  tableSpeed: TableSpeedMode = "REGULAR",
  handsPerTableHour?: number
): ActiveSessionState {
  return {
    isRunning: false,
    startedAtIso: null,
    accumulatedSeconds: 0,
    segmentStartedAtMs: null,
    tableSpeed,
    handsPerTableHour: handsPerTableHour ?? getDefaultHandsPerTableHour(tableSpeed),
    pt4Hands: 0,
    manualHandsOffset: 0,
    pt4BbWon: 0,
    pt4EvBbWon: 0,
    pt4NetWonUsd: 0,
    pt4TableSamplesSum: 0,
    pt4TableSamplesCount: 0,
    lastSampledSyncAt: null,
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

  const ratePerTable = Math.max(10, session.handsPerTableHour || getDefaultHandsPerTableHour(session.tableSpeed));
  const paceAvgTables =
    handsPerHour > 0 ? Number((handsPerHour / ratePerTable).toFixed(1)) : 0;

  const pt4AvgTables =
    session.pt4TableSamplesCount > 0
      ? Number((session.pt4TableSamplesSum / session.pt4TableSamplesCount).toFixed(1))
      : null;

  const isCalibrating = totalHands > 0 && elapsedSeconds > 0 && elapsedSeconds < 120;

  const bb100 =
    session.pt4Hands > 0
      ? Number(((session.pt4BbWon / session.pt4Hands) * 100).toFixed(1))
      : null;

  const evBb100 =
    session.pt4Hands > 0
      ? Number(((session.pt4EvBbWon / session.pt4Hands) * 100).toFixed(1))
      : null;

  return {
    elapsedSeconds,
    totalHands,
    handsPerHour,
    paceAvgTables,
    pt4AvgTables,
    isCalibrating,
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
  if (m > 0) return `${m} min`;
  return `${safe} seg`;
}

export function loadActiveSession(): ActiveSessionState {
  try {
    const raw = localStorage.getItem(ACTIVE_SESSION_STORAGE_KEY);
    if (!raw) return createInitialSessionState();
    const parsed = JSON.parse(raw) as Partial<ActiveSessionState>;
    const speed: TableSpeedMode = parsed.tableSpeed === "ZOOM" ? "ZOOM" : "REGULAR";
    const base = createInitialSessionState(speed, parsed.handsPerTableHour);
    return {
      ...base,
      ...parsed,
      tableSpeed: speed,
      handsPerTableHour:
        typeof parsed.handsPerTableHour === "number" && parsed.handsPerTableHour >= 10
          ? parsed.handsPerTableHour
          : getDefaultHandsPerTableHour(speed),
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

export function computeDifferentialBuckets(
  records: SavedSessionRecord[],
  mode: "TABLES" | "HANDS"
): DifferentialBucket[] {
  const specs =
    mode === "TABLES"
      ? [
          { id: "t-low", label: "1 – 3 mesas", match: (r: SavedSessionRecord) => r.avgTables > 0 && r.avgTables < 3.5 },
          { id: "t-mid", label: "4 – 5 mesas", match: (r: SavedSessionRecord) => r.avgTables >= 3.5 && r.avgTables < 5.5 },
          { id: "t-high", label: "6 – 7 mesas", match: (r: SavedSessionRecord) => r.avgTables >= 5.5 && r.avgTables < 7.5 },
          { id: "t-ultra", label: "8+ mesas", match: (r: SavedSessionRecord) => r.avgTables >= 7.5 },
        ]
      : [
          { id: "h-short", label: "< 250 manos", match: (r: SavedSessionRecord) => r.hands < 250 },
          { id: "h-mid", label: "250 – 500 manos", match: (r: SavedSessionRecord) => r.hands >= 250 && r.hands < 500 },
          { id: "h-long", label: "500 – 900 manos", match: (r: SavedSessionRecord) => r.hands >= 500 && r.hands < 900 },
          { id: "h-marathon", label: "900+ manos", match: (r: SavedSessionRecord) => r.hands >= 900 },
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
