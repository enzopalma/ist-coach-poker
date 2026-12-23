/**
 * IST COACH - Agente Sincronizador de PokerTracker 4 -> Supabase Cloud
 * --------------------------------------------------------------------
 * Lee tu base de datos local de PT4 (localhost:5432) y sube únicamente
 * los resúmenes agregados por posición y por filtro de muestra a tu
 * proyecto privado de Supabase (`public.pt4_snapshots`).
 *
 * Uso:
 *   node pt4-sync-agent.mjs              # Sincroniza una vez (nube si hay .env.local, sino JSON)
 *   node pt4-sync-agent.mjs --watch      # Vigila continuamente cada 30s y sube solo si hay manos nuevas
 *   node pt4-sync-agent.mjs --watch --interval=60
 *   node pt4-sync-agent.mjs --file       # Fuerza generar mi_pt4_cloud.json local
 *   node pt4-sync-agent.mjs --force      # Sube aunque no hayan cambiado las manos
 */

import pg from "pg";
import fs from "fs";
import path from "path";

const { Client } = pg;

// Cargar .env.local y .env automáticamente (sin dependencias extra)
function loadEnvFile(filename) {
  const fullPath = path.resolve(process.cwd(), filename);
  if (!fs.existsSync(fullPath)) return;
  const content = fs.readFileSync(fullPath, "utf-8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let value = line.slice(eqIdx + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = value;
    }
  }
}

loadEnvFile(".env.local");
loadEnvFile(".env");

const args = process.argv.slice(2);
const hasFlag = (name) => args.includes(`--${name}`);
const getArg = (name) => {
  const match = args.find((a) => a.startsWith(`--${name}=`));
  return match ? match.slice(name.length + 3) : null;
};

const watchMode = hasFlag("watch");
const forceSync = hasFlag("force");
const fileOnly = hasFlag("file");
const intervalSec = Math.max(10, Number(getArg("interval") || process.env.PT4_SYNC_INTERVAL || 30));

const pgConfig = {
  host: process.env.PT4_HOST || "localhost",
  port: Number(process.env.PT4_PORT || 5432),
  database: process.env.PT4_DB || "PT4 DB",
  user: process.env.PT4_USER || "postgres",
  password: process.env.PT4_PASSWORD || "dbpass",
  connectionTimeoutMillis: 5000,
};

const configuredPlayer = (process.env.PT4_PLAYER || getArg("player") || "").trim();
const supabaseUrl = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(
  /\/+$/,
  ""
);
const supabaseSecretKey =
  process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "";

const SYNC_PRESETS = [
  "ALL_TIME",
  "TODAY",
  "YESTERDAY",
  "THIS_WEEK",
  "LAST_7_DAYS",
  "THIS_MONTH",
  "LAST_30_DAYS",
  "LAST_1K",
  "LAST_5K",
  "LAST_10K",
  "THIS_YEAR",
];

// PT4 position mapping from public.lookup_positions:
// 0 = BTN, 1 = CO, 2 = MP, 3/4/5 = EP/UTG, 8 = BB, 9 = SB
function mapPt4Pos(pt4Pos) {
  switch (Number(pt4Pos)) {
    case 0: return "BTN";
    case 1: return "CO";
    case 2: return "MP";
    case 3:
    case 4:
    case 5: return "UTG";
    case 8: return "BB";
    case 9: return "SB";
    default: return null;
  }
}

function emptyBucket() {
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

function getFilterClause(preset) {
  switch (preset) {
    case "TODAY":
      return " AND s.date_played >= CURRENT_DATE";
    case "YESTERDAY":
      return " AND s.date_played >= (CURRENT_DATE - INTERVAL '1 day') AND s.date_played < CURRENT_DATE";
    case "THIS_WEEK":
      return " AND s.date_played >= date_trunc('week', CURRENT_DATE)";
    case "LAST_7_DAYS":
      return " AND s.date_played >= (CURRENT_TIMESTAMP - INTERVAL '7 days')";
    case "THIS_MONTH":
      return " AND s.date_played >= date_trunc('month', CURRENT_DATE)";
    case "LAST_30_DAYS":
      return " AND s.date_played >= (CURRENT_TIMESTAMP - INTERVAL '30 days')";
    case "THIS_YEAR":
      return " AND s.date_played >= date_trunc('year', CURRENT_DATE)";
    case "LAST_1K":
      return " AND s.id_hand IN (SELECT sub.id_hand FROM cash_hand_player_statistics sub WHERE sub.id_player = $1 ORDER BY sub.date_played DESC LIMIT 1000)";
    case "LAST_5K":
      return " AND s.id_hand IN (SELECT sub.id_hand FROM cash_hand_player_statistics sub WHERE sub.id_player = $1 ORDER BY sub.date_played DESC LIMIT 5000)";
    case "LAST_10K":
      return " AND s.id_hand IN (SELECT sub.id_hand FROM cash_hand_player_statistics sub WHERE sub.id_player = $1 ORDER BY sub.date_played DESC LIMIT 10000)";
    default:
      return "";
  }
}

function formatSummary(rows, playerName, database, preset, liveMeta) {
  const buckets = {
    UTG: emptyBucket(),
    MP: emptyBucket(),
    CO: emptyBucket(),
    BTN: emptyBucket(),
    SB: emptyBucket(),
    BB: emptyBucket(),
  };

  for (const row of rows) {
    const pos = mapPt4Pos(row.pt4_pos);
    if (!pos) continue;
    const b = buckets[pos];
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

  const pct = (n, d) => (d > 0 ? Number(((n / d) * 100).toFixed(1)) : 0);
  const positions = {};
  let totalHands = 0,
    totalNetWon = 0,
    totalBbWon = 0,
    totalEvBbWon = 0,
    gVpip = 0,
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

  for (const pos of ["UTG", "MP", "CO", "BTN", "SB", "BB"]) {
    const b = buckets[pos];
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

  return {
    source: "SUPABASE_CLOUD",
    playerName,
    databaseName: database,
    stakeLabel:
      preset !== "ALL_TIME" ? `Cash Games PT4 (${preset})` : "Cash Games PT4 Cloud",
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
    lastHandAt: liveMeta.lastHandAt,
    handsToday: liveMeta.handsToday,
    handsLastHour: liveMeta.handsLastHour,
    activeTablesLive: liveMeta.activeTablesLive,
    samplePreset: preset,
    syncedAt: new Date().toISOString(),
  };
}

// Frecuencias óptimas de referencia (% sobre total de manos) para 6-max NL10
const SPOT_OPTIMAL_FREQ_RANGES = {
  ROLL_TOTAL: [1.8, 2.7],
  ROLL_IP: [0.85, 1.25],
  ROLL_OOP: [0.35, 0.55],
  ROLL_MIDDLE: [0.05, 0.15],
  ROLL_PF_FOLD: [0.5, 0.8],
  BB_DEFEND_OOP: [2.2, 2.9],
  BU_UO_NO_3BET_FLOP: [1.5, 2.0],
  THREEBET_BU: [0.7, 0.9],
  THREEBET_OOP: [2.0, 2.6],
  BU_UO_CALL_3BET: [0.28, 0.42],
  SB_UO_CALL_3BET: [0.08, 0.14],
  POT_LT_30BB: [11.5, 14.0],
  POT_GE_30BB: [3.5, 4.8],
};

// Spots personalizados con filtros exactos de PokerTracker 4
const BASE_ROLL_CLAUSE = `
  s.flg_p_first_raise
  AND s.cnt_p_face_limpers > 0
  AND NOT COALESCE(s.flg_p_3bet_def_opp, false)
`;

const CUSTOM_SPOTS = [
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

function buildSpotsSql(filterClause) {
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
      WHERE s.id_player = $1 ${filterClause}
        AND (s.flg_f_saw OR s.flg_p_first_raise OR s.flg_p_3bet OR s.flg_p_open)
    )
    ${parts}
  `;
}

function formatSpotRows(rows) {
  const pct = (n, d) => (d > 0 ? Number(((n / d) * 100).toFixed(1)) : 0);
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

function buildStatsSql(filterClause) {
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
    WHERE s.id_player = $1 ${filterClause}
    GROUP BY s.position;
  `;
}

function buildDailyStatsSql() {
  return `
    SELECT
      to_char(DATE(s.date_played AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS play_date,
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
    WHERE s.id_player = $1
    GROUP BY play_date, s.position
    ORDER BY play_date ASC;
  `;
}

function buildDailySpotsSql() {
  const parts = CUSTOM_SPOTS.map(
    (spot) => `
    SELECT
      play_date,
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
    GROUP BY play_date
  `
  ).join("\nUNION ALL\n");

  return `
    WITH base AS (
      SELECT
        to_char(DATE(s.date_played AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS play_date,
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
      WHERE s.id_player = $1
        AND (s.flg_f_saw OR s.flg_p_first_raise OR s.flg_p_3bet OR s.flg_p_open)
    )
    ${parts}
  `;
}

function buildDailyBucketsSummary(dailyStatsRows, dailySpotsRows, playerName, database, liveMeta) {
  const byDate = new Map();
  const ensureDay = (dateStr) => {
    let day = byDate.get(dateStr);
    if (!day) {
      day = { date: dateStr, positions: {}, spots: {} };
      byDate.set(dateStr, day);
    }
    return day;
  };

  for (const row of dailyStatsRows) {
    const pos = mapPt4Pos(row.pt4_pos);
    if (!pos || !row.play_date) continue;
    const hands = Number(row.hands || 0);
    if (hands <= 0) continue;
    const day = ensureDay(String(row.play_date));
    const b = day.positions[pos] || emptyBucket();
    b.hands += hands;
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
    b.net_won = Number((b.net_won + Number(row.net_won || 0)).toFixed(4));
    b.total_bb_won = Number((b.total_bb_won + Number(row.total_bb_won || 0)).toFixed(4));
    b.total_ev_bb_won = Number((b.total_ev_bb_won + Number(row.total_ev_bb_won || 0)).toFixed(4));
    day.positions[pos] = b;
  }

  for (const row of dailySpotsRows) {
    if (!row.play_date || !row.spot_id) continue;
    const hands = Number(row.hands || 0);
    if (hands <= 0) continue;
    const day = ensureDay(String(row.play_date));
    day.spots[row.spot_id] = {
      hands,
      saw_flop_cnt: Number(row.saw_flop_cnt || 0),
      net_won: Number(Number(row.net_won || 0).toFixed(4)),
      total_bb_won: Number(Number(row.total_bb_won || 0).toFixed(4)),
      total_ev_bb_won: Number(Number(row.total_ev_bb_won || 0).toFixed(4)),
      cbet_f_cnt: Number(row.cbet_f_cnt || 0),
      cbet_f_opp: Number(row.cbet_f_opp || 0),
      cbet_t_cnt: Number(row.cbet_t_cnt || 0),
      cbet_t_opp: Number(row.cbet_t_opp || 0),
      wtsd_cnt: Number(row.wtsd_cnt || 0),
      wsd_cnt: Number(row.wsd_cnt || 0),
      wwsf_cnt: Number(row.wwsf_cnt || 0),
    };
  }

  const days = Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
  return {
    version: 1,
    playerName,
    databaseName: database,
    liveMeta,
    days,
  };
}

function buildRecentSessionsSummary(handRows, playerName, database, days = 30, gapMinutes = 30) {
  const gapMs = gapMinutes * 60 * 1000;
  const TABLE_ACTIVE_GAP_MS = 4 * 60 * 1000;
  const TABLE_TAIL_PAD_MS = 45 * 1000;

  const clusters = [];
  let cur = null;

  for (const row of handRows) {
    const t = new Date(row.played_at).getTime();
    if (Number.isNaN(t)) continue;
    if (!cur || t - cur.lastMs > gapMs) {
      if (cur) clusters.push(cur);
      cur = {
        startMs: t,
        lastMs: t,
        hands: 0,
        bbWon: 0,
        evBbWon: 0,
        netWonUsd: 0,
        tableTimestamps: new Map(),
      };
    }
    cur.lastMs = t;
    cur.hands += 1;
    cur.bbWon += Number(row.bb_won || 0);
    cur.evBbWon += Number(row.ev_bb_won || 0);
    cur.netWonUsd += Number(row.amt_won || 0);
    const tid = row.id_table !== null && row.id_table !== undefined ? String(row.id_table) : "t-0";
    if (!cur.tableTimestamps.has(tid)) cur.tableTimestamps.set(tid, []);
    cur.tableTimestamps.get(tid).push(t);
  }
  if (cur) clusters.push(cur);

  const sessions = [];
  for (const c of clusters) {
    if (c.hands < 5) continue;
    const durationSeconds = Math.max(60, Math.round((c.lastMs - c.startMs) / 1000));
    const handsPerHour = Math.round(c.hands / (durationSeconds / 3600));
    const bbWon = Number(c.bbWon.toFixed(1));
    const evBbWon = Number(c.evBbWon.toFixed(1));
    const netWonUsd = Number(c.netWonUsd.toFixed(2));
    const bb100 = Number(((bbWon / c.hands) * 100).toFixed(1));
    const evBb100 = Number(((evBbWon / c.hands) * 100).toFixed(1));

    const events = [];
    const capEndMs = c.lastMs + TABLE_TAIL_PAD_MS;
    for (const times of c.tableTimestamps.values()) {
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
    let prevT = null;
    let tableSecs = 0;
    let trackedSecs = 0;
    const breakdown = {};
    for (const [t, delta] of events) {
      if (prevT !== null && t > prevT && active > 0) {
        const dt = (t - prevT) / 1000;
        tableSecs += active * dt;
        trackedSecs += dt;
        const k = String(active);
        breakdown[k] = (breakdown[k] || 0) + dt;
      }
      active += delta;
      if (active > maxTables) maxTables = active;
      prevT = t;
    }

    const tableTimeBreakdown = {};
    for (const [k, secs] of Object.entries(breakdown)) {
      const r = Math.round(secs);
      if (r >= 1) tableTimeBreakdown[k] = r;
    }

    const avgTables =
      trackedSecs > 0
        ? Number((tableSecs / trackedSecs).toFixed(1))
        : c.tableTimestamps.size > 0
        ? 1
        : 0;

    sessions.push({
      id: `pt4-${c.startMs}-${c.lastMs}-${c.hands}`,
      startedAtIso: new Date(c.startMs).toISOString(),
      endedAtIso: new Date(c.lastMs).toISOString(),
      durationSeconds,
      hands: c.hands,
      handsPerHour,
      avgTables,
      maxTables: Math.max(1, maxTables),
      tableTimeBreakdown,
      bbWon,
      evBbWon,
      bb100,
      evBb100,
      netWonUsd,
      source: "SUPABASE_CLOUD",
    });
  }

  sessions.sort((a, b) => new Date(b.endedAtIso).getTime() - new Date(a.endedAtIso).getTime());

  return {
    version: 1,
    playerName,
    databaseName: database,
    days,
    gapMinutes,
    sessions: sessions.slice(0, 50),
  };
}

async function upsertSnapshotsToSupabase(rows) {
  const headers = {
    apikey: supabaseSecretKey,
    "Content-Type": "application/json",
    Prefer: "resolution=merge-duplicates,return=minimal",
  };
  if (supabaseSecretKey.startsWith("eyJ")) {
    headers.Authorization = `Bearer ${supabaseSecretKey}`;
  }

  const res = await fetch(
    `${supabaseUrl}/rest/v1/pt4_snapshots?on_conflict=player_name,preset`,
    {
      method: "POST",
      headers,
      body: JSON.stringify(rows),
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Supabase upsert falló (${res.status}): ${errText}`);
  }
}

let lastFingerprint = null;

async function syncOnce() {
  const client = new Client(pgConfig);
  try {
    await client.connect();

    let hero = null;
    if (configuredPlayer) {
      const pRes = await client.query(
        `SELECT id_player, player_name FROM player WHERE LOWER(player_name) = LOWER($1) LIMIT 1`,
        [configuredPlayer]
      );
      if (pRes.rows.length > 0) hero = pRes.rows[0];
    }

    if (!hero) {
      const topRes = await client.query(`
        SELECT p.id_player, p.player_name, COUNT(s.id_hand) AS hands,
               SUM(CASE WHEN s.flg_hero THEN 1 ELSE 0 END) AS hero_hands
        FROM player p
        JOIN cash_hand_player_statistics s ON s.id_player = p.id_player
        GROUP BY p.id_player, p.player_name
        ORDER BY hero_hands DESC, hands DESC
        LIMIT 1;
      `);
      if (topRes.rows.length === 0) {
        console.error("⚠️ No se encontraron manos de Cash Games en PT4 DB.");
        return;
      }
      hero = topRes.rows[0];
    }

    const metaRes = await client.query(
      `
      SELECT
        COUNT(*) AS total_hands,
        (MAX(s.date_played) AT TIME ZONE 'UTC') AS last_hand_at,
        COUNT(*) FILTER (WHERE (s.date_played AT TIME ZONE 'UTC') >= CURRENT_DATE) AS hands_today,
        COUNT(*) FILTER (WHERE s.date_played >= ((NOW() AT TIME ZONE 'UTC') - INTERVAL '1 hour')) AS hands_last_hour
      FROM cash_hand_player_statistics s
      WHERE s.id_player = $1;
      `,
      [hero.id_player]
    );
    const meta = metaRes.rows[0] || {};
    // Mesas simultáneas activas AHORA: mesas distintas con manos jugadas en los últimos 2 minutos (UTC).
    // No usar live_cash_table porque PT4 acumula todas las mesas abiertas en la sesión sin borrar las cerradas.
    const liveTablesRes = await client.query(
      `
      SELECT
        COUNT(DISTINCT h.id_table) AS active_tables_live
      FROM cash_hand_player_statistics s
      JOIN cash_hand_summary h ON h.id_hand = s.id_hand
      WHERE s.id_player = $1
        AND s.date_played >= ((NOW() AT TIME ZONE 'UTC') - INTERVAL '2 minutes');
      `,
      [hero.id_player]
    );
    const lt = liveTablesRes.rows[0] || {};
    const activeTablesLive = Number(lt.active_tables_live || 0);

    const todayKey = new Date().toISOString().slice(0, 10);
    const fingerprint = `${hero.player_name}|${meta.total_hands}|${meta.last_hand_at}|${activeTablesLive}|${todayKey}`;

    if (!forceSync && watchMode && fingerprint === lastFingerprint) {
      return;
    }

    const liveMeta = {
      lastHandAt: meta.last_hand_at ? new Date(meta.last_hand_at).toISOString() : null,
      handsToday: Number(meta.hands_today || 0),
      handsLastHour: Number(meta.hands_last_hour || 0),
      activeTablesLive,
    };

    const syncedAt = new Date().toISOString();
    const snapshots = [];

    for (const preset of SYNC_PRESETS) {
      const fClause = getFilterClause(preset);
      const statsRes = await client.query(buildStatsSql(fClause), [
        hero.id_player,
      ]);
      const spotsRes = await client.query(buildSpotsSql(fClause), [
        hero.id_player,
      ]);
      const summary = formatSummary(
        statsRes.rows,
        hero.player_name,
        pgConfig.database,
        preset,
        liveMeta
      );
      summary.spots = formatSpotRows(spotsRes.rows);
      snapshots.push({
        player_name: hero.player_name,
        preset,
        database_name: pgConfig.database,
        total_hands: summary.totalHands,
        last_hand_at: liveMeta.lastHandAt,
        summary,
        synced_at: syncedAt,
      });
    }

    // Sincronizar también el historial agrupado por día para habilitar "Desde - Hasta" (CUSTOM_DATE) en la nube
    const dailyStatsRes = await client.query(buildDailyStatsSql(), [hero.id_player]);
    const dailySpotsRes = await client.query(buildDailySpotsSql(), [hero.id_player]);
    const dailyBuckets = buildDailyBucketsSummary(
      dailyStatsRes.rows,
      dailySpotsRes.rows,
      hero.player_name,
      pgConfig.database,
      liveMeta
    );
    snapshots.push({
      player_name: hero.player_name,
      preset: "DAILY_BUCKETS",
      database_name: pgConfig.database,
      total_hands: Number(meta.total_hands || 0),
      last_hand_at: liveMeta.lastHandAt,
      summary: dailyBuckets,
      synced_at: syncedAt,
    });

    // Sincronizar también las sesiones recientes (últimos 30 días) para poder recuperarlas si se olvidó activar el reloj
    const recentHandsRes = await client.query(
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
        AND s.date_played >= ((NOW() AT TIME ZONE 'UTC') - INTERVAL '30 days')
      ORDER BY s.date_played ASC;
      `,
      [hero.id_player]
    );
    const recentSessionsSummary = buildRecentSessionsSummary(
      recentHandsRes.rows,
      hero.player_name,
      pgConfig.database,
      30,
      30
    );
    snapshots.push({
      player_name: hero.player_name,
      preset: "RECENT_SESSIONS",
      database_name: pgConfig.database,
      total_hands: Number(meta.total_hands || 0),
      last_hand_at: liveMeta.lastHandAt,
      summary: recentSessionsSummary,
      synced_at: syncedAt,
    });

    const nowStr = new Date().toLocaleTimeString();

    if (!fileOnly && supabaseUrl && supabaseSecretKey) {
      await upsertSnapshotsToSupabase(snapshots);
      lastFingerprint = fingerprint;
      console.log(
        `[${nowStr}] ✅ Sincronizado en Supabase: ${hero.player_name} · ${Number(
          meta.total_hands
        ).toLocaleString()} manos totales · ${liveMeta.handsToday.toLocaleString()} hoy (${
          snapshots.length
        } filtros)`
      );
    } else {
      const allTimeSummary = snapshots[0]?.summary;
      fs.writeFileSync("mi_pt4_cloud.json", JSON.stringify(allTimeSummary, null, 2), "utf-8");
      lastFingerprint = fingerprint;
      console.log(
        `[${nowStr}] 📄 Archivo 'mi_pt4_cloud.json' generado (${hero.player_name} · ${Number(
          meta.total_hands
        ).toLocaleString()} manos).`
      );
      if (!fileOnly) {
        console.log(
          "ℹ️  Para subir automáticamente a Supabase, agrega SUPABASE_URL y SUPABASE_SECRET_KEY en .env.local."
        );
      }
    }
  } catch (err) {
    console.error(`❌ Error de sincronización: ${err.message}`);
  } finally {
    try {
      await client.end();
    } catch {
      // ignore close error
    }
  }
}

async function main() {
  const modeLabel =
    !fileOnly && supabaseUrl && supabaseSecretKey ? "Supabase Cloud" : "Archivo local JSON";
  console.log(`🔄 IST Coach PT4 Sync Agent (${modeLabel})`);

  await syncOnce();

  if (watchMode) {
    console.log(`👀 Vigilando cambios en PT4 cada ${intervalSec}s (Ctrl+C para detener)...`);
    setInterval(() => {
      void syncOnce();
    }, intervalSec * 1000);
  }
}

main();
