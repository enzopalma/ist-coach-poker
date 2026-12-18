import { NextRequest, NextResponse } from "next/server";
import { Client } from "pg";
import { Position } from "@/data/pokerRanges";
import {
  PositionStats,
  Pt4DatabaseSummary,
  SampleFilterPreset,
  SampleFilterState,
  SpotStat,
} from "@/data/pt4Analytics";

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
    clause = ` AND s.date_played >= $${params.length}`;
    if (customTo) {
      params.push(`${customTo} 23:59:59`);
      clause += ` AND s.date_played <= $${params.length}`;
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
    linkedPreflopScenarioId: "BTN_RFI",
  },
  {
    id: "ROLL_OOP",
    name: "Roll OOP",
    category: "Pozos Rolleados",
    whereClause: `${BASE_ROLL_CLAUSE} AND s.flg_f_saw AND s.flg_f_first`,
    filterDescription:
      "Iso-Raise vs Limpers sin 3-bet · Vio Flop primero en hablar vs todos (OOP)",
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
];

function buildSpotsSql(dateFilterClause: string): string {
  // Single pass over the player's hands using FILTER clauses (much faster than UNION ALL)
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
        s.flg_p_first_raise,
        s.cnt_p_face_limpers,
        s.flg_p_3bet_def_opp,
        s.flg_p_4bet_opp,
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
        CASE WHEN l.amt_bb > 0 THEN (s.amt_won / l.amt_bb) ELSE 0 END AS bb_won,
        CASE WHEN l.amt_bb > 0 THEN (COALESCE(s.amt_expected_won, s.amt_won) / l.amt_bb) ELSE 0 END AS ev_bb_won
      FROM cash_hand_player_statistics s
      LEFT JOIN cash_limit l ON s.id_limit = l.id_limit
      WHERE s.id_player = $1 ${dateFilterClause}
        AND (${BASE_ROLL_CLAUSE})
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
}) {
  const { config, action = "fetch_stats", sampleFilter, includeBaseline = false } = params;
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

    // Live activity metadata
    const liveMetaRes = await client.query(
      `
      SELECT
        MAX(s.date_played) AS last_hand_at,
        COUNT(*) FILTER (WHERE s.date_played >= CURRENT_DATE) AS hands_today,
        COUNT(*) FILTER (WHERE s.date_played >= (CURRENT_TIMESTAMP - INTERVAL '1 hour')) AS hands_last_hour
      FROM cash_hand_player_statistics s
      WHERE s.id_player = $1;
      `,
      [targetPlayerId]
    );

    const liveTablesRes = await client.query(
      `
      SELECT
        (SELECT COUNT(*) FROM live_cash_table) AS pt4_live_tables,
        (SELECT COUNT(DISTINCT h.id_table)
         FROM cash_hand_player_statistics s
         JOIN cash_hand_summary h ON h.id_hand = s.id_hand
         WHERE s.id_player = $1
           AND s.date_played >= (CURRENT_TIMESTAMP - INTERVAL '4 minutes')) AS recent_tables;
      `,
      [targetPlayerId]
    );

    const lm = liveMetaRes.rows[0] || {};
    const lt = liveTablesRes.rows[0] || {};
    const pt4LiveTables = Number(lt.pt4_live_tables || 0);
    const recentTables = Number(lt.recent_tables || 0);
    const liveMeta = {
      lastHandAt: lm.last_hand_at ? new Date(lm.last_hand_at).toISOString() : null,
      handsToday: Number(lm.hands_today || 0),
      handsLastHour: Number(lm.hands_last_hour || 0),
      activeTablesLive: pt4LiveTables > 0 ? pt4LiveTables : recentTables,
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

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const preset = (sp.get("preset") as SampleFilterPreset) || "ALL_TIME";
  const customFrom = sp.get("from") || undefined;
  const customTo = sp.get("to") || undefined;
  const playerName = sp.get("player") || DEFAULT_PT4_CONFIG.playerName || "";
  const action = sp.get("action") || "fetch_stats";

  return handlePt4Request({
    config: { ...DEFAULT_PT4_CONFIG, playerName },
    action,
    sampleFilter: { preset, customFrom, customTo },
    includeBaseline: sp.get("includeBaseline") === "1",
  });
}

export async function POST(req: NextRequest) {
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
    } = body;

    return handlePt4Request({
      config: { host, port: Number(port), database, user, password, playerName },
      action,
      sampleFilter,
      includeBaseline,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Solicitud inválida";
    return NextResponse.json(
      { ok: false, error: `Error al procesar solicitud PT4: ${message}` },
      { status: 400 }
    );
  }
}
