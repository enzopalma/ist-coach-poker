import { NextRequest, NextResponse } from "next/server";
import { Client } from "pg";
import { requireAuthenticatedUser } from "@/lib/supabase/authGuard";
import { Position } from "@/data/pokerRanges";
import {
  PositionStats,
  Pt4DatabaseSummary,
  SampleFilterPreset,
  SampleFilterState,
  SPOT_OPTIMAL_FREQ_RANGES,
  SpotStat,
} from "@/data/pt4Analytics";
import {
  Pt4RawHandRow,
  detectSessionsFromHandRows,
} from "@/lib/pt4SessionDetector";
import {
  RawPt4PlayerRow,
  buildPoolAnalysisPayload,
} from "@/lib/poolAnalytics";

export const dynamic = "force-dynamic";

interface Pt4ConnectionConfig {
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
  playerName?: string;
}

const DEFAULT_PT4_CONFIG: Pt4ConnectionConfig = {
  host: process.env.PT4_HOST || "localhost",
  port: Number(process.env.PT4_PORT || 5432),
  database: process.env.PT4_DB || "PT4 DB",
  user: process.env.PT4_USER || "postgres",
  password: process.env.PT4_PASSWORD || "dbpass",
  playerName: process.env.PT4_PLAYER || "",
};

// PT4 position mapping from public.lookup_positions:
// 0 = BTN, 1 = CO, 2 = MP, 3/4/5 = EP/UTG, 8 = BB, 9 = SB
function mapPt4Position(pt4Pos: number): Position | null {
  switch (pt4Pos) {
    case 0:
      return "BTN";
    case 1:
      return "CO";
    case 2:
      return "MP";
    case 3:
    case 4:
    case 5:
      return "UTG";
    case 8:
      return "BB";
    case 9:
      return "SB";
    default:
      return null;
  }
}

interface PosBucket {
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

function emptyBucket(): PosBucket {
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

function buildFilterClause(
  sampleFilter: SampleFilterState | undefined,
  baseParams: (string | number)[]
): { clause: string; params: (string | number)[]; preset: SampleFilterPreset } {
  const params = [...baseParams];
  const preset: SampleFilterPreset = sampleFilter?.preset || "ALL_TIME";
  if (!sampleFilter || !sampleFilter.preset || sampleFilter.preset === "ALL_TIME") {
    return { clause: "", params, preset: "ALL_TIME" };
  }

  const { customFrom, customTo } = sampleFilter;
  let clause = "";

  if (preset === "TODAY") {
    clause = " AND s.date_played >= CURRENT_DATE";
  } else if (preset === "YESTERDAY") {
    clause =
      " AND s.date_played >= (CURRENT_DATE - INTERVAL '1 day') AND s.date_played < CURRENT_DATE";
  } else if (preset === "LAST_7_DAYS") {
    clause = " AND s.date_played >= (CURRENT_TIMESTAMP - INTERVAL '7 days')";
  } else if (preset === "THIS_WEEK") {
    clause = " AND s.date_played >= date_trunc('week', CURRENT_DATE)";
  } else if (preset === "LAST_WEEK") {
    clause =
      " AND s.date_played >= (date_trunc('week', CURRENT_DATE) - INTERVAL '1 week') AND s.date_played < date_trunc('week', CURRENT_DATE)";
  } else if (preset === "THIS_MONTH") {
    clause = " AND s.date_played >= date_trunc('month', CURRENT_DATE)";
  } else if (preset === "LAST_MONTH") {
    clause =
      " AND s.date_played >= (date_trunc('month', CURRENT_DATE) - INTERVAL '1 month') AND s.date_played < date_trunc('month', CURRENT_DATE)";
  } else if (preset === "THIS_YEAR") {
    clause = " AND s.date_played >= date_trunc('year', CURRENT_DATE)";
  } else if (preset === "LAST_YEAR") {
    clause =
      " AND s.date_played >= (date_trunc('year', CURRENT_DATE) - INTERVAL '1 year') AND s.date_played < date_trunc('year', CURRENT_DATE)";
  } else if (preset === "LAST_30_DAYS") {
    clause = " AND s.date_played >= (CURRENT_TIMESTAMP - INTERVAL '30 days')";
  } else if (preset === "LAST_90_DAYS") {
    clause = " AND s.date_played >= (CURRENT_TIMESTAMP - INTERVAL '90 days')";
  } else if (preset === "CUSTOM_DATE" && customFrom) {
    params.push(customFrom);
    clause = ` AND DATE(s.date_played AT TIME ZONE 'UTC') >= $${params.length}::date`;
    if (customTo) {
      params.push(customTo);
      clause += ` AND DATE(s.date_played AT TIME ZONE 'UTC') <= $${params.length}::date`;
    }
  } else if (
    ["LAST_1K", "LAST_5K", "LAST_10K", "LAST_25K", "LAST_50K"].includes(preset)
  ) {
    const limits: Record<string, number> = {
      LAST_1K: 1000,
      LAST_5K: 5000,
      LAST_10K: 10000,
      LAST_25K: 25000,
      LAST_50K: 50000,
    };
    const lim = limits[preset] || 10000;
    clause = ` AND s.id_hand IN (SELECT sub.id_hand FROM cash_hand_player_statistics sub WHERE sub.id_player = $1 ORDER BY sub.date_played DESC LIMIT ${lim})`;
  }

  return { clause, params, preset };
}

function formatStatsRows(
  rows: Record<string, unknown>[],
  playerName: string,
  database: string,
  preset: SampleFilterPreset,
  liveMeta: {
    lastHandAt: string | null;
    handsToday: number;
    handsLastHour: number;
    activeTablesLive: number;
  }
): Pt4DatabaseSummary {
  const posBuckets: Record<Position, PosBucket> = {
    UTG: emptyBucket(),
    MP: emptyBucket(),
    CO: emptyBucket(),
    BTN: emptyBucket(),
    SB: emptyBucket(),
    BB: emptyBucket(),
  };

  for (const row of rows) {
    const mappedPos = mapPt4Position(Number(row.pt4_pos));
    if (!mappedPos) continue;
    const b = posBuckets[mappedPos];
    b.hands += Number(row.hands || 0);
    b.vpip_cnt += Number(row.vpip_cnt || 0);
    b.pfr_cnt += Number(row.pfr_cnt || 0);
    b.rfi_cnt += Number(row.rfi_cnt || 0);
    b.rfi_opp += Number(row.rfi_opp || 0);
    b.threebet_cnt += Number(row.threebet_cnt || 0);
    b.threebet_opp += Number(row.threebet_opp || 0);
    b.fold_3bet_opp += Number(row.fold_3bet_opp || 0);
    b.fold_3bet_cnt += Number(row.fold_3bet_cnt || 0);
    b.ccall_cnt += Number(row.ccall_cnt || 0);
    b.cbet_f_cnt += Number(row.cbet_f_cnt || 0);
    b.cbet_f_opp += Number(row.cbet_f_opp || 0);
    b.cbet_t_cnt += Number(row.cbet_t_cnt || 0);
    b.cbet_t_opp += Number(row.cbet_t_opp || 0);
    b.saw_flop_cnt += Number(row.saw_flop_cnt || 0);
    b.wtsd_cnt += Number(row.wtsd_cnt || 0);
    b.wsd_cnt += Number(row.wsd_cnt || 0);
    b.wwsf_cnt += Number(row.wwsf_cnt || 0);
    b.net_won += Number(row.net_won || 0);
    b.total_bb_won += Number(row.total_bb_won || 0);
    b.total_ev_bb_won += Number(row.total_ev_bb_won || 0);
  }

  const pct = (num: number, den: number) =>
    den > 0 ? Number(((num / den) * 100).toFixed(1)) : 0;

  const positionsResult = {} as Record<Position, PositionStats>;
  let totalHands = 0;
  let totalNetWon = 0;
  let totalBbWon = 0;
  let totalEvBbWon = 0;
  let gVpip = 0,
    gPfr = 0,
    g3bCnt = 0,
    g3bOpp = 0,
    gF3bCnt = 0,
    gF3bOpp = 0,
    gCbfCnt = 0,
    gCbfOpp = 0,
    gCbtCnt = 0,
    gCbtOpp = 0,
    gSawFlop = 0,
    gWtsd = 0,
    gWsd = 0,
    gWwsf = 0;

  (["UTG", "MP", "CO", "BTN", "SB", "BB"] as Position[]).forEach((pos) => {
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

    positionsResult[pos] = {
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
      evBb100:
        b.hands > 0 ? Number(((b.total_ev_bb_won / b.hands) * 100).toFixed(1)) : 0,
    };
  });

  return {
    source: "POSTGRES_LIVE",
    playerName,
    databaseName: database,
    stakeLabel:
      preset !== "ALL_TIME"
        ? `Cash Games PT4 (${preset})`
        : "Cash Games PT4 Live",
    totalHands,
    netWonUsd: Number(totalNetWon.toFixed(2)),
    totalBbWon: Number(totalBbWon.toFixed(2)),
    totalEvBbWon: Number(totalEvBbWon.toFixed(2)),
    bb100: totalHands > 0 ? Number(((totalBbWon / totalHands) * 100).toFixed(2)) : 0,
    evBb100:
      totalHands > 0 ? Number(((totalEvBbWon / totalHands) * 100).toFixed(2)) : 0,
    globalVpip: pct(gVpip, totalHands),
    globalPfr: pct(gPfr, totalHands),
    global3Bet: pct(g3bCnt, g3bOpp),
    globalFoldTo3Bet: pct(gF3bCnt, gF3bOpp),
    globalCbetFlop: pct(gCbfCnt, gCbfOpp),
    globalCbetTurn: pct(gCbtCnt, gCbtOpp),
    globalWtsd: pct(gWtsd, gSawFlop),
    globalWsd: pct(gWsd, gWtsd),
    globalWwsf: pct(gWwsf, gSawFlop),
    positions: positionsResult,
    lastHandAt: liveMeta.lastHandAt,
    handsToday: liveMeta.handsToday,
    handsLastHour: liveMeta.handsLastHour,
    activeTablesLive: liveMeta.activeTablesLive,
    samplePreset: preset,
    syncedAt: new Date().toISOString(),
  };
}

interface SpotDefinition {
  id: string;
  name: string;
  category: string;
  whereClause: string;
  filterDescription: string;
  expectedBb100?: number;
  linkedPreflopScenarioId?: string;
  linkedPostflopSpotId?: string;
}

// Spots personalizados con filtros exactos de PokerTracker 4
const BASE_ROLL_CLAUSE = `
  s.flg_p_first_raise
  AND s.cnt_p_face_limpers > 0
  AND NOT COALESCE(s.flg_p_3bet_def_opp, false)
`;

const CUSTOM_SPOTS: SpotDefinition[] = [
  // Pozos Rolleados
  {
    id: "ROLL_TOTAL",
    name: "Roll Total (incl. Folds PF)",
    category: "Pozos Rolleados",
    whereClause: BASE_ROLL_CLAUSE,
    filterDescription:
      "Iso-Raise vs Limpers sin 3-bet (IP + OOP + manos donde todos foldearon preflop)",
    linkedPreflopScenarioId: "BTN_RFI",
  },
  {
    id: "ROLL_IP",
    name: "Roll IP",
    category: "Pozos Rolleados",
    whereClause: `${BASE_ROLL_CLAUSE} AND s.flg_f_saw AND s.flg_f_has_position`,
    filterDescription:
      "Iso-Raise vs Limpers sin 3-bet · Vio Flop en Posición (IP)",
    expectedBb100: 350,
    linkedPreflopScenarioId: "BTN_RFI",
  },
  {
    id: "ROLL_OOP",
    name: "Roll OOP",
    category: "Pozos Rolleados",
    whereClause: `${BASE_ROLL_CLAUSE} AND s.flg_f_saw AND s.flg_f_first`,
    filterDescription:
      "Iso-Raise vs Limpers sin 3-bet · Vio Flop primero en hablar vs todos (OOP)",
    expectedBb100: 250,
    linkedPreflopScenarioId: "SB_VS_BTN",
  },
  {
    id: "ROLL_MIDDLE",
    name: "Roll Multiway (en medio)",
    category: "Pozos Rolleados",
    whereClause: `${BASE_ROLL_CLAUSE} AND s.flg_f_saw AND NOT s.flg_f_has_position AND NOT s.flg_f_first`,
    filterDescription:
      "Iso-Raise vs Limpers sin 3-bet · 3+ jugadores, IP vs unos y OOP vs otros",
    linkedPreflopScenarioId: "BTN_RFI",
  },
  {
    id: "ROLL_PF_FOLD",
    name: "Roll (Todos foldean PF)",
    category: "Pozos Rolleados",
    whereClause: `${BASE_ROLL_CLAUSE} AND NOT s.flg_f_saw`,
    filterDescription:
      "Iso-Raise vs Limpers sin 3-bet · Todos los rivales foldearon preflop",
    linkedPreflopScenarioId: "BTN_RFI",
  },

  // Defensa & Single Raised Pots
  {
    id: "BB_DEFEND_OOP",
    name: "BB Defend - OOP",
    category: "Defensa & SRP",
    whereClause: `s.position = 8 AND s.flg_p_3bet_opp AND s.cnt_p_call > 0 AND s.cnt_p_raise = 0 AND s.flg_f_saw AND s.flg_f_first`,
    filterDescription:
      "Call desde BB vs Open Raise (sin 3-bet) · Vio Flop OOP (excluye BB vs SB)",
    expectedBb100: -40,
    linkedPreflopScenarioId: "BB_VS_BTN",
  },
  {
    id: "BU_UO_NO_3BET_FLOP",
    name: "BU UO No 3bet & Saw Flop",
    category: "Defensa & SRP",
    whereClause: `s.position = 0 AND s.flg_p_open AND NOT COALESCE(s.flg_p_3bet_def_opp, false) AND s.flg_f_saw`,
    filterDescription:
      "Open Raise (RFI) en BTN sin enfrentar 3-bet · Vio Flop en SRP IP",
    expectedBb100: 120,
    linkedPreflopScenarioId: "BTN_RFI",
  },

  // 3-Bet Pots (Agresor & Defensa)
  {
    id: "THREEBET_BU",
    name: "3-Bet BU",
    category: "3-Bet Pots",
    whereClause: `s.position = 0 AND s.flg_p_3bet AND NOT COALESCE(s.flg_p_4bet_def_opp, false)`,
    filterDescription:
      "3-Bet desde BTN sin enfrentar 4-bet (incluye folds preflop y postflop IP)",
    expectedBb100: 400,
    linkedPreflopScenarioId: "BTN_VS_CO",
  },
  {
    id: "THREEBET_OOP",
    name: "3-Bet OOP",
    category: "3-Bet Pots",
    whereClause: `s.flg_p_3bet AND NOT COALESCE(s.flg_p_4bet_def_opp, false) AND ((s.flg_f_saw AND s.flg_f_first) OR (NOT s.flg_f_saw AND s.position IN (8, 9)))`,
    filterDescription:
      "3-Bet desde SB/BB Fuera de Posición sin enfrentar 4-bet (folds PF + flop OOP)",
    expectedBb100: 350,
    linkedPreflopScenarioId: "SB_VS_BTN",
  },
  {
    id: "BU_UO_CALL_3BET",
    name: "BU UO Call 3-Bet",
    category: "3-Bet Pots",
    whereClause: `s.position = 0 AND s.flg_p_open AND s.flg_p_3bet_def_opp AND s.enum_p_3bet_action = 'C'`,
    filterDescription:
      "Open Raise en BTN y Call al 3-Bet (defensa IP en 3-bet pot)",
    expectedBb100: -100,
    linkedPreflopScenarioId: "BTN_VS_BB_3BET",
  },
  {
    id: "SB_UO_CALL_3BET",
    name: "SB UO Call 3-Bet",
    category: "3-Bet Pots",
    whereClause: `s.position = 9 AND s.flg_p_open AND s.flg_p_3bet_def_opp AND s.enum_p_3bet_action = 'C'`,
    filterDescription:
      "Open Raise en SB y Call al 3-Bet de BB (defensa OOP en 3-bet pot)",
    expectedBb100: -150,
    linkedPreflopScenarioId: "SB_RFI",
  },

  // Tamaño de Pozo (Postflop)
  {
    id: "POT_LT_30BB",
    name: "Pozos < 30bb",
    category: "Tamaño de Pozo",
    whereClause: `s.flg_f_saw AND s.pot_bb < 30`,
    filterDescription:
      "Manos que vieron flop con pozo final menor a 30bb (control de botes chicos / redline)",
    expectedBb100: 0,
  },
  {
    id: "POT_GE_30BB",
    name: "Pozos >= 30bb",
    category: "Tamaño de Pozo",
    whereClause: `s.flg_f_saw AND s.pot_bb >= 30`,
    filterDescription:
      "Manos que vieron flop con pozo final de 30bb o más (extracción de valor en botes grandes)",
    expectedBb100: 120,
  },
];

function buildSpotsSql(dateFilterClause: string): string {
  const parts = CUSTOM_SPOTS.map(
    (spot) => `
    SELECT
      '${spot.id}' AS spot_id,
      COUNT(id_hand) AS hands,
      SUM(CASE WHEN flg_f_saw THEN 1 ELSE 0 END) AS saw_flop_cnt,
      SUM(amt_won) AS net_won,
      SUM(bb_won) AS total_bb_won,
      SUM(ev_bb_won) AS total_ev_bb_won,
      SUM(CASE WHEN flg_f_cbet THEN 1 ELSE 0 END) AS cbet_f_cnt,
      SUM(CASE WHEN flg_f_cbet_opp THEN 1 ELSE 0 END) AS cbet_f_opp,
      SUM(CASE WHEN flg_t_cbet THEN 1 ELSE 0 END) AS cbet_t_cnt,
      SUM(CASE WHEN flg_t_cbet_opp THEN 1 ELSE 0 END) AS cbet_t_opp,
      SUM(CASE WHEN flg_showdown THEN 1 ELSE 0 END) AS wtsd_cnt,
      SUM(CASE WHEN flg_showdown AND flg_won_hand THEN 1 ELSE 0 END) AS wsd_cnt,
      SUM(CASE WHEN flg_f_saw AND flg_won_hand THEN 1 ELSE 0 END) AS wwsf_cnt
    FROM base
    WHERE (${spot.whereClause.replace(/\bs\./g, "")})
  `
  ).join("\nUNION ALL\n");

  return `
    WITH base AS (
      SELECT
        s.id_hand,
        s.position,
        s.flg_p_open,
        s.flg_p_first_raise,
        s.cnt_p_face_limpers,
        s.flg_p_3bet,
        s.flg_p_3bet_opp,
        s.flg_p_3bet_def_opp,
        s.enum_p_3bet_action,
        s.flg_p_4bet_def_opp,
        s.cnt_p_call,
        s.cnt_p_raise,
        s.flg_f_saw,
        s.flg_f_has_position,
        s.flg_f_first,
        s.flg_f_cbet,
        s.flg_f_cbet_opp,
        s.flg_t_cbet,
        s.flg_t_cbet_opp,
        s.flg_showdown,
        s.flg_won_hand,
        s.amt_won,
        CASE WHEN l.amt_bb > 0 THEN (h.amt_pot / l.amt_bb) ELSE 0 END AS pot_bb,
        CASE WHEN l.amt_bb > 0 THEN (s.amt_won / l.amt_bb) ELSE 0 END AS bb_won,
        CASE WHEN l.amt_bb > 0 THEN (COALESCE(s.amt_expected_won, s.amt_won) / l.amt_bb) ELSE 0 END AS ev_bb_won
      FROM cash_hand_player_statistics s
      JOIN cash_hand_summary h ON h.id_hand = s.id_hand
      LEFT JOIN cash_limit l ON s.id_limit = l.id_limit
      WHERE s.id_player = $1 ${dateFilterClause}
        AND (s.flg_f_saw OR s.flg_p_first_raise OR s.flg_p_3bet OR s.flg_p_open)
    )
    ${parts}
  `;
}

function formatSpotRows(rows: Record<string, unknown>[]): SpotStat[] {
  const pct = (num: number, den: number) =>
    den > 0 ? Number(((num / den) * 100).toFixed(1)) : 0;

  return CUSTOM_SPOTS.map((def) => {
    const r = rows.find((row) => row.spot_id === def.id) || {};
    const hands = Number(r.hands || 0);
    const sawFlop = Number(r.saw_flop_cnt || 0);
    const netWon = Number(r.net_won || 0);
    const totalBbWon = Number(r.total_bb_won || 0);
    const totalEvBbWon = Number(r.total_ev_bb_won || 0);
    const cbetFCnt = Number(r.cbet_f_cnt || 0);
    const cbetFOpp = Number(r.cbet_f_opp || 0);
    const cbetTCnt = Number(r.cbet_t_cnt || 0);
    const cbetTOpp = Number(r.cbet_t_opp || 0);
    const wtsdCnt = Number(r.wtsd_cnt || 0);
    const wsdCnt = Number(r.wsd_cnt || 0);
    const wwsfCnt = Number(r.wwsf_cnt || 0);

    return {
      id: def.id,
      name: def.name,
      category: def.category,
      hands,
      netWonUsd: Number(netWon.toFixed(2)),
      bb100: hands > 0 ? Number(((totalBbWon / hands) * 100).toFixed(2)) : 0,
      evBb100: hands > 0 ? Number(((totalEvBbWon / hands) * 100).toFixed(2)) : 0,
      cbetFlop: pct(cbetFCnt, cbetFOpp),
      cbetTurn: pct(cbetTCnt, cbetTOpp),
      wtsd: pct(wtsdCnt, sawFlop),
      wsd: pct(wsdCnt, wtsdCnt),
      wwsf: pct(wwsfCnt, sawFlop),
      filterDescription: def.filterDescription,
      expectedBb100: def.expectedBb100,
      expectedFreqRange: SPOT_OPTIMAL_FREQ_RANGES[def.id],
      linkedPreflopScenarioId: def.linkedPreflopScenarioId,
      linkedPostflopSpotId: def.linkedPostflopSpotId,
    };
  });
}

function buildStatsSql(dateFilterClause: string): string {
  return `
    SELECT
      s.position AS pt4_pos,
      COUNT(s.id_hand) AS hands,
      SUM(CASE WHEN s.flg_vpip THEN 1 ELSE 0 END) AS vpip_cnt,
      SUM(CASE WHEN s.cnt_p_raise > 0 THEN 1 ELSE 0 END) AS pfr_cnt,
      SUM(CASE WHEN s.flg_p_open THEN 1 ELSE 0 END) AS rfi_cnt,
      SUM(CASE WHEN s.flg_p_open_opp THEN 1 ELSE 0 END) AS rfi_opp,
      SUM(CASE WHEN s.flg_p_3bet THEN 1 ELSE 0 END) AS threebet_cnt,
      SUM(CASE WHEN s.flg_p_3bet_opp THEN 1 ELSE 0 END) AS threebet_opp,
      SUM(CASE WHEN s.flg_p_first_raise AND s.flg_p_3bet_def_opp THEN 1 ELSE 0 END) AS fold_3bet_opp,
      SUM(CASE WHEN s.flg_p_first_raise AND s.flg_p_3bet_def_opp AND s.enum_p_3bet_action = 'F' THEN 1 ELSE 0 END) AS fold_3bet_cnt,
      SUM(CASE WHEN s.flg_p_ccall THEN 1 ELSE 0 END) AS ccall_cnt,
      SUM(CASE WHEN s.flg_f_cbet THEN 1 ELSE 0 END) AS cbet_f_cnt,
      SUM(CASE WHEN s.flg_f_cbet_opp THEN 1 ELSE 0 END) AS cbet_f_opp,
      SUM(CASE WHEN s.flg_t_cbet THEN 1 ELSE 0 END) AS cbet_t_cnt,
      SUM(CASE WHEN s.flg_t_cbet_opp THEN 1 ELSE 0 END) AS cbet_t_opp,
      SUM(CASE WHEN s.flg_f_saw THEN 1 ELSE 0 END) AS saw_flop_cnt,
      SUM(CASE WHEN s.flg_showdown THEN 1 ELSE 0 END) AS wtsd_cnt,
      SUM(CASE WHEN s.flg_showdown AND s.flg_won_hand THEN 1 ELSE 0 END) AS wsd_cnt,
      SUM(CASE WHEN s.flg_f_saw AND s.flg_won_hand THEN 1 ELSE 0 END) AS wwsf_cnt,
      SUM(s.amt_won) AS net_won,
      SUM(CASE WHEN l.amt_bb > 0 THEN (s.amt_won / l.amt_bb) ELSE 0 END) AS total_bb_won,
      SUM(CASE WHEN l.amt_bb > 0 THEN (COALESCE(s.amt_expected_won, s.amt_won) / l.amt_bb) ELSE 0 END) AS total_ev_bb_won
    FROM cash_hand_player_statistics s
    LEFT JOIN cash_limit l ON s.id_limit = l.id_limit
    WHERE s.id_player = $1 ${dateFilterClause}
    GROUP BY s.position;
  `;
}

async function handlePt4Request(params: {
  config: Pt4ConnectionConfig;
  action?: string;
  sampleFilter?: SampleFilterState;
  includeBaseline?: boolean;
  days?: number;
  gapMinutes?: number;
  minHands?: number;
}) {
  const {
    config,
    action = "fetch_stats",
    sampleFilter,
    includeBaseline = false,
    days = 14,
    gapMinutes = 30,
    minHands = 30,
  } = params;
  const client = new Client({
    host: config.host,
    port: Number(config.port),
    database: config.database,
    user: config.user,
    password: config.password,
    connectionTimeoutMillis: 4500,
  });

  try {
    await client.connect();

    if (action === "list_players") {
      const playersRes = await client.query(`
        SELECT p.player_name, COUNT(s.id_hand) AS hands,
               SUM(CASE WHEN s.flg_hero THEN 1 ELSE 0 END) AS hero_hands
        FROM player p
        JOIN cash_hand_player_statistics s ON s.id_player = p.id_player
        GROUP BY p.id_player, p.player_name
        ORDER BY hero_hands DESC, hands DESC
        LIMIT 15;
      `);
      return NextResponse.json({
        ok: true,
        players: playersRes.rows.map((r) => ({
          name: r.player_name,
          hands: Number(r.hands),
          isHero: Number(r.hero_hands) > 0,
        })),
      });
    }

    // Find target player (specified playerName, or Hero with most hands)
    let targetPlayerId: number | null = null;
    let resolvedPlayerName = config.playerName || "";

    if (resolvedPlayerName.trim().length > 0) {
      const pRes = await client.query(
        `SELECT id_player, player_name FROM player WHERE LOWER(player_name) = LOWER($1) LIMIT 1`,
        [resolvedPlayerName.trim()]
      );
      if (pRes.rows.length > 0) {
        targetPlayerId = Number(pRes.rows[0].id_player);
        resolvedPlayerName = pRes.rows[0].player_name;
      }
    }

    if (!targetPlayerId) {
      const topPlayerRes = await client.query(`
        SELECT p.id_player, p.player_name, COUNT(s.id_hand) AS hands,
               SUM(CASE WHEN s.flg_hero THEN 1 ELSE 0 END) AS hero_hands
        FROM player p
        JOIN cash_hand_player_statistics s ON s.id_player = p.id_player
        GROUP BY p.id_player, p.player_name
        ORDER BY hero_hands DESC, hands DESC
        LIMIT 1;
      `);
      if (topPlayerRes.rows.length === 0) {
        return NextResponse.json(
          {
            ok: false,
            error:
              "La base de datos de PokerTracker 4 está conectada pero no contiene manos de Cash Games registradas.",
          },
          { status: 404 }
        );
      }
      targetPlayerId = Number(topPlayerRes.rows[0].id_player);
      resolvedPlayerName = topPlayerRes.rows[0].player_name;
    }

    if (action === "list_sessions") {
      const safeDays = Math.max(1, Math.min(60, Math.round(Number(days) || 14)));
      const safeGapMinutes = Math.max(10, Math.min(120, Math.round(Number(gapMinutes) || 30)));
      const handsRes = await client.query<Pt4RawHandRow>(
        `
        SELECT
          (s.date_played AT TIME ZONE 'UTC') AS played_at,
          h.id_table,
          s.amt_won,
          CASE WHEN l.amt_bb > 0 THEN (s.amt_won / l.amt_bb) ELSE 0 END AS bb_won,
          CASE WHEN l.amt_bb > 0 THEN (COALESCE(s.amt_expected_won, s.amt_won) / l.amt_bb) ELSE 0 END AS ev_bb_won
        FROM cash_hand_player_statistics s
        JOIN cash_hand_summary h ON h.id_hand = s.id_hand
        LEFT JOIN cash_limit l ON s.id_limit = l.id_limit
        WHERE s.id_player = $1
          AND s.date_played >= ((NOW() AT TIME ZONE 'UTC') - make_interval(days => $2::int))
        ORDER BY s.date_played ASC;
        `,
        [targetPlayerId, safeDays]
      );

      const sessions = detectSessionsFromHandRows(handsRes.rows, {
        source: "POSTGRES_LIVE",
        gapMinutes: safeGapMinutes,
        minHands: 5,
        maxSessions: 50,
      });

      return NextResponse.json({
        ok: true,
        source: "POSTGRES_LIVE",
        playerName: resolvedPlayerName,
        databaseName: config.database,
        days: safeDays,
        gapMinutes: safeGapMinutes,
        sessions,
      });
    }

    if (action === "pool_analysis") {
      const safeMinHands = Math.max(15, Math.min(500, Math.round(Number(minHands) || 30)));
      const totalPlayersRes = await client.query(
        `SELECT COUNT(DISTINCT id_player) AS total_players FROM cash_hand_player_statistics WHERE id_player <> $1`,
        [targetPlayerId]
      );
      const totalPlayersInDb = Number(totalPlayersRes.rows[0]?.total_players || 0);

      const poolRes = await client.query<RawPt4PlayerRow>(
        `
        SELECT
          p.player_name,
          COUNT(s.id_hand) AS hands,
          SUM(CASE WHEN s.flg_vpip THEN 1 ELSE 0 END) AS vpip_cnt,
          SUM(CASE WHEN s.cnt_p_raise > 0 THEN 1 ELSE 0 END) AS pfr_cnt,
          SUM(CASE WHEN s.flg_p_limp THEN 1 ELSE 0 END) AS limp_cnt,
          SUM(CASE WHEN s.flg_p_3bet THEN 1 ELSE 0 END) AS threebet_cnt,
          SUM(CASE WHEN s.flg_p_3bet_opp THEN 1 ELSE 0 END) AS threebet_opp,
          SUM(CASE WHEN s.flg_p_first_raise AND s.flg_p_3bet_def_opp AND s.enum_p_3bet_action = 'F' THEN 1 ELSE 0 END) AS fold_3bet_cnt,
          SUM(CASE WHEN s.flg_p_first_raise AND s.flg_p_3bet_def_opp THEN 1 ELSE 0 END) AS fold_3bet_opp,
          SUM(CASE WHEN s.flg_p_ccall THEN 1 ELSE 0 END) AS ccall_cnt,
          SUM(CASE WHEN s.flg_steal_att THEN 1 ELSE 0 END) AS steal_cnt,
          SUM(CASE WHEN s.flg_steal_opp THEN 1 ELSE 0 END) AS steal_opp,
          SUM(CASE WHEN s.flg_f_cbet THEN 1 ELSE 0 END) AS cbet_f_cnt,
          SUM(CASE WHEN s.flg_f_cbet_opp THEN 1 ELSE 0 END) AS cbet_f_opp,
          SUM(CASE WHEN s.flg_t_cbet THEN 1 ELSE 0 END) AS cbet_t_cnt,
          SUM(CASE WHEN s.flg_t_cbet_opp THEN 1 ELSE 0 END) AS cbet_t_opp,
          SUM(CASE WHEN s.flg_f_cbet_def_opp AND s.enum_f_cbet_action = 'F' THEN 1 ELSE 0 END) AS fold_cbet_f_cnt,
          SUM(CASE WHEN s.flg_f_cbet_def_opp THEN 1 ELSE 0 END) AS fold_cbet_f_opp,
          SUM(CASE WHEN s.flg_t_cbet_def_opp AND s.enum_t_cbet_action = 'F' THEN 1 ELSE 0 END) AS fold_cbet_t_cnt,
          SUM(CASE WHEN s.flg_t_cbet_def_opp THEN 1 ELSE 0 END) AS fold_cbet_t_opp,
          SUM(CASE WHEN s.flg_f_donk THEN 1 ELSE 0 END) AS donk_f_cnt,
          SUM(CASE WHEN s.flg_f_donk_opp THEN 1 ELSE 0 END) AS donk_f_opp,
          SUM(CASE WHEN s.flg_f_saw THEN 1 ELSE 0 END) AS saw_flop_cnt,
          SUM(CASE WHEN s.flg_showdown THEN 1 ELSE 0 END) AS wtsd_cnt,
          SUM(CASE WHEN s.flg_showdown AND s.flg_won_hand THEN 1 ELSE 0 END) AS wsd_cnt,
          SUM(CASE WHEN s.flg_f_saw AND s.flg_won_hand THEN 1 ELSE 0 END) AS wwsf_cnt,
          SUM(CASE WHEN l.amt_bb > 0 THEN (s.amt_won / l.amt_bb) ELSE 0 END) AS total_bb_won,
          (MAX(s.date_played) AT TIME ZONE 'UTC') AS last_played_at
        FROM cash_hand_player_statistics s
        JOIN player p ON p.id_player = s.id_player
        LEFT JOIN cash_limit l ON s.id_limit = l.id_limit
        WHERE s.id_player <> $1
        GROUP BY p.id_player, p.player_name
        HAVING COUNT(s.id_hand) >= $2
        ORDER BY hands DESC;
        `,
        [targetPlayerId, safeMinHands]
      );

      const pool = buildPoolAnalysisPayload(poolRes.rows, {
        source: "POSTGRES_LIVE",
        heroName: resolvedPlayerName,
        databaseName: config.database,
        totalPlayersInDb,
        minHandsForMda: 50,
        maxPlayers: 1200,
      });

      return NextResponse.json({
        ok: true,
        pool,
      });
    }

    // Live activity metadata (PT4 almacena date_played en UTC sin timezone)
    const liveMetaRes = await client.query(
      `
      SELECT
        (MAX(s.date_played) AT TIME ZONE 'UTC') AS last_hand_at,
        COUNT(*) FILTER (WHERE (s.date_played AT TIME ZONE 'UTC') >= CURRENT_DATE) AS hands_today,
        COUNT(*) FILTER (WHERE s.date_played >= ((NOW() AT TIME ZONE 'UTC') - INTERVAL '1 hour')) AS hands_last_hour
      FROM cash_hand_player_statistics s
      WHERE s.id_player = $1;
      `,
      [targetPlayerId]
    );

    // Mesas simultáneas activas AHORA: mesas distintas con manos jugadas en los últimos 2 minutos (UTC).
    // Nota: NO usar live_cash_table porque PT4 acumula ahí TODAS las mesas abiertas de la sesión sin borrar las cerradas.
    const liveTablesRes = await client.query(
      `
      SELECT
        COUNT(DISTINCT h.id_table) AS active_tables_live
      FROM cash_hand_player_statistics s
      JOIN cash_hand_summary h ON h.id_hand = s.id_hand
      WHERE s.id_player = $1
        AND s.date_played >= ((NOW() AT TIME ZONE 'UTC') - INTERVAL '2 minutes');
      `,
      [targetPlayerId]
    );

    const lm = liveMetaRes.rows[0] || {};
    const lt = liveTablesRes.rows[0] || {};
    const activeTablesLive = Number(lt.active_tables_live || 0);
    const liveMeta = {
      lastHandAt: lm.last_hand_at ? new Date(lm.last_hand_at).toISOString() : null,
      handsToday: Number(lm.hands_today || 0),
      handsLastHour: Number(lm.hands_last_hour || 0),
      activeTablesLive,
    };

    const { clause, params: queryParams, preset } = buildFilterClause(sampleFilter, [
      targetPlayerId,
    ]);

    const statsRes = await client.query(buildStatsSql(clause), queryParams);
    const spotsRes = await client.query(buildSpotsSql(clause), queryParams);
    const summary = formatStatsRows(
      statsRes.rows,
      resolvedPlayerName,
      config.database,
      preset,
      liveMeta
    );
    summary.spots = formatSpotRows(spotsRes.rows);

    let baseline: Pt4DatabaseSummary | undefined;
    if (includeBaseline && preset !== "ALL_TIME") {
      const baseRes = await client.query(buildStatsSql(""), [targetPlayerId]);
      const baseSpotsRes = await client.query(buildSpotsSql(""), [targetPlayerId]);
      baseline = formatStatsRows(
        baseRes.rows,
        resolvedPlayerName,
        config.database,
        "ALL_TIME",
        liveMeta
      );
      baseline.spots = formatSpotRows(baseSpotsRes.rows);
    }

    return NextResponse.json({
      ok: true,
      summary,
      ...(baseline ? { baseline } : {}),
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Error desconocido al conectar con PostgreSQL";
    return NextResponse.json(
      {
        ok: false,
        error: `No se pudo conectar al PostgreSQL de PokerTracker 4: ${message}`,
      },
      { status: 500 }
    );
  } finally {
    try {
      await client.end();
    } catch {
      // ignore close error
    }
  }
}

function isAllowedPt4Host(host: string): boolean {
  const normalized = host.trim().toLowerCase();
  if (process.env.PT4_ALLOW_REMOTE_HOST === "true") return true;
  const configuredHost = (process.env.PT4_HOST || "localhost").trim().toLowerCase();
  return (
    normalized === "localhost" ||
    normalized === "127.0.0.1" ||
    normalized === "::1" ||
    normalized === configuredHost
  );
}

export async function GET(req: NextRequest) {
  const auth = await requireAuthenticatedUser();
  if (!auth.ok) return auth.response;

  const sp = req.nextUrl.searchParams;
  const preset = (sp.get("preset") as SampleFilterPreset) || "ALL_TIME";
  const customFrom = sp.get("from") || undefined;
  const customTo = sp.get("to") || undefined;
  const playerName = sp.get("player") || DEFAULT_PT4_CONFIG.playerName || "";
  const action = sp.get("action") || "fetch_stats";
  const days = sp.get("days") ? Number(sp.get("days")) : 14;
  const gapMinutes = sp.get("gapMinutes") ? Number(sp.get("gapMinutes")) : 30;
  const minHands = sp.get("minHands") ? Number(sp.get("minHands")) : 30;

  return handlePt4Request({
    config: { ...DEFAULT_PT4_CONFIG, playerName },
    action,
    sampleFilter: { preset, customFrom, customTo },
    includeBaseline: sp.get("includeBaseline") === "1",
    days,
    gapMinutes,
    minHands,
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuthenticatedUser();
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json();
    const {
      host = DEFAULT_PT4_CONFIG.host,
      port = DEFAULT_PT4_CONFIG.port,
      database = DEFAULT_PT4_CONFIG.database,
      user = DEFAULT_PT4_CONFIG.user,
      password = DEFAULT_PT4_CONFIG.password,
      playerName = DEFAULT_PT4_CONFIG.playerName || "",
      action = "fetch_stats",
      sampleFilter,
      includeBaseline = false,
      days = 14,
      gapMinutes = 30,
      minHands = 30,
    } = body;

    if (typeof host !== "string" || !isAllowedPt4Host(host)) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Host PostgreSQL no permitido por seguridad. Solo se permiten conexiones locales o el host configurado en PT4_HOST.",
        },
        { status: 403 }
      );
    }

    return handlePt4Request({
      config: { host, port: Number(port), database, user, password, playerName },
      action,
      sampleFilter,
      includeBaseline,
      days: Number(days) || 14,
      gapMinutes: Number(gapMinutes) || 30,
      minHands: Number(minHands) || 30,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Solicitud inválida";
    return NextResponse.json(
      { ok: false, error: `Error al procesar solicitud PT4: ${message}` },
      { status: 400 }
    );
  }
}
