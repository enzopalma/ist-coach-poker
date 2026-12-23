import { SavedSessionRecord } from "@/lib/sessionTracker";

export interface Pt4RawHandRow {
  played_at: string | Date;
  id_table: number | string | null;
  amt_won: number | string | null;
  bb_won: number | string | null;
  ev_bb_won: number | string | null;
}

export interface DetectedPt4Session {
  id: string;
  startedAtIso: string;
  endedAtIso: string;
  durationSeconds: number;
  hands: number;
  handsPerHour: number;
  avgTables: number;
  maxTables: number;
  tableTimeBreakdown: Record<string, number>;
  bbWon: number;
  evBbWon: number;
  bb100: number;
  evBb100: number;
  netWonUsd: number;
  source: "POSTGRES_LIVE" | "SUPABASE_CLOUD";
}

interface RawSessionCluster {
  startMs: number;
  lastMs: number;
  hands: number;
  bbWon: number;
  evBbWon: number;
  netWonUsd: number;
  tableTimestamps: Map<string, number[]>;
}

const TABLE_ACTIVE_GAP_MS = 4 * 60 * 1000; // 4 min sin manos en una mesa => cerrada o pausa
const TABLE_TAIL_PAD_MS = 45 * 1000; // ~45s de cola tras la última mano de una mesa

function computeSimultaneousTables(cluster: RawSessionCluster): {
  avgTables: number;
  maxTables: number;
  tableTimeBreakdown: Record<string, number>;
} {
  const events: Array<[number, number]> = [];
  const capEndMs = cluster.lastMs + TABLE_TAIL_PAD_MS;

  for (const times of cluster.tableTimestamps.values()) {
    if (times.length === 0) continue;
    let segStart = times[0];
    let segEnd = times[0];
    for (let i = 1; i < times.length; i++) {
      if (times[i] - segEnd <= TABLE_ACTIVE_GAP_MS) {
        segEnd = times[i];
      } else {
        events.push([segStart, 1], [Math.min(segEnd + TABLE_TAIL_PAD_MS, capEndMs), -1]);
        segStart = times[i];
        segEnd = times[i];
      }
    }
    events.push([segStart, 1], [Math.min(segEnd + TABLE_TAIL_PAD_MS, capEndMs), -1]);
  }

  events.sort((a, b) => a[0] - b[0] || a[1] - b[1]);

  let active = 0;
  let maxTables = 0;
  let prevT: number | null = null;
  let tableSecs = 0;
  let trackedSecs = 0;
  const breakdown: Record<string, number> = {};

  for (const [t, delta] of events) {
    if (prevT !== null && t > prevT && active > 0) {
      const dt = (t - prevT) / 1000;
      tableSecs += active * dt;
      trackedSecs += dt;
      const key = String(active);
      breakdown[key] = (breakdown[key] || 0) + dt;
    }
    active += delta;
    if (active > maxTables) maxTables = active;
    prevT = t;
  }

  const roundedBreakdown: Record<string, number> = {};
  for (const [k, secs] of Object.entries(breakdown)) {
    const r = Math.round(secs);
    if (r >= 1) roundedBreakdown[k] = r;
  }

  const avgTables =
    trackedSecs > 0
      ? Number((tableSecs / trackedSecs).toFixed(1))
      : cluster.tableTimestamps.size > 0
      ? 1
      : 0;

  return {
    avgTables,
    maxTables: Math.max(1, maxTables),
    tableTimeBreakdown: roundedBreakdown,
  };
}

/**
 * Agrupa manos ordenadas cronológicamente desde PT4 en sesiones diferenciadas
 * por un corte de inactividad (por defecto 30 min, igual que PokerTracker 4)
 * y calcula mesas simultáneas promedio reales mediante sweep-line por mesa.
 */
export function detectSessionsFromHandRows(
  rows: Pt4RawHandRow[],
  options: {
    source: "POSTGRES_LIVE" | "SUPABASE_CLOUD";
    gapMinutes?: number;
    minHands?: number;
    maxSessions?: number;
  }
): DetectedPt4Session[] {
  const gapMs = Math.max(5, options.gapMinutes ?? 30) * 60 * 1000;
  const minHands = options.minHands ?? 5;
  const maxSessions = options.maxSessions ?? 50;

  const clusters: RawSessionCluster[] = [];
  let current: RawSessionCluster | null = null;

  for (const row of rows) {
    const t = new Date(row.played_at).getTime();
    if (Number.isNaN(t)) continue;

    if (!current || t - current.lastMs > gapMs) {
      if (current) clusters.push(current);
      current = {
        startMs: t,
        lastMs: t,
        hands: 0,
        bbWon: 0,
        evBbWon: 0,
        netWonUsd: 0,
        tableTimestamps: new Map(),
      };
    }

    current.lastMs = t;
    current.hands += 1;
    current.bbWon += Number(row.bb_won || 0);
    current.evBbWon += Number(row.ev_bb_won || 0);
    current.netWonUsd += Number(row.amt_won || 0);

    const tableKey =
      row.id_table !== null && row.id_table !== undefined ? String(row.id_table) : "t-0";
    let list = current.tableTimestamps.get(tableKey);
    if (!list) {
      list = [];
      current.tableTimestamps.set(tableKey, list);
    }
    list.push(t);
  }

  if (current) clusters.push(current);

  const detected: DetectedPt4Session[] = [];

  for (const c of clusters) {
    if (c.hands < minHands) continue;

    const durationSeconds = Math.max(60, Math.round((c.lastMs - c.startMs) / 1000));
    const handsPerHour = Math.round(c.hands / (durationSeconds / 3600));
    const bbWon = Number(c.bbWon.toFixed(1));
    const evBbWon = Number(c.evBbWon.toFixed(1));
    const netWonUsd = Number(c.netWonUsd.toFixed(2));
    const bb100 = Number(((bbWon / c.hands) * 100).toFixed(1));
    const evBb100 = Number(((evBbWon / c.hands) * 100).toFixed(1));
    const { avgTables, maxTables, tableTimeBreakdown } = computeSimultaneousTables(c);

    detected.push({
      id: `pt4-${c.startMs}-${c.lastMs}-${c.hands}`,
      startedAtIso: new Date(c.startMs).toISOString(),
      endedAtIso: new Date(c.lastMs).toISOString(),
      durationSeconds,
      hands: c.hands,
      handsPerHour,
      avgTables,
      maxTables,
      tableTimeBreakdown,
      bbWon,
      evBbWon,
      bb100,
      evBb100,
      netWonUsd,
      source: options.source,
    });
  }

  // Más recientes primero
  detected.sort(
    (a, b) => new Date(b.endedAtIso).getTime() - new Date(a.endedAtIso).getTime()
  );

  return detected.slice(0, maxSessions);
}

/**
 * Determina si una sesión detectada en PT4 ya coincide con una sesión guardada
 * en el historial del usuario (por ID determinístico o por solapamiento temporal).
 */
export function isPt4SessionAlreadyRecorded(
  pt4Session: DetectedPt4Session,
  history: SavedSessionRecord[]
): boolean {
  const sStart = new Date(pt4Session.startedAtIso).getTime();
  const sEnd = new Date(pt4Session.endedAtIso).getTime();
  const sDur = Math.max(60_000, sEnd - sStart);

  for (const rec of history) {
    if (rec.id === pt4Session.id) return true;

    const rStart = new Date(rec.startedAtIso).getTime();
    const rEnd = new Date(rec.endedAtIso).getTime();
    if (Number.isNaN(rStart) || Number.isNaN(rEnd)) continue;

    const overlapStart = Math.max(sStart, rStart);
    const overlapEnd = Math.min(sEnd, rEnd);
    const overlapMs = overlapEnd - overlapStart;

    if (overlapMs > 0) {
      const rDur = Math.max(60_000, rEnd - rStart);
      const minDur = Math.min(sDur, rDur);
      if (overlapMs / minDur >= 0.4) {
        return true;
      }
    }
  }

  return false;
}
