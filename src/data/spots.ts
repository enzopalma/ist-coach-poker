import {
  PREFLOP_SCENARIOS,
  PreflopScenario,
  ScenarioCategory,
  HandFrequencies,
  Position,
  RANKS,
  getAll169Hands,
  getHandCombos,
  computeSummary,
  buildHeroDeviation,
} from "./pokerRanges";

/**
 * Catálogo completo 6-Max Cash 100bb (65 spots preflop):
 * - RFI (5): UTG, MP, CO, BTN, SB
 * - VS_OPEN (15): Todas las combinaciones Héroe vs Opener
 * - VS_3BET (15): Todas las combinaciones Opener vs 3-Bettor
 * - VS_4BET (15): Todas las combinaciones 3-Bettor vs 4-Bettor (5-Bet All-In / Call / Fold)
 * - SQUEEZE (10): Todas las combinaciones principales de Squeeze vs Open + Caller
 * - VS_LIMP (5): Iso-Raise / Roll vs Limper desde MP, CO, BTN, SB y BB
 *
 * Cualquier spot puede editarse con pinceles o importarse y queda guardado en localStorage.
 */

export const POSITIONS: Position[] = ["UTG", "MP", "CO", "BTN", "SB", "BB"];
export const CATEGORY_ORDER: ScenarioCategory[] = [
  "RFI",
  "VS_OPEN",
  "VS_3BET",
  "VS_4BET",
  "SQUEEZE",
  "VS_LIMP",
];

export const CATEGORY_META: Record<
  ScenarioCategory,
  { label: string; shortLabel: string; hotkey: string; hasVillain: boolean; raiseActionName: string }
> = {
  RFI: {
    label: "Open Raise (RFI)",
    shortLabel: "RFI",
    hotkey: "Q",
    hasVillain: false,
    raiseActionName: "Open",
  },
  VS_OPEN: {
    label: "Vs Open",
    shortLabel: "Vs Open",
    hotkey: "W",
    hasVillain: true,
    raiseActionName: "3-Bet",
  },
  VS_3BET: {
    label: "Vs 3-Bet",
    shortLabel: "Vs 3-Bet",
    hotkey: "E",
    hasVillain: true,
    raiseActionName: "4-Bet",
  },
  VS_4BET: {
    label: "Vs 4-Bet",
    shortLabel: "Vs 4-Bet",
    hotkey: "R",
    hasVillain: true,
    raiseActionName: "5-Bet Jam",
  },
  SQUEEZE: {
    label: "Squeeze",
    shortLabel: "Squeeze",
    hotkey: "T",
    hasVillain: true,
    raiseActionName: "Squeeze",
  },
  VS_LIMP: {
    label: "Vs Limp (Roll)",
    shortLabel: "Vs Limp",
    hotkey: "Y",
    hasVillain: false,
    raiseActionName: "Iso-Raise",
  },
};

const ORDER: Record<Position, number> = { UTG: 0, MP: 1, CO: 2, BTN: 3, SB: 4, BB: 5 };

export type Frequencies = Record<string, HandFrequencies>;

// ---------- Prioridades realistas de construcción de rangos 6-Max 100bb ----------
const VALUE_PRIORITY: string[] = [
  "AA", "KK", "QQ", "AKs", "JJ", "AKo", "AQs", "TT", "KQs", "AJs", "AQo",
  "99", "ATs", "KJs", "QJs", "KQo", "88", "KTs", "QTs", "JTs", "AJo",
  "77", "A9s", "K9s", "Q9s", "J9s", "T9s", "A8s", "ATo", "KJo", "66",
  "A7s", "A6s", "A5s", "A4s", "A3s", "A2s", "98s", "87s", "76s", "65s",
  "55", "K8s", "K7s", "Q8s", "J8s", "T8s", "KTo", "QJo", "QTo", "JTo",
  "44", "33", "22", "54s", "K6s", "K5s", "K4s", "K3s", "K2s", "Q7s", "Q6s",
  "Q5s", "97s", "86s", "75s", "64s", "A9o", "A8o", "A7o", "A5o", "A4o",
];

const THREEBET_BLUFF_PRIORITY: string[] = [
  "A5s", "A4s", "A3s", "A2s", "K9s", "K8s", "Q9s", "J9s", "T9s",
  "98s", "87s", "76s", "65s", "54s", "K7s", "K6s", "K5s", "Q8s",
  "J8s", "T8s", "AJo", "KQo", "ATo", "KJo", "QJo", "A9o",
];

const FOURBET_BLUFF_PRIORITY: string[] = [
  "A5s", "A4s", "A3s", "A2s", "KQs", "AQs", "KJs", "QJs", "ATs", "KTs",
  "AQo", "KQo", "AJo", "ATo", "KJo", "K9s", "Q9s", "JTs", "T9s", "98s",
];

const FLAT_CALL_PRIORITY: string[] = [
  "JJ", "TT", "99", "88", "77", "66", "55", "44", "33", "22",
  "AQs", "AJs", "ATs", "KQs", "KJs", "KTs", "QJs", "QTs", "JTs",
  "T9s", "98s", "87s", "76s", "65s", "54s",
  "A9s", "A8s", "A7s", "A6s", "A5s", "A4s", "A3s", "A2s",
  "K9s", "Q9s", "J9s", "T8s", "97s", "86s", "75s", "64s", "53s", "43s",
  "K8s", "K7s", "K6s", "K5s", "K4s", "K3s", "K2s",
  "Q8s", "Q7s", "Q6s", "Q5s", "Q4s", "Q3s", "Q2s",
  "J8s", "J7s", "J6s", "T7s", "96s", "85s", "74s",
  "AQo", "AJo", "ATo", "KQo", "KJo", "KTo", "QJo", "QTo", "JTo",
  "A9o", "A8o", "A7o", "A6o", "A5o", "A4o", "A3o", "A2o",
  "K9o", "K8o", "Q9o", "Q8o", "J9o", "J8o", "T9o", "T8o", "98o", "87o",
];

const FIVEBET_JAM_PRIORITY: string[] = [
  "AA", "KK", "AKs", "QQ", "AKo", "A5s", "A4s", "JJ", "AQs", "KQs",
];

const VS_4BET_CALL_PRIORITY: string[] = [
  "QQ", "JJ", "TT", "AQs", "AJs", "KQs", "ATs", "KJs", "QJs", "99",
  "A5s", "A4s", "JTs", "88", "AKo", "AQo", "T9s", "98s",
];

function emptyMap(): Frequencies {
  const map: Frequencies = {};
  for (const h of getAll169Hands()) {
    map[h] = { raise: 0, call: 0, allIn: 0, fold: 100 };
  }
  return map;
}

function fillBudget(
  list: string[],
  targetPct: number,
  taken: Set<string>,
  candidates?: Set<string>
): Record<string, number> {
  const out: Record<string, number> = {};
  let remaining = (targetPct / 100) * 1326;
  for (const h of list) {
    if (remaining <= 0.05) break;
    if (taken.has(h)) continue;
    if (candidates && !candidates.has(h)) continue;
    const combos = getHandCombos(h);
    if (remaining >= combos) {
      out[h] = 100;
      remaining -= combos;
    } else {
      const pct = Math.max(10, Math.round(((remaining / combos) * 100) / 5) * 5);
      out[h] = Math.min(100, pct);
      remaining = 0;
    }
  }
  return out;
}

function buildRangeByBudgets(opts: {
  raisePct: number;
  callPct: number;
  allInPct?: number;
  valueShare?: number;
  bluffList?: string[];
  callList?: string[];
  candidates?: Set<string>;
  linear?: boolean;
}): Frequencies {
  const {
    raisePct,
    callPct,
    allInPct = 0,
    valueShare = 0.65,
    bluffList = THREEBET_BLUFF_PRIORITY,
    callList = FLAT_CALL_PRIORITY,
    candidates,
    linear = false,
  } = opts;

  const map = emptyMap();
  const taken = new Set<string>();

  if (allInPct > 0) {
    const jams = fillBudget(FIVEBET_JAM_PRIORITY, allInPct, taken, candidates);
    for (const [h, pct] of Object.entries(jams)) {
      map[h] = { raise: 0, call: 0, allIn: pct, fold: 100 - pct };
      if (pct >= 80) taken.add(h);
    }
  }

  if (raisePct > 0) {
    const valuePct = linear ? raisePct : raisePct * valueShare;
    const bluffPct = linear ? 0 : Math.max(0, raisePct - valuePct);

    const val = fillBudget(VALUE_PRIORITY, valuePct, taken, candidates);
    for (const [h, pct] of Object.entries(val)) {
      const ai = map[h].allIn || 0;
      const r = Math.min(pct, 100 - ai);
      map[h] = { raise: r, call: 0, allIn: ai, fold: Math.max(0, 100 - ai - r) };
      if (ai + r >= 80) taken.add(h);
    }

    if (bluffPct > 0) {
      const blf = fillBudget(bluffList, bluffPct, taken, candidates);
      for (const [h, pct] of Object.entries(blf)) {
        const ai = map[h].allIn || 0;
        const r = Math.min(pct, 100 - ai);
        map[h] = { raise: r, call: 0, allIn: ai, fold: Math.max(0, 100 - ai - r) };
        if (ai + r >= 70) taken.add(h);
      }
    }
  }

  if (callPct > 0) {
    const calls = fillBudget(callList, callPct, taken, candidates);
    for (const [h, pct] of Object.entries(calls)) {
      const ai = map[h].allIn || 0;
      const r = map[h].raise || 0;
      const c = Math.min(pct, 100 - ai - r);
      map[h] = { raise: r, call: c, allIn: ai, fold: Math.max(0, 100 - ai - r - c) };
    }
  }

  return map;
}

// ---------- Parámetros 6-Max 100bb Cash (5% rake) ----------
// [3bet%, call%] del héroe vs Open Raise del rival
const VS_OPEN_PARAMS: Record<string, [number, number]> = {
  "MP|UTG": [4.2, 2.2],
  "CO|UTG": [5.2, 3.8],
  "BTN|UTG": [6.5, 7.5],
  "SB|UTG": [7.0, 0],
  "BB|UTG": [6.5, 19.5],

  "CO|MP": [6.2, 4.2],
  "BTN|MP": [8.0, 9.0],
  "SB|MP": [8.5, 0],
  "BB|MP": [8.0, 23.0],

  "BTN|CO": [11.5, 10.0],
  "SB|CO": [11.0, 0],
  "BB|CO": [10.5, 27.5],

  "SB|BTN": [14.0, 0],
  "BB|BTN": [13.5, 34.5],

  "BB|SB": [14.5, 39.0],
};

// [squeeze%, overcall%] cuando hay Open + Caller previo
const SQUEEZE_PARAMS: Record<string, [number, number]> = {
  "CO|UTG": [6.0, 3.0],
  "BTN|UTG": [7.5, 6.5],
  "BTN|MP": [9.0, 7.5],
  "SB|UTG": [8.0, 0],
  "SB|MP": [9.5, 0],
  "SB|CO": [12.0, 0],
  "BB|UTG": [8.5, 16.0],
  "BB|MP": [10.0, 19.0],
  "BB|CO": [12.0, 22.5],
  "BB|BTN": [14.0, 26.5],
};

// [isoRaise%, overlimpOrCheck%] vs 1 limper estándar
const VS_LIMP_PARAMS: Record<Position, [number, number, string]> = {
  UTG: [0, 0, ""],
  MP: [22.0, 0, "Iso-Raise a 4.0 bb"],
  CO: [28.0, 0, "Iso-Raise a 4.0 bb"],
  BTN: [38.0, 2.5, "Iso-Raise a 4.0 bb"],
  SB: [26.0, 14.0, "Iso-Raise a 4.5 bb / Completar"],
  BB: [21.0, 79.0, "Iso-Raise a 4.5 bb / Check"],
};

const OPEN_WIDTH: Record<string, number> = {
  UTG: 16.5,
  MP: 21.5,
  CO: 29.0,
  BTN: 46.5,
  SB: 42.5,
};

const VILLAIN_3BET_FACTOR: Record<string, number> = {
  MP: 0.78,
  CO: 0.84,
  BTN: 0.94,
  SB: 0.96,
  BB: 1.0,
};

function isHeroInPosition(hero: Position, villain: Position): boolean {
  if (hero === "SB" || hero === "BB") return false;
  if (villain === "SB" || villain === "BB") return true;
  return ORDER[hero] > ORDER[villain];
}

function baseSpot(
  p: Pick<PreflopScenario, "id" | "category" | "heroPos" | "villainPos" | "sizing" | "potType">,
  freqs: Frequencies,
  deviationMode: "RFI" | "VS_OPEN_IP" | "VS_OPEN_BB" | "VS_3BET",
  notes: string[]
): PreflopScenario {
  return {
    ...p,
    title: "",
    shortTitle: "",
    gtoSummary: computeSummary(freqs),
    coachNotes: notes,
    keyAdjustments: [],
    frequencies: freqs,
    pt4HeroFrequencies: buildHeroDeviation(freqs, deviationMode),
  };
}

function rfiFrequencies(pos: Position): Frequencies | null {
  const s = PREFLOP_SCENARIOS.find((x) => x.category === "RFI" && x.heroPos === pos);
  return s ? s.frequencies : null;
}

function generateSpots(): PreflopScenario[] {
  const out: PreflopScenario[] = [];

  // 1) VS_OPEN (todas las combinaciones Héroe vs Opener)
  for (const [key, [raise, call]] of Object.entries(VS_OPEN_PARAMS)) {
    const [hero, opener] = key.split("|") as [Position, Position];
    const id = `${hero}_VS_${opener}`;
    const ip = isHeroInPosition(hero, opener);
    const size = ip
      ? "3-Bet a 7.5 bb"
      : hero === "BB" && opener === "SB"
      ? "3-Bet a 10.0 bb"
      : "3-Bet a 11.0 bb";

    const freqs = buildRangeByBudgets({
      raisePct: raise,
      callPct: call,
      valueShare: hero === "SB" ? 0.72 : ip ? 0.64 : 0.58,
      bluffList: THREEBET_BLUFF_PRIORITY,
      callList: FLAT_CALL_PRIORITY,
    });

    const notes = [
      hero === "SB"
        ? `Desde SB vs ${opener} se juega estrategia estricta '3-Bet o Fold' (0% Call) para evitar rake y squeezes de la BB.`
        : ip
        ? `En posición (${hero} vs ${opener}) combinás 3-Bet polarizado a 7.5bb (~${raise}%) con flats con buena jugabilidad (~${call}%).`
        : `En BB vs ${opener} cerrás la acción con buenas pot odds: defendé ~${(raise + call).toFixed(0)}% mezclando 3-Bets con bloqueadores y calls amplios.`,
    ];

    out.push(
      baseSpot(
        { id, category: "VS_OPEN", heroPos: hero, villainPos: opener, sizing: size, potType: "Vs Open" },
        freqs,
        hero === "BB" ? "VS_OPEN_BB" : "VS_OPEN_IP",
        notes
      )
    );
  }

  // 2) VS_3BET (Héroe abrió, Villano 3-betea)
  const openers: Position[] = ["UTG", "MP", "CO", "BTN", "SB"];
  for (const hero of openers) {
    const rfi = rfiFrequencies(hero);
    if (!rfi) continue;
    const candidates = new Set(Object.keys(rfi).filter((h) => rfi[h].raise > 0));

    for (const villain of POSITIONS.filter((p) => ORDER[p] > ORDER[hero])) {
      const ip = isHeroInPosition(hero, villain);
      const width = OPEN_WIDTH[hero];
      const cont = width * (ip ? 0.56 : 0.44) * (VILLAIN_3BET_FACTOR[villain] ?? 1);
      const fourBet = Number((cont * (ip ? 0.22 : 0.28)).toFixed(1));
      const call = Number(Math.max(2, cont - fourBet).toFixed(1));

      const freqs = buildRangeByBudgets({
        raisePct: fourBet,
        callPct: call,
        valueShare: 0.55,
        bluffList: FOURBET_BLUFF_PRIORITY,
        callList: FLAT_CALL_PRIORITY,
        candidates,
      });

      out.push(
        baseSpot(
          {
            id: `${hero}_VS_${villain}_3BET`,
            category: "VS_3BET",
            heroPos: hero,
            villainPos: villain,
            sizing: ip ? "4-Bet a 22.0 bb / Call" : "4-Bet a 24.5 bb / Call",
            potType: "3-Bet Pot",
          },
          freqs,
          "VS_3BET",
          [
            ip
              ? `Defendiendo IP (${hero} vs 3-Bet de ${villain}): podés pagar más amplio con pares medios, suited broadways y conectores, usando A5s-A4s/KQo como 4-bet bluffs.`
              : `Defendiendo OOP (${hero} vs 3-Bet de ${villain}): polarizá más hacia 4-Bet/Fold con bloqueadores de As/Rey y reducí calls con offsuit dominados.`,
          ]
        )
      );
    }
  }

  // 3) VS_4BET (Héroe 3-beteó, Opener 4-betea -> 5-Bet All-In / Call / Fold)
  for (const [key, [threeBetPct]] of Object.entries(VS_OPEN_PARAMS)) {
    const [hero, opener] = key.split("|") as [Position, Position];
    const ip = isHeroInPosition(hero, opener);

    // Base de manos candidatas que 3-betearon previamente
    const prevThreeBetMap = buildRangeByBudgets({
      raisePct: threeBetPct,
      callPct: 0,
      valueShare: 0.62,
      bluffList: THREEBET_BLUFF_PRIORITY,
    });
    const candidates = new Set(Object.keys(prevThreeBetMap).filter((h) => prevThreeBetMap[h].raise > 0));

    // Continuación contra 4-bet (~42-50% del rango de 3-bet, dividido en 5-bet All-In y Call IP/OOP)
    const jamPct = Number(Math.max(1.8, Math.min(4.8, threeBetPct * (ip ? 0.28 : 0.36))).toFixed(1));
    const callPct = Number(Math.max(1.2, Math.min(4.2, threeBetPct * (ip ? 0.26 : 0.16))).toFixed(1));

    const freqs = buildRangeByBudgets({
      raisePct: 0,
      allInPct: jamPct,
      callPct,
      callList: VS_4BET_CALL_PRIORITY,
      candidates,
    });

    out.push(
      baseSpot(
        {
          id: `${hero}_VS_${opener}_4BET`,
          category: "VS_4BET",
          heroPos: hero,
          villainPos: opener,
          sizing: "5-Bet All-In (100 bb) / Call",
          potType: "4-Bet Pot",
        },
        freqs,
        "VS_3BET",
        [
          ip
            ? `Frente al 4-Bet de ${opener} estando IP (${hero}): podés pagar con QQ-TT, AQs, KQs y A5s para realizar equidad en posición, y pushear AA, KK, AKs/AKo + bloqueadores.`
            : `Frente al 4-Bet de ${opener} estando OOP (${hero}): preferí 5-Bet All-In con AA, KK, QQ, AK y A5s antes que pagar fuera de posición con SPR bajo.`,
        ]
      )
    );
  }

  // 4) SQUEEZE (Open + Cold Caller previo)
  for (const [key, [sqzPct, overcallPct]] of Object.entries(SQUEEZE_PARAMS)) {
    const [hero, opener] = key.split("|") as [Position, Position];
    const ip = isHeroInPosition(hero, opener);
    const size = ip ? "Squeeze a 10.5 bb" : "Squeeze a 13.0 bb";

    const freqs = buildRangeByBudgets({
      raisePct: sqzPct,
      callPct: overcallPct,
      valueShare: 0.72,
      bluffList: THREEBET_BLUFF_PRIORITY,
      callList: FLAT_CALL_PRIORITY,
    });

    out.push(
      baseSpot(
        {
          id: `${hero}_SQZ_VS_${opener}`,
          category: "SQUEEZE",
          heroPos: hero,
          villainPos: opener,
          sizing: size,
          potType: "Squeeze Pot",
        },
        freqs,
        hero === "BB" ? "VS_OPEN_BB" : "VS_OPEN_IP",
        [
          `Squeeze desde ${hero} vs apertura de ${opener} + 1 caller: usá tamaño grande (${size.replace("Squeeze a ", "")}) con rango más lineal fuerte (AA-TT, AK, AQs, KQs) y bluffs suited con bloqueador (A5s-A4s, KJs).`,
        ]
      )
    );
  }

  // 5) VS_LIMP (Iso-Raise / Roll vs Limper)
  for (const hero of ["MP", "CO", "BTN", "SB", "BB"] as Position[]) {
    const [isoPct, limpPct, sizing] = VS_LIMP_PARAMS[hero];
    const freqs = buildRangeByBudgets({
      raisePct: isoPct,
      callPct: limpPct,
      linear: true,
      callList: FLAT_CALL_PRIORITY,
    });

    out.push(
      baseSpot(
        {
          id: `${hero}_VS_LIMP`,
          category: "VS_LIMP",
          heroPos: hero,
          sizing,
          potType: "Pozo Rolleado",
        },
        freqs,
        "RFI",
        [
          hero === "BB"
            ? "En BB vs Limp: rollea por valor fuerte y polarizado a 4.5bb; hacé Check gratis con el resto para ver flop sin inflar el pozo OOP."
            : `Iso-Raise (Roll) desde ${hero} vs limper a ${sizing.replace("Iso-Raise a ", "")}: rango lineal con broadways, pares y ases fuertes para aislar al recreacional con iniciativa.`,
        ]
      )
    );
  }

  return out;
}

function normalizeTitles(spot: PreflopScenario): PreflopScenario {
  if (spot.category === "RFI") {
    return {
      ...spot,
      title: `${spot.heroPos} Open Raise`,
      shortTitle: `${spot.heroPos} RFI`,
      villainPos: undefined,
    };
  }
  if (spot.category === "VS_OPEN") {
    return {
      ...spot,
      title: `${spot.heroPos} vs ${spot.villainPos} Open`,
      shortTitle: `${spot.heroPos} vs ${spot.villainPos}`,
    };
  }
  if (spot.category === "VS_3BET") {
    return {
      ...spot,
      title: `${spot.heroPos} vs ${spot.villainPos} 3-Bet`,
      shortTitle: `${spot.heroPos} vs ${spot.villainPos} 3B`,
    };
  }
  if (spot.category === "VS_4BET") {
    return {
      ...spot,
      title: `${spot.heroPos} vs ${spot.villainPos} 4-Bet`,
      shortTitle: `${spot.heroPos} vs ${spot.villainPos} 4B`,
    };
  }
  if (spot.category === "SQUEEZE") {
    return {
      ...spot,
      title: `${spot.heroPos} Squeeze vs ${spot.villainPos}`,
      shortTitle: `${spot.heroPos} SQZ vs ${spot.villainPos}`,
    };
  }
  return {
    ...spot,
    title: `${spot.heroPos} Iso-Raise vs Limp`,
    shortTitle: `${spot.heroPos} vs Limp`,
    villainPos: undefined,
  };
}

function buildAllSpots(): PreflopScenario[] {
  const manual = PREFLOP_SCENARIOS;
  const keyOf = (s: PreflopScenario) =>
    `${s.category}|${s.heroPos}|${s.category === "RFI" || s.category === "VS_LIMP" ? "" : s.villainPos}`;
  const known = new Set(manual.map(keyOf));
  const generated = generateSpots().filter((s) => !known.has(keyOf(s)));

  const rank = (s: PreflopScenario) =>
    CATEGORY_ORDER.indexOf(s.category) * 100 +
    ORDER[s.heroPos] * 10 +
    (s.villainPos ? ORDER[s.villainPos] : 0);

  return [...manual, ...generated].map(normalizeTitles).sort((a, b) => rank(a) - rank(b));
}

export const ALL_SPOTS: PreflopScenario[] = buildAllSpots();

// ---------- Importador de rangos ----------
export interface RangeOverride {
  raise: string;
  call: string;
  allIn?: string;
}

const RANK_IDX = (c: string) => RANKS.indexOf(c as (typeof RANKS)[number]);
const TOKEN_RE = /^([AKQJT2-9]{2})([so]?)(\+|-([AKQJT2-9]{2})([so]?))?(?::(\d*\.?\d+))?$/i;

function expandToken(token: string): { hands: string[]; weight: number } | null {
  const m = token.trim().match(TOKEN_RE);
  if (!m) return null;
  const base = m[1].toUpperCase();
  const suffix = (m[2] || "").toLowerCase();
  const rangeKind = m[3] ? (m[3] === "+" ? "plus" : "dash") : "";
  const dashEnd = m[4] ? m[4].toUpperCase() : "";
  let weight = m[6] !== undefined ? Number(m[6]) : 1;
  if (weight > 1) weight = weight / 100;
  weight = Math.max(0, Math.min(1, weight));

  const a = base[0];
  const b = base[1];
  const hands: string[] = [];

  if (a === b) {
    const start = RANK_IDX(a);
    if (rangeKind === "plus") {
      for (let i = start; i >= 0; i--) hands.push(RANKS[i] + RANKS[i]);
    } else if (rangeKind === "dash" && dashEnd[0] === dashEnd[1]) {
      const end = RANK_IDX(dashEnd[0]);
      const [lo, hi] = [Math.min(start, end), Math.max(start, end)];
      for (let i = lo; i <= hi; i++) hands.push(RANKS[i] + RANKS[i]);
    } else {
      hands.push(a + b);
    }
    return { hands, weight };
  }

  const hi = RANK_IDX(a) < RANK_IDX(b) ? a : b;
  const lo = hi === a ? b : a;
  const kinds = suffix ? [suffix] : ["s", "o"];
  const pushSecond = (second: string) => {
    for (const k of kinds) hands.push(hi + second + k);
  };

  if (rangeKind === "plus") {
    for (let i = RANK_IDX(lo); i > RANK_IDX(hi); i--) pushSecond(RANKS[i]);
  } else if (rangeKind === "dash" && dashEnd) {
    const end = RANK_IDX(dashEnd[0] === hi ? dashEnd[1] : dashEnd[1]);
    const [from, to] = [Math.min(RANK_IDX(lo), end), Math.max(RANK_IDX(lo), end)];
    for (let i = from; i <= to; i++) if (i > RANK_IDX(hi)) pushSecond(RANKS[i]);
  } else {
    pushSecond(lo);
  }
  return { hands, weight };
}

export function parseRange(text: string): { map: Record<string, number>; errors: string[] } {
  const map: Record<string, number> = {};
  const errors: string[] = [];
  const tokens = text.split(/[\s,;]+/).filter(Boolean);
  for (const t of tokens) {
    const res = expandToken(t);
    if (!res) {
      errors.push(t);
      continue;
    }
    for (const h of res.hands) {
      if (RANKS.includes(h[0] as (typeof RANKS)[number])) map[h] = Math.round(res.weight * 100);
    }
  }
  return { map, errors };
}

export function applyOverride(spot: PreflopScenario, ov: RangeOverride): PreflopScenario {
  const raise = parseRange(ov.raise).map;
  const call = parseRange(ov.call).map;
  const allIn = ov.allIn ? parseRange(ov.allIn).map : {};
  const freqs: Frequencies = {};
  for (const h of getAll169Hands()) {
    let r = raise[h] ?? 0;
    let c = call[h] ?? 0;
    let a = allIn[h] ?? 0;
    const total = r + c + a;
    if (total > 100) {
      const k = 100 / total;
      r = Math.round(r * k);
      c = Math.round(c * k);
      a = 100 - r - c;
    }
    freqs[h] = { raise: r, call: c, allIn: a, fold: Math.max(0, 100 - r - c - a) };
  }
  const mode =
    spot.category === "RFI" || spot.category === "VS_LIMP"
      ? "RFI"
      : spot.category === "VS_3BET" || spot.category === "VS_4BET"
      ? "VS_3BET"
      : spot.heroPos === "BB"
      ? "VS_OPEN_BB"
      : "VS_OPEN_IP";
  return {
    ...spot,
    gtoSummary: computeSummary(freqs),
    coachNotes: ["Rango personalizado guardado por ti en este navegador."],
    keyAdjustments: [],
    frequencies: freqs,
    pt4HeroFrequencies: buildHeroDeviation(freqs, mode),
  };
}

/** Convierte las frecuencias actuales a texto, para precargar el editor. */
export function rangeToText(freqs: Frequencies, kind: "raise" | "call" | "allIn"): string {
  return getAll169Hands()
    .filter((h, i, arr) => arr.indexOf(h) === i && freqs[h] && (freqs[h][kind] ?? 0) > 0)
    .map((h) => ((freqs[h][kind] ?? 0) >= 100 ? h : `${h}:${freqs[h][kind]}`))
    .join(",");
}

export const OVERRIDES_KEY = "ist-coach-ranges-v1";
