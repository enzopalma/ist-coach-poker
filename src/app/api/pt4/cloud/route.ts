import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { Position } from "@/data/pokerRanges";
import {
  PositionStats,
  Pt4DatabaseSummary,
  SPOT_OPTIMAL_FREQ_RANGES,
  SampleFilterPreset,
  SpotStat,
} from "@/data/pt4Analytics";
import { fetchCloudPresets, fetchCloudSnapshot, isSupabaseConfigured } from "@/lib/supabaseRest";
import { isPt4OwnerEmail, requireAuthenticatedUser } from "@/lib/supabase/authGuard";
import { DetectedPt4Session } from "@/lib/pt4SessionDetector";
import { PoolAnalysisPayload } from "@/lib/poolAnalytics";

export const dynamic = "force-dynamic";

const CLOUD_COOKIE_NAME = "ist_cloud_token";
const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" };

const POSITIONS_ORDER: Position[] = ["UTG", "MP", "CO", "BTN", "SB", "BB"];

interface DailyPosBucket {
  hands: number;
  vpip_cnt: number;
  pfr_cnt: number;
  rfi_cnt: number;
  rfi_opp: number;
  threebet_cnt: number;
  threebet_opp: number;
  fold_3bet_opp: number;
  fold_3bet_cnt: number;
  ccall_cnt: number;
  cbet_f_cnt: number;
  cbet_f_opp: number;
  cbet_t_cnt: number;
  cbet_t_opp: number;
  saw_flop_cnt: number;
  wtsd_cnt: number;
  wsd_cnt: number;
  wwsf_cnt: number;
  net_won: number;
  total_bb_won: number;
  total_ev_bb_won: number;
}

interface DailySpotBucket {
  hands: number;
  saw_flop_cnt: number;
  net_won: number;
  total_bb_won: number;
  total_ev_bb_won: number;
  cbet_f_cnt: number;
  cbet_f_opp: number;
  cbet_t_cnt: number;
  cbet_t_opp: number;
  wtsd_cnt: number;
  wsd_cnt: number;
  wwsf_cnt: number;
}

interface RecentSessionsPayload {
  version: number;
  playerName: string;
  databaseName: string;
  days: number;
  gapMinutes: number;
  sessions: DetectedPt4Session[];
}

interface DailyBucketsPayload {
  version: number;
  playerName: string;
  databaseName: string;
  liveMeta?: {
    lastHandAt: string | null;
    handsToday: number;
    handsLastHour: number;
    activeTablesLive: number;
  };
  days: Array<{
    date: string;
    positions: Partial<Record<Position, DailyPosBucket>>;
    spots: Record<string, DailySpotBucket>;
  }>;
}

const CUSTOM_SPOT_META: Array<{
  id: string;
  name: string;
  category: string;
  filterDescription: string;
  expectedBb100?: number;
  linkedPreflopScenarioId?: string;
  linkedPostflopSpotId?: string;
}> = [
  {
    id: "ROLL_TOTAL",
    name: "Roll Total (incl. Folds PF)",
    category: "Pozos Rolleados",
    filterDescription:
      "Iso-Raise vs Limpers sin 3-bet (IP + OOP + manos donde todos foldearon preflop)",
    linkedPreflopScenarioId: "BTN_RFI",
  },
  {
    id: "ROLL_IP",
    name: "Roll IP",
    category: "Pozos Rolleados",
    filterDescription: "Iso-Raise vs Limpers sin 3-bet · Vio Flop en Posición (IP)",
    expectedBb100: 350,
    linkedPreflopScenarioId: "BTN_RFI",
  },
  {
    id: "ROLL_OOP",
    name: "Roll OOP",
    category: "Pozos Rolleados",
    filterDescription:
      "Iso-Raise vs Limpers sin 3-bet · Vio Flop primero en hablar vs todos (OOP)",
    expectedBb100: 250,
    linkedPreflopScenarioId: "SB_VS_BTN",
  },
  {
    id: "ROLL_MIDDLE",
    name: "Roll Multiway (en medio)",
    category: "Pozos Rolleados",
    filterDescription:
      "Iso-Raise vs Limpers sin 3-bet · 3+ jugadores, IP vs unos y OOP vs otros",
    linkedPreflopScenarioId: "BTN_RFI",
  },
  {
    id: "ROLL_PF_FOLD",
    name: "Roll (Todos foldean PF)",
    category: "Pozos Rolleados",
    filterDescription: "Iso-Raise vs Limpers sin 3-bet · Todos los rivales foldearon preflop",
    linkedPreflopScenarioId: "BTN_RFI",
  },
  {
    id: "BB_DEFEND_OOP",
    name: "BB Defend - OOP",
    category: "Defensa & SRP",
    filterDescription:
      "Call desde BB vs Open Raise (sin 3-bet) · Vio Flop OOP (excluye BB vs SB)",
    expectedBb100: -40,
    linkedPreflopScenarioId: "BB_VS_BTN",
  },
  {
    id: "BU_UO_NO_3BET_FLOP",
    name: "BU UO No 3bet & Saw Flop",
    category: "Defensa & SRP",
    filterDescription: "Open Raise (RFI) en BTN sin enfrentar 3-bet · Vio Flop en SRP IP",
    expectedBb100: 120,
    linkedPreflopScenarioId: "BTN_RFI",
  },
  {
    id: "THREEBET_BU",
    name: "3-Bet BU",
    category: "3-Bet Pots",
    filterDescription:
      "3-Bet desde BTN sin enfrentar 4-bet (incluye folds preflop y postflop IP)",
    expectedBb100: 400,
    linkedPreflopScenarioId: "BTN_VS_CO",
  },
  {
    id: "THREEBET_OOP",
    name: "3-Bet OOP",
    category: "3-Bet Pots",
    filterDescription:
      "3-Bet desde SB/BB Fuera de Posición sin enfrentar 4-bet (folds PF + flop OOP)",
    expectedBb100: 350,
    linkedPreflopScenarioId: "SB_VS_BTN",
  },
  {
    id: "BU_UO_CALL_3BET",
    name: "BU UO Call 3-Bet",
    category: "3-Bet Pots",
    filterDescription: "Open Raise en BTN y Call al 3-Bet (defensa IP en 3-bet pot)",
    expectedBb100: -100,
    linkedPreflopScenarioId: "BTN_VS_BB_3BET",
  },
  {
    id: "SB_UO_CALL_3BET",
    name: "SB UO Call 3-Bet",
    category: "3-Bet Pots",
    filterDescription: "Open Raise en SB y Call al 3-Bet de BB (defensa OOP en 3-bet pot)",
    expectedBb100: -150,
    linkedPreflopScenarioId: "SB_RFI",
  },
  {
    id: "POT_LT_30BB",
    name: "Pozos < 30bb",
    category: "Tamaño de Pozo",
    filterDescription:
      "Manos que vieron flop con pozo final menor a 30bb (control de botes chicos / redline)",
    expectedBb100: 0,
  },
  {
    id: "POT_GE_30BB",
    name: "Pozos >= 30bb",
    category: "Tamaño de Pozo",
    filterDescription:
      "Manos que vieron flop con pozo final de 30bb o más (extracción de valor en botes grandes)",
    expectedBb100: 120,
  },
];

function emptyPosBucket(): DailyPosBucket {
  return {
    hands: 0,
    vpip_cnt: 0,
    pfr_cnt: 0,
    rfi_cnt: 0,
    rfi_opp: 0,
    threebet_cnt: 0,
    threebet_opp: 0,
    fold_3bet_opp: 0,
    fold_3bet_cnt: 0,
    ccall_cnt: 0,
    cbet_f_cnt: 0,
    cbet_f_opp: 0,
    cbet_t_cnt: 0,
    cbet_t_opp: 0,
    saw_flop_cnt: 0,
    wtsd_cnt: 0,
    wsd_cnt: 0,
    wwsf_cnt: 0,
    net_won: 0,
    total_bb_won: 0,
    total_ev_bb_won: 0,
  };
}

function emptySpotBucket(): DailySpotBucket {
  return {
    hands: 0,
    saw_flop_cnt: 0,
    net_won: 0,
    total_bb_won: 0,
    total_ev_bb_won: 0,
    cbet_f_cnt: 0,
    cbet_f_opp: 0,
    cbet_t_cnt: 0,
    cbet_t_opp: 0,
    wtsd_cnt: 0,
    wsd_cnt: 0,
    wwsf_cnt: 0,
  };
}

function aggregateDailyBucketsRange(
  payload: DailyBucketsPayload,
  databaseName: string,
  syncedAt: string,
  lastHandAt: string | null,
  fromDate?: string,
  toDate?: string
): Pt4DatabaseSummary {
  const posBuckets: Record<Position, DailyPosBucket> = {
    UTG: emptyPosBucket(),
    MP: emptyPosBucket(),
    CO: emptyPosBucket(),
    BTN: emptyPosBucket(),
    SB: emptyPosBucket(),
    BB: emptyPosBucket(),
  };

  const spotBuckets: Record<string, DailySpotBucket> = {};
  for (const def of CUSTOM_SPOT_META) {
    spotBuckets[def.id] = emptySpotBucket();
  }

  const matchedDays = (payload.days || []).filter((d) => {
    if (fromDate && d.date < fromDate) return false;
    if (toDate && d.date > toDate) return false;
    return true;
  });

  for (const day of matchedDays) {
    for (const pos of POSITIONS_ORDER) {
      const src = day.positions?.[pos];
      if (!src) continue;
      const dst = posBuckets[pos];
      dst.hands += Number(src.hands || 0);
      dst.vpip_cnt += Number(src.vpip_cnt || 0);
      dst.pfr_cnt += Number(src.pfr_cnt || 0);
      dst.rfi_cnt += Number(src.rfi_cnt || 0);
      dst.rfi_opp += Number(src.rfi_opp || 0);
      dst.threebet_cnt += Number(src.threebet_cnt || 0);
      dst.threebet_opp += Number(src.threebet_opp || 0);
      dst.fold_3bet_opp += Number(src.fold_3bet_opp || 0);
      dst.fold_3bet_cnt += Number(src.fold_3bet_cnt || 0);
      dst.ccall_cnt += Number(src.ccall_cnt || 0);
      dst.cbet_f_cnt += Number(src.cbet_f_cnt || 0);
      dst.cbet_f_opp += Number(src.cbet_f_opp || 0);
      dst.cbet_t_cnt += Number(src.cbet_t_cnt || 0);
      dst.cbet_t_opp += Number(src.cbet_t_opp || 0);
      dst.saw_flop_cnt += Number(src.saw_flop_cnt || 0);
      dst.wtsd_cnt += Number(src.wtsd_cnt || 0);
      dst.wsd_cnt += Number(src.wsd_cnt || 0);
      dst.wwsf_cnt += Number(src.wwsf_cnt || 0);
      dst.net_won += Number(src.net_won || 0);
      dst.total_bb_won += Number(src.total_bb_won || 0);
      dst.total_ev_bb_won += Number(src.total_ev_bb_won || 0);
    }

    for (const def of CUSTOM_SPOT_META) {
      const src = day.spots?.[def.id];
      if (!src) continue;
      const dst = spotBuckets[def.id];
      dst.hands += Number(src.hands || 0);
      dst.saw_flop_cnt += Number(src.saw_flop_cnt || 0);
      dst.net_won += Number(src.net_won || 0);
      dst.total_bb_won += Number(src.total_bb_won || 0);
      dst.total_ev_bb_won += Number(src.total_ev_bb_won || 0);
      dst.cbet_f_cnt += Number(src.cbet_f_cnt || 0);
      dst.cbet_f_opp += Number(src.cbet_f_opp || 0);
      dst.cbet_t_cnt += Number(src.cbet_t_cnt || 0);
      dst.cbet_t_opp += Number(src.cbet_t_opp || 0);
      dst.wtsd_cnt += Number(src.wtsd_cnt || 0);
      dst.wsd_cnt += Number(src.wsd_cnt || 0);
      dst.wwsf_cnt += Number(src.wwsf_cnt || 0);
    }
  }

  const pct = (n: number, d: number) => (d > 0 ? Number(((n / d) * 100).toFixed(1)) : 0);

  const positions = {} as Record<Position, PositionStats>;
  let totalHands = 0;
  let totalNetWon = 0;
  let totalBbWon = 0;
  let totalEvBbWon = 0;
  let gVpip = 0;
  let gPfr = 0;
  let g3bCnt = 0;
  let g3bOpp = 0;
  let gF3bCnt = 0;
  let gF3bOpp = 0;
  let gCbfCnt = 0;
  let gCbfOpp = 0;
  let gCbtCnt = 0;
  let gCbtOpp = 0;
  let gSawFlop = 0;
  let gWtsd = 0;
  let gWsd = 0;
  let gWwsf = 0;

  for (const pos of POSITIONS_ORDER) {
    const b = posBuckets[pos];
    totalHands += b.hands;
    totalNetWon += b.net_won;
    totalBbWon += b.total_bb_won;
    totalEvBbWon += b.total_ev_bb_won;
    gVpip += b.vpip_cnt;
    gPfr += b.pfr_cnt;
    g3bCnt += b.threebet_cnt;
    g3bOpp += b.threebet_opp;
    gF3bCnt += b.fold_3bet_cnt;
    gF3bOpp += b.fold_3bet_opp;
    gCbfCnt += b.cbet_f_cnt;
    gCbfOpp += b.cbet_f_opp;
    gCbtCnt += b.cbet_t_cnt;
    gCbtOpp += b.cbet_t_opp;
    gSawFlop += b.saw_flop_cnt;
    gWtsd += b.wtsd_cnt;
    gWsd += b.wsd_cnt;
    gWwsf += b.wwsf_cnt;

    positions[pos] = {
      position: pos,
      hands: b.hands,
      vpip: pct(b.vpip_cnt, b.hands),
      pfr: pct(b.pfr_cnt, b.hands),
      rfi: pct(b.rfi_cnt, b.rfi_opp),
      threeBet: pct(b.threebet_cnt, b.threebet_opp),
      foldTo3Bet: pct(b.fold_3bet_cnt, b.fold_3bet_opp),
      coldCall: pct(b.ccall_cnt, b.hands),
      cbetFlop: pct(b.cbet_f_cnt, b.cbet_f_opp),
      cbetTurn: pct(b.cbet_t_cnt, b.cbet_t_opp),
      wtsd: pct(b.wtsd_cnt, b.saw_flop_cnt),
      wsd: pct(b.wsd_cnt, b.wtsd_cnt),
      wwsf: pct(b.wwsf_cnt, b.saw_flop_cnt),
      bb100: b.hands > 0 ? Number(((b.total_bb_won / b.hands) * 100).toFixed(1)) : 0,
      evBb100: b.hands > 0 ? Number(((b.total_ev_bb_won / b.hands) * 100).toFixed(1)) : 0,
    };
  }

  const spots: SpotStat[] = CUSTOM_SPOT_META.map((def) => {
    const b = spotBuckets[def.id];
    return {
      id: def.id,
      name: def.name,
      category: def.category,
      hands: b.hands,
      netWonUsd: Number(b.net_won.toFixed(2)),
      bb100: b.hands > 0 ? Number(((b.total_bb_won / b.hands) * 100).toFixed(2)) : 0,
      evBb100: b.hands > 0 ? Number(((b.total_ev_bb_won / b.hands) * 100).toFixed(2)) : 0,
      cbetFlop: pct(b.cbet_f_cnt, b.cbet_f_opp),
      cbetTurn: pct(b.cbet_t_cnt, b.cbet_t_opp),
      wtsd: pct(b.wtsd_cnt, b.saw_flop_cnt),
      wsd: pct(b.wsd_cnt, b.wtsd_cnt),
      wwsf: pct(b.wwsf_cnt, b.saw_flop_cnt),
      filterDescription: def.filterDescription,
      expectedBb100: def.expectedBb100,
      expectedFreqRange: SPOT_OPTIMAL_FREQ_RANGES[def.id],
      linkedPreflopScenarioId: def.linkedPreflopScenarioId,
      linkedPostflopSpotId: def.linkedPostflopSpotId,
    };
  });

  const rangeLabel =
    fromDate && toDate
      ? `${fromDate} a ${toDate}`
      : fromDate
      ? `Desde ${fromDate}`
      : toDate
      ? `Hasta ${toDate}`
      : "Rango personalizado";

  return {
    source: "SUPABASE_CLOUD",
    playerName: payload.playerName,
    databaseName: databaseName || payload.databaseName,
    stakeLabel: `Cash Games PT4 Cloud (${rangeLabel})`,
    totalHands,
    netWonUsd: Number(totalNetWon.toFixed(2)),
    totalBbWon: Number(totalBbWon.toFixed(2)),
    totalEvBbWon: Number(totalEvBbWon.toFixed(2)),
    bb100: totalHands > 0 ? Number(((totalBbWon / totalHands) * 100).toFixed(2)) : 0,
    evBb100: totalHands > 0 ? Number(((totalEvBbWon / totalHands) * 100).toFixed(2)) : 0,
    globalVpip: pct(gVpip, totalHands),
    globalPfr: pct(gPfr, totalHands),
    global3Bet: pct(g3bCnt, g3bOpp),
    globalFoldTo3Bet: pct(gF3bCnt, gF3bOpp),
    globalCbetFlop: pct(gCbfCnt, gCbfOpp),
    globalCbetTurn: pct(gCbtCnt, gCbtOpp),
    globalWtsd: pct(gWtsd, gSawFlop),
    globalWsd: pct(gWsd, gWtsd),
    globalWwsf: pct(gWwsf, gSawFlop),
    positions,
    spots,
    lastHandAt: lastHandAt ?? payload.liveMeta?.lastHandAt ?? null,
    handsToday: payload.liveMeta?.handsToday ?? 0,
    handsLastHour: payload.liveMeta?.handsLastHour ?? 0,
    activeTablesLive: payload.liveMeta?.activeTablesLive ?? 0,
    samplePreset: "CUSTOM_DATE",
    syncedAt,
  };
}

function getConfiguredAccessToken(): string {
  return (process.env.CLOUD_ACCESS_TOKEN || "").trim();
}

function safeTokenMatch(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function isRequestAuthorized(req: NextRequest, userEmail: string | undefined): boolean {
  if (isPt4OwnerEmail(userEmail)) {
    return true;
  }

  const expected = getConfiguredAccessToken();
  // Require CLOUD_ACCESS_TOKEN (or PT4_OWNER_EMAILS) on the server so stats are never accidentally public.
  if (!expected) return false;

  const headerToken = req.headers.get("x-cloud-token") || "";
  const cookieToken = req.cookies.get(CLOUD_COOKIE_NAME)?.value || "";

  return safeTokenMatch(headerToken, expected) || safeTokenMatch(cookieToken, expected);
}

export async function GET(req: NextRequest) {
  const auth = await requireAuthenticatedUser();
  if (!auth.ok) return auth.response;

  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      {
        ok: false,
        notConfigured: true,
        error:
          "Faltan SUPABASE_URL y SUPABASE_SECRET_KEY en las variables de entorno del servidor.",
      },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  if (!getConfiguredAccessToken() && !isPt4OwnerEmail(auth.user.email)) {
    return NextResponse.json(
      {
        ok: false,
        notConfigured: true,
        error: "Falta configurar CLOUD_ACCESS_TOKEN en las variables de entorno del servidor.",
      },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  if (!isRequestAuthorized(req, auth.user.email)) {
    return NextResponse.json(
      {
        ok: false,
        requiresAuth: true,
        error: "Ingresa tu clave privada de acceso para ver tus estadísticas en la nube.",
      },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const sp = req.nextUrl.searchParams;
    const action = sp.get("action") || "fetch_stats";
    const preset = (sp.get("preset") as SampleFilterPreset) || "ALL_TIME";
    const player = sp.get("player") || undefined;
    const includeBaseline = sp.get("includeBaseline") === "1";
    const fromDate = sp.get("from")?.trim() || undefined;
    const toDate = sp.get("to")?.trim() || undefined;

    if (action === "list_sessions") {
      const sessionsRow = await fetchCloudSnapshot<RecentSessionsPayload>(
        "RECENT_SESSIONS",
        player
      );
      if (!sessionsRow || !sessionsRow.summary || !Array.isArray(sessionsRow.summary.sessions)) {
        return NextResponse.json(
          {
            ok: false,
            notFound: true,
            error:
              "Todavía no se sincronizaron las sesiones recientes en la nube. Ejecutá Sincronizar-Nube-PT4.bat en tu PC con PT4 para subirlas.",
          },
          { status: 404, headers: NO_STORE_HEADERS }
        );
      }

      return NextResponse.json(
        {
          ok: true,
          source: "SUPABASE_CLOUD",
          playerName: sessionsRow.player_name,
          databaseName: sessionsRow.database_name,
          syncedAt: sessionsRow.synced_at,
          days: sessionsRow.summary.days ?? 30,
          gapMinutes: sessionsRow.summary.gapMinutes ?? 30,
          sessions: sessionsRow.summary.sessions,
        },
        { headers: NO_STORE_HEADERS }
      );
    }

    if (action === "pool_analysis") {
      const poolRow = await fetchCloudSnapshot<PoolAnalysisPayload>("POOL_ANALYSIS", player);
      if (!poolRow || !poolRow.summary || !Array.isArray(poolRow.summary.players)) {
        return NextResponse.json(
          {
            ok: false,
            notFound: true,
            error:
              "Todavía no se sincronizó el análisis del Pool en la nube. Ejecutá Sincronizar-Nube-PT4.bat en tu PC con PT4 para subirlo.",
          },
          { status: 404, headers: NO_STORE_HEADERS }
        );
      }

      return NextResponse.json(
        {
          ok: true,
          pool: {
            ...poolRow.summary,
            source: "SUPABASE_CLOUD",
            databaseName: poolRow.database_name || poolRow.summary.databaseName,
            syncedAt: poolRow.synced_at,
          },
        },
        { headers: NO_STORE_HEADERS }
      );
    }

    if (preset === "CUSTOM_DATE") {
      const dailyRow = await fetchCloudSnapshot<DailyBucketsPayload>("DAILY_BUCKETS", player);
      if (!dailyRow || !dailyRow.summary || !Array.isArray(dailyRow.summary.days)) {
        return NextResponse.json(
          {
            ok: false,
            notFound: true,
            error:
              "Todavía no se sincronizó el historial diario para «Desde - Hasta». Ejecutá Sincronizar-Nube-PT4.bat en tu PC con PT4 una vez para habilitarlo.",
          },
          { status: 404, headers: NO_STORE_HEADERS }
        );
      }

      const summary = aggregateDailyBucketsRange(
        dailyRow.summary,
        dailyRow.database_name,
        dailyRow.synced_at,
        dailyRow.last_hand_at,
        fromDate,
        toDate
      );

      let baseline: Pt4DatabaseSummary | undefined;
      if (includeBaseline) {
        const baseRow = await fetchCloudSnapshot("ALL_TIME", dailyRow.player_name);
        if (baseRow) {
          baseline = {
            ...baseRow.summary,
            source: "SUPABASE_CLOUD",
            databaseName: baseRow.database_name || baseRow.summary.databaseName,
            syncedAt: baseRow.synced_at,
            lastHandAt: baseRow.last_hand_at ?? baseRow.summary.lastHandAt ?? null,
            samplePreset: "ALL_TIME",
          };
        }
      }

      return NextResponse.json(
        {
          ok: true,
          summary,
          ...(baseline ? { baseline } : {}),
        },
        { headers: NO_STORE_HEADERS }
      );
    }

    const row = await fetchCloudSnapshot(preset, player);
    if (!row) {
      // Fallback: if this exact preset isn't synced yet, report cleanly so the client can handle it.
      const availablePresets = await fetchCloudPresets(player);
      return NextResponse.json(
        {
          ok: false,
          notFound: true,
          availablePresets,
          error:
            availablePresets.length === 0
              ? "La nube está conectada, pero todavía no se sincronizaron manos desde tu PC con PT4."
              : `El filtro "${preset}" todavía no está sincronizado en la nube.`,
        },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    const summary: Pt4DatabaseSummary = {
      ...row.summary,
      source: "SUPABASE_CLOUD",
      databaseName: row.database_name || row.summary.databaseName,
      syncedAt: row.synced_at,
      lastHandAt: row.last_hand_at ?? row.summary.lastHandAt ?? null,
      samplePreset: preset,
    };

    let baseline: Pt4DatabaseSummary | undefined;
    if (includeBaseline && preset !== "ALL_TIME") {
      const baseRow = await fetchCloudSnapshot("ALL_TIME", row.player_name);
      if (baseRow) {
        baseline = {
          ...baseRow.summary,
          source: "SUPABASE_CLOUD",
          databaseName: baseRow.database_name || baseRow.summary.databaseName,
          syncedAt: baseRow.synced_at,
          lastHandAt: baseRow.last_hand_at ?? baseRow.summary.lastHandAt ?? null,
          samplePreset: "ALL_TIME",
        };
      }
    }

    return NextResponse.json(
      {
        ok: true,
        summary,
        ...(baseline ? { baseline } : {}),
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Error desconocido";
    return NextResponse.json(
      { ok: false, error: `Error al consultar la nube de Supabase: ${message}` },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAuthenticatedUser();
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json();
    const action = body?.action;

    if (action === "lock") {
      const res = NextResponse.json({ ok: true });
      res.cookies.set(CLOUD_COOKIE_NAME, "", {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 0,
      });
      return res;
    }

    if (action === "unlock") {
      const expected = getConfiguredAccessToken();
      if (!expected) {
        return NextResponse.json(
          {
            ok: false,
            notConfigured: true,
            error: "Falta configurar CLOUD_ACCESS_TOKEN en las variables de entorno del servidor.",
          },
          { status: 503 }
        );
      }

      const provided = typeof body?.token === "string" ? body.token.trim() : "";
      if (!safeTokenMatch(provided, expected)) {
        return NextResponse.json(
          { ok: false, requiresAuth: true, error: "Clave de acceso incorrecta." },
          { status: 401 }
        );
      }

      const res = NextResponse.json({ ok: true });
      res.cookies.set(CLOUD_COOKIE_NAME, provided, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 60 * 60 * 24 * 365, // 1 año
      });
      return res;
    }

    return NextResponse.json({ ok: false, error: "Acción inválida." }, { status: 400 });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Solicitud inválida";
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
