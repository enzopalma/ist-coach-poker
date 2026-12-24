export type PlayerArchetype =
  | "REG_TAG"
  | "NIT"
  | "REG_LAG"
  | "REC_PASSIVE"
  | "REC_AGRO"
  | "UNKNOWN";

export type PlayerColorTag =
  | "NONE"
  | "FISH"
  | "REG"
  | "NIT"
  | "AGRO"
  | "EXPLOIT"
  | "TOUGH";

export type PlayerNoteCategory =
  | "GENERAL"
  | "PREFLOP"
  | "FLOP"
  | "TURN"
  | "RIVER"
  | "SHOWDOWN";

export type HandSpotType = "SRP" | "3BP" | "ROLL" | "4BP" | "LIMP" | "BWB" | "NONE";

export type HandVerdictTag =
  | "BLUFF"
  | "VALUE"
  | "THIN_VALUE"
  | "CALL_LIGHT"
  | "SLOWPLAY"
  | "OVERFOLD"
  | "DONK"
  | "TRAP"
  | "AGRO";

export type VillainPosition = "UTG" | "MP" | "CO" | "BTN" | "SB" | "BB";

export type StreetName = "PF" | "F" | "T" | "R";
export type HandActor = "H" | "V";
export type StreetActionKind = "X" | "B" | "C" | "R" | "F" | "AI" | "LIMP" | "OR";

export interface StreetActionStep {
  actor: HandActor;
  action: StreetActionKind;
  sizeBb?: number;
}

export interface StreetSequences {
  PF: StreetActionStep[];
  F: StreetActionStep[];
  T: StreetActionStep[];
  R: StreetActionStep[];
}

export interface PlayerNoteEntry {
  id: string;
  createdAt: string;
  category: PlayerNoteCategory;
  text: string;
  spot?: HandSpotType;
  stackBb?: number;
  heroStackBb?: number;
  villainStackBb?: number;
  position?: VillainPosition;
  heroPosition?: VillainPosition;
  otherPlayerName?: string;
  ipOop?: "IP" | "OOP";
  hand?: string;
  heroHand?: string;
  board?: string;
  streets?: StreetSequences;
  preflop?: string;
  flop?: string;
  turn?: string;
  river?: string;
  tag?: HandVerdictTag;
}

export const VILLAIN_POSITIONS: VillainPosition[] = ["UTG", "MP", "CO", "BTN", "SB", "BB"];

const PREFLOP_ORDER: Record<VillainPosition, number> = {
  UTG: 0,
  MP: 1,
  CO: 2,
  BTN: 3,
  SB: 4,
  BB: 5,
};

const POSTFLOP_ORDER: Record<VillainPosition, number> = {
  SB: 0,
  BB: 1,
  UTG: 2,
  MP: 3,
  CO: 4,
  BTN: 5,
};

export function getFirstActorForStreet(
  street: StreetName,
  heroPos: VillainPosition,
  villainPos: VillainPosition
): HandActor {
  const order = street === "PF" ? PREFLOP_ORDER : POSTFLOP_ORDER;
  return order[heroPos] <= order[villainPos] ? "H" : "V";
}

export function formatActionStep(step: StreetActionStep): string {
  const size =
    typeof step.sizeBb === "number" && !Number.isNaN(step.sizeBb) && step.sizeBb > 0
      ? ` ${Number(step.sizeBb.toFixed(1))}bb`
      : "";
  switch (step.action) {
    case "X":
      return `${step.actor} X`;
    case "C":
      return `${step.actor} C`;
    case "F":
      return `${step.actor} F`;
    case "AI":
      return `${step.actor} AI${size}`;
    case "LIMP":
      return `${step.actor} Limp`;
    case "OR":
      return `${step.actor} OR${size}`;
    case "B":
      return `${step.actor} B${size}`;
    case "R":
      return `${step.actor} R${size}`;
  }
}

export function formatStreetSequence(steps: StreetActionStep[]): string {
  return steps.map(formatActionStep).join(" → ");
}

export function formatStreetsSummary(streets?: StreetSequences): string {
  if (!streets) return "";
  const parts: string[] = [];
  (["PF", "F", "T", "R"] as StreetName[]).forEach((st) => {
    const arr = streets[st];
    if (arr && arr.length > 0) {
      parts.push(`${st}: ${formatStreetSequence(arr)}`);
    }
  });
  return parts.join(" | ");
}

export function createEmptyStreets(): StreetSequences {
  return { PF: [], F: [], T: [], R: [] };
}

export const PREFLOP_ACTION_OPTIONS: string[] = [
  "OR",
  "Call",
  "Limp",
  "Limp/Call",
  "Limp/3B",
  "3-Bet",
  "Call 3B",
  "Squeeze",
  "4-Bet",
  "Call 4B",
  "All-in PF",
];

export const FLOP_ACTION_OPTIONS: string[] = [
  "",
  "X",
  "X/C",
  "X/R",
  "X/F",
  "B 33%",
  "B 50%",
  "B 75%",
  "B Pot",
  "OB",
  "Call",
  "Raise",
  "Donk",
  "Fold",
];

export const TURN_ACTION_OPTIONS: string[] = [
  "",
  "X",
  "X/C",
  "X/R",
  "X/F",
  "B 33%",
  "B 50%",
  "B 75%",
  "B Pot",
  "OB",
  "Probe",
  "Delay CB",
  "Call",
  "Raise",
  "Donk",
  "Fold",
];

export const RIVER_ACTION_OPTIONS: string[] = [
  "",
  "X",
  "X/C",
  "X/R",
  "X/F",
  "B 33%",
  "B 50%",
  "B 75%",
  "B Pot",
  "OB",
  "All-in",
  "Call",
  "Raise",
  "Donk",
  "Fold",
];

export function buildStructuredLineText(parts: {
  preflop?: string;
  flop?: string;
  turn?: string;
  river?: string;
}): string {
  const segs: string[] = [];
  if (parts.preflop) segs.push(`PF: ${parts.preflop}`);
  if (parts.flop) segs.push(`F: ${parts.flop}`);
  if (parts.turn) segs.push(`T: ${parts.turn}`);
  if (parts.river) segs.push(`R: ${parts.river}`);
  return segs.join(" → ");
}

export const HAND_SPOT_META: Record<
  HandSpotType,
  { label: string; badgeClass: string }
> = {
  SRP: { label: "SRP", badgeClass: "bg-slate-800 text-slate-200 border-slate-700" },
  "3BP": { label: "3BP", badgeClass: "bg-indigo-500/20 text-indigo-300 border-indigo-500/40" },
  ROLL: { label: "ROLL", badgeClass: "bg-emerald-500/20 text-emerald-300 border-emerald-500/40" },
  "4BP": { label: "4BP", badgeClass: "bg-rose-500/20 text-rose-300 border-rose-500/40" },
  LIMP: { label: "LIMP", badgeClass: "bg-amber-500/20 text-amber-300 border-amber-500/40" },
  BWB: { label: "BvB", badgeClass: "bg-sky-500/20 text-sky-300 border-sky-500/40" },
  NONE: { label: "OTRO", badgeClass: "bg-slate-900 text-slate-400 border-slate-800" },
};

export const HAND_TAG_META: Record<
  HandVerdictTag,
  { label: string; badgeClass: string }
> = {
  BLUFF: { label: "Bluff", badgeClass: "bg-rose-500/15 text-rose-300 border-rose-500/40" },
  VALUE: { label: "Valor", badgeClass: "bg-emerald-500/15 text-emerald-300 border-emerald-500/40" },
  THIN_VALUE: { label: "Valor fino", badgeClass: "bg-teal-500/15 text-teal-300 border-teal-500/40" },
  CALL_LIGHT: { label: "Call light", badgeClass: "bg-sky-500/15 text-sky-300 border-sky-500/40" },
  SLOWPLAY: { label: "Slowplay", badgeClass: "bg-amber-500/15 text-amber-300 border-amber-500/40" },
  OVERFOLD: { label: "Overfold", badgeClass: "bg-slate-800 text-slate-300 border-slate-700" },
  DONK: { label: "Donk", badgeClass: "bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-500/40" },
  TRAP: { label: "Trampa", badgeClass: "bg-purple-500/15 text-purple-300 border-purple-500/40" },
  AGRO: { label: "Agro", badgeClass: "bg-orange-500/15 text-orange-300 border-orange-500/40" },
};

export interface PlayerNoteRecord {
  playerName: string;
  playerNameKey: string;
  colorTag: PlayerColorTag;
  summary: string;
  entries: PlayerNoteEntry[];
  updatedAt: string;
}

export interface PoolPlayerStat {
  playerName: string;
  hands: number;
  vpip: number;
  pfr: number;
  limp: number;
  threeBet: number;
  threeBetOpp: number;
  foldTo3Bet: number;
  foldTo3BetOpp: number;
  coldCall: number;
  steal: number;
  stealOpp: number;
  cbetFlop: number;
  cbetFlopOpp: number;
  cbetTurn: number;
  cbetTurnOpp: number;
  foldToCbetFlop: number;
  foldToCbetFlopOpp: number;
  foldToCbetTurn: number;
  foldToCbetTurnOpp: number;
  donkFlop: number;
  donkFlopOpp: number;
  wtsd: number;
  sawFlopCount: number;
  wsd: number;
  showdownCount: number;
  wwsf: number;
  bb100: number;
  lastPlayedAt: string | null;
  archetype: PlayerArchetype;
  exploits: string[];
}

export interface ArchetypePoolBucket {
  archetype: Exclude<PlayerArchetype, "UNKNOWN">;
  label: string;
  shortDesc: string;
  playersCount: number;
  playersPct: number;
  handsCount: number;
  handsPct: number;
  vpip: number;
  pfr: number;
  limp: number;
  threeBet: number;
  foldTo3Bet: number;
  cbetFlop: number;
  cbetTurn: number;
  foldToCbetFlop: number;
  foldToCbetTurn: number;
  donkFlop: number;
  wtsd: number;
  wsd: number;
  wwsf: number;
}

export interface PoolConclusion {
  id: string;
  category: "PREFLOP" | "POSTFLOP" | "SHOWDOWN" | "POPULATION";
  title: string;
  metricBadge: string;
  insight: string;
  actionable: string;
  tone: "emerald" | "amber" | "sky" | "indigo";
}

export interface PoolAnalysisPayload {
  version: number;
  source: "POSTGRES_LIVE" | "SUPABASE_CLOUD";
  heroName: string;
  databaseName: string;
  minHandsForMda: number;
  totalPlayersInDb: number;
  analyzedPlayersCount: number;
  analyzedHandsCount: number;
  regSharePct: number;
  recSharePct: number;
  overall: {
    vpip: number;
    pfr: number;
    limp: number;
    threeBet: number;
    foldTo3Bet: number;
    cbetFlop: number;
    cbetTurn: number;
    foldToCbetFlop: number;
    foldToCbetTurn: number;
    donkFlop: number;
    wtsd: number;
    wsd: number;
    wwsf: number;
  };
  archetypes: ArchetypePoolBucket[];
  conclusions: PoolConclusion[];
  players: PoolPlayerStat[];
  syncedAt: string;
}

export interface RawPt4PlayerRow {
  player_name: string;
  hands: number | string;
  vpip_cnt: number | string;
  pfr_cnt: number | string;
  limp_cnt: number | string;
  threebet_cnt: number | string;
  threebet_opp: number | string;
  fold_3bet_cnt: number | string;
  fold_3bet_opp: number | string;
  ccall_cnt: number | string;
  steal_cnt: number | string;
  steal_opp: number | string;
  cbet_f_cnt: number | string;
  cbet_f_opp: number | string;
  cbet_t_cnt: number | string;
  cbet_t_opp: number | string;
  fold_cbet_f_cnt: number | string;
  fold_cbet_f_opp: number | string;
  fold_cbet_t_cnt: number | string;
  fold_cbet_t_opp: number | string;
  donk_f_cnt: number | string;
  donk_f_opp: number | string;
  saw_flop_cnt: number | string;
  wtsd_cnt: number | string;
  wsd_cnt: number | string;
  wwsf_cnt: number | string;
  total_bb_won: number | string;
  last_played_at: string | Date | null;
}

export const ARCHETYPE_META: Record<
  PlayerArchetype,
  { label: string; shortDesc: string; badgeClass: string }
> = {
  REG_TAG: {
    label: "Reg TAG",
    shortDesc: "Sólido y selectivo (VPIP 19–27, brecha baja)",
    badgeClass: "bg-sky-500/15 text-sky-300 border-sky-500/35",
  },
  NIT: {
    label: "Nit",
    shortDesc: "Muy cerrado preflop (VPIP < 19)",
    badgeClass: "bg-amber-500/15 text-amber-300 border-amber-500/35",
  },
  REG_LAG: {
    label: "Reg LAG",
    shortDesc: "Agresivo amplio (VPIP 27–35, PFR ≥ 21)",
    badgeClass: "bg-indigo-500/15 text-indigo-300 border-indigo-500/35",
  },
  REC_PASSIVE: {
    label: "Rec Pasivo",
    shortDesc: "Limper / Calling station (brecha alta VPIP–PFR)",
    badgeClass: "bg-emerald-500/15 text-emerald-300 border-emerald-500/35",
  },
  REC_AGRO: {
    label: "Rec Agro",
    shortDesc: "Loose-agresivo / Maniac (VPIP > 35, PFR alto)",
    badgeClass: "bg-rose-500/15 text-rose-300 border-rose-500/35",
  },
  UNKNOWN: {
    label: "Muestra baja",
    shortDesc: "Menos de 30 manos observadas",
    badgeClass: "bg-slate-800 text-slate-400 border-slate-700",
  },
};

export const COLOR_TAG_META: Record<
  PlayerColorTag,
  { label: string; dotClass: string; chipClass: string }
> = {
  NONE: {
    label: "Sin etiqueta",
    dotClass: "bg-slate-600",
    chipClass: "bg-slate-900 text-slate-400 border-slate-800",
  },
  FISH: {
    label: "Recreacional",
    dotClass: "bg-emerald-400",
    chipClass: "bg-emerald-500/15 text-emerald-300 border-emerald-500/40",
  },
  EXPLOIT: {
    label: "Explotable",
    dotClass: "bg-sky-400",
    chipClass: "bg-sky-500/15 text-sky-300 border-sky-500/40",
  },
  NIT: {
    label: "Nit",
    dotClass: "bg-amber-400",
    chipClass: "bg-amber-500/15 text-amber-300 border-amber-500/40",
  },
  REG: {
    label: "Regular",
    dotClass: "bg-indigo-400",
    chipClass: "bg-indigo-500/15 text-indigo-300 border-indigo-500/40",
  },
  AGRO: {
    label: "Agro / Maniac",
    dotClass: "bg-fuchsia-400",
    chipClass: "bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-500/40",
  },
  TOUGH: {
    label: "Reg Duro",
    dotClass: "bg-rose-400",
    chipClass: "bg-rose-500/15 text-rose-300 border-rose-500/40",
  },
};

export function normalizePlayerKey(name: string): string {
  return name.trim().toLowerCase();
}

export function classifyPlayerArchetype(stats: {
  hands: number;
  vpip: number;
  pfr: number;
  limp: number;
}): PlayerArchetype {
  if (stats.hands < 30) return "UNKNOWN";
  const gap = stats.vpip - stats.pfr;

  if (stats.vpip > 35 && stats.pfr >= 21) return "REC_AGRO";
  if ((stats.vpip >= 28 && gap >= 9.5) || (stats.limp >= 12 && stats.pfr < 17)) {
    return "REC_PASSIVE";
  }
  if (stats.vpip < 19 && gap <= 8) return "NIT";
  if (stats.vpip > 27 && stats.vpip <= 35 && stats.pfr >= 20 && gap < 9.5) {
    return "REG_LAG";
  }
  if (gap >= 10) return "REC_PASSIVE";
  if (stats.vpip < 19) return "NIT";
  return "REG_TAG";
}

export function detectPlayerExploits(p: {
  hands: number;
  vpip: number;
  pfr: number;
  limp: number;
  threeBet: number;
  threeBetOpp: number;
  foldTo3Bet: number;
  foldTo3BetOpp: number;
  cbetFlop: number;
  cbetFlopOpp: number;
  cbetTurn: number;
  cbetTurnOpp: number;
  foldToCbetFlop: number;
  foldToCbetFlopOpp: number;
  foldToCbetTurn: number;
  foldToCbetTurnOpp: number;
  donkFlop: number;
  donkFlopOpp: number;
  wtsd: number;
  sawFlopCount: number;
  wsd: number;
  showdownCount: number;
}): string[] {
  const leaks: string[] = [];

  if (p.hands >= 40 && p.limp >= 15) {
    leaks.push(`Limpea mucho (${p.limp}%) → isolar por valor amplio`);
  }
  if (p.foldTo3BetOpp >= 8 && p.foldTo3Bet >= 62) {
    leaks.push(`Over-foldea al 3-bet (${p.foldTo3Bet}%) → 3-bet light rentable`);
  } else if (p.foldTo3BetOpp >= 8 && p.foldTo3Bet <= 35) {
    leaks.push(`Paga casi todo al 3-bet (${p.foldTo3Bet}% fold) → 3-bet lineal por valor`);
  }

  if (p.threeBetOpp >= 25 && p.threeBet <= 4) {
    leaks.push(`3-bet muy tight (${p.threeBet}%) → respetar sus 3-bets`);
  } else if (p.threeBetOpp >= 25 && p.threeBet >= 12) {
    leaks.push(`3-bet muy agresivo (${p.threeBet}%) → 4-bet / defender más`);
  }

  if (p.foldToCbetFlopOpp >= 10 && p.foldToCbetFlop >= 56) {
    leaks.push(`Foldea mucho al C-bet Flop (${p.foldToCbetFlop}%) → c-bet alta frecuencia`);
  } else if (p.foldToCbetFlopOpp >= 10 && p.foldToCbetFlop <= 32) {
    leaks.push(`Estación en flop (solo ${p.foldToCbetFlop}% fold a CB) → menos bluffs, más valor`);
  }

  if (p.cbetFlopOpp >= 12 && p.cbetTurnOpp >= 6 && p.cbetFlop >= 68 && p.cbetTurn <= 40) {
    leaks.push(`C-bet flop alta (${p.cbetFlop}%) y frena turn (${p.cbetTurn}%) → float flop + robar turn`);
  }

  if (p.donkFlopOpp >= 12 && p.donkFlop >= 22) {
    leaks.push(`Donkea mucho en flop (${p.donkFlop}%) → rango débil/medio, atacar con raises`);
  }

  if (p.sawFlopCount >= 25 && p.wtsd >= 33) {
    leaks.push(`WTSD alto (${p.wtsd}%) → paga de más, apostar fino por valor`);
  } else if (p.sawFlopCount >= 25 && p.wtsd <= 22) {
    leaks.push(`WTSD bajo (${p.wtsd}%) → presionar en turn y river`);
  }

  return leaks.slice(0, 4);
}

const pct = (n: number, d: number) => (d > 0 ? Number(((n / d) * 100).toFixed(1)) : 0);

interface RawTotals {
  playersCount: number;
  hands: number;
  vpip: number;
  pfr: number;
  limp: number;
  threeBet: number;
  threeBetOpp: number;
  fold3Bet: number;
  fold3BetOpp: number;
  cbetF: number;
  cbetFOpp: number;
  cbetT: number;
  cbetTOpp: number;
  foldCbetF: number;
  foldCbetFOpp: number;
  foldCbetT: number;
  foldCbetTOpp: number;
  donkF: number;
  donkFOpp: number;
  sawFlop: number;
  wtsd: number;
  wsd: number;
  wwsf: number;
}

function emptyTotals(): RawTotals {
  return {
    playersCount: 0,
    hands: 0,
    vpip: 0,
    pfr: 0,
    limp: 0,
    threeBet: 0,
    threeBetOpp: 0,
    fold3Bet: 0,
    fold3BetOpp: 0,
    cbetF: 0,
    cbetFOpp: 0,
    cbetT: 0,
    cbetTOpp: 0,
    foldCbetF: 0,
    foldCbetFOpp: 0,
    foldCbetT: 0,
    foldCbetTOpp: 0,
    donkF: 0,
    donkFOpp: 0,
    sawFlop: 0,
    wtsd: 0,
    wsd: 0,
    wwsf: 0,
  };
}

function addRowToTotals(t: RawTotals, r: RawPt4PlayerRow) {
  t.playersCount += 1;
  t.hands += Number(r.hands || 0);
  t.vpip += Number(r.vpip_cnt || 0);
  t.pfr += Number(r.pfr_cnt || 0);
  t.limp += Number(r.limp_cnt || 0);
  t.threeBet += Number(r.threebet_cnt || 0);
  t.threeBetOpp += Number(r.threebet_opp || 0);
  t.fold3Bet += Number(r.fold_3bet_cnt || 0);
  t.fold3BetOpp += Number(r.fold_3bet_opp || 0);
  t.cbetF += Number(r.cbet_f_cnt || 0);
  t.cbetFOpp += Number(r.cbet_f_opp || 0);
  t.cbetT += Number(r.cbet_t_cnt || 0);
  t.cbetTOpp += Number(r.cbet_t_opp || 0);
  t.foldCbetF += Number(r.fold_cbet_f_cnt || 0);
  t.foldCbetFOpp += Number(r.fold_cbet_f_opp || 0);
  t.foldCbetT += Number(r.fold_cbet_t_cnt || 0);
  t.foldCbetTOpp += Number(r.fold_cbet_t_opp || 0);
  t.donkF += Number(r.donk_f_cnt || 0);
  t.donkFOpp += Number(r.donk_f_opp || 0);
  t.sawFlop += Number(r.saw_flop_cnt || 0);
  t.wtsd += Number(r.wtsd_cnt || 0);
  t.wsd += Number(r.wsd_cnt || 0);
  t.wwsf += Number(r.wwsf_cnt || 0);
}

function buildConclusions(
  overall: PoolAnalysisPayload["overall"],
  archetypes: ArchetypePoolBucket[],
  regSharePct: number,
  recSharePct: number
): PoolConclusion[] {
  const byType = new Map(archetypes.map((a) => [a.archetype, a]));
  const tag = byType.get("REG_TAG");
  const nit = byType.get("NIT");
  const recPass = byType.get("REC_PASSIVE");
  const recAgro = byType.get("REC_AGRO");

  const list: PoolConclusion[] = [];

  list.push({
    id: "pool-composition",
    category: "POPULATION",
    title: "Composición real de tus mesas",
    metricBadge: `${regSharePct}% Regs · ${recSharePct}% Recs`,
    insight:
      recSharePct >= 38
        ? `Tu pool tiene una proporción alta de recreacionales (${recSharePct}% de jugadores con muestra). El grueso de tu winrate viene de maximizar pozos contra Recs.`
        : `Tu pool tiene mayoría de regulares (${regSharePct}%). La selección de mesa y explotar los desvíos de los TAG/Nits marcan la diferencia.`,
    actionable:
      recPass
        ? `Los Recs Pasivos representan ${recPass.playersPct}% del pool con Limp ${recPass.limp}% y brecha VPIP–PFR de ${(recPass.vpip - recPass.pfr).toFixed(1)} pts.`
        : "Mantené disciplina de selección de mesa buscando al menos 1 recreacional con posición.",
    tone: recSharePct >= 38 ? "emerald" : "indigo",
  });

  if (tag || nit) {
    const refReg = tag ?? nit!;
    const f3b = refReg.foldTo3Bet;
    list.push({
      id: "pool-3bet",
      category: "PREFLOP",
      title: f3b >= 56 ? "Los Regs del pool over-foldean al 3-Bet" : "Defensa del pool frente al 3-Bet",
      metricBadge: `Fold 3B Regs: ${f3b}%${nit ? ` · Nits: ${nit.foldTo3Bet}%` : ""}`,
      insight:
        f3b >= 56
          ? `Los ${refReg.label} foldean ${f3b}% frente al 3-bet (por encima del equilibrio ~50–55%), mientras que su 3-bet propio es ${refReg.threeBet}%.`
          : `Los ${refReg.label} defienden activamente el 3-bet (fold ${f3b}%) y 3-betean ${refReg.threeBet}%.`,
      actionable:
        f3b >= 56
          ? "Ampliá tus 3-bets light con blockers (Axs, Kxs, conectores) en IP vs CO/BTN y vs Nits."
          : "Mantené rangos de 3-bet más lineales por valor y priorizá jugabilidad postflop.",
      tone: f3b >= 56 ? "emerald" : "sky",
    });
  }

  const cbetDrop = Number((overall.cbetFlop - overall.cbetTurn).toFixed(1));
  list.push({
    id: "pool-cbet-turn",
    category: "POSTFLOP",
    title:
      cbetDrop >= 18
        ? "Fuerte freno en Turn tras C-Bet Flop"
        : "Frecuencia de C-Bet y defensa postflop",
    metricBadge: `CB Flop ${overall.cbetFlop}% → Turn ${overall.cbetTurn}%`,
    insight: `El pool c-betea ${overall.cbetFlop}% en flop pero cae a ${overall.cbetTurn}% en turn (caída de ${cbetDrop} pts). Además el fold a C-Bet Flop global es ${overall.foldToCbetFlop}%${
      recPass ? ` (Recs Pasivos: ${recPass.foldToCbetFlop}%)` : ""
    }.`,
    actionable:
      cbetDrop >= 18
        ? "Flotá un poco más amplio en flop IP contra regs que abusan de CB flop y atacá con probe/stab cuando checkean turn."
        : "Ajustá tu frecuencia de c-bet según rival: alta contra regs/nits que over-foldean, selectiva por valor contra estaciones.",
    tone: "amber",
  });

  if (recPass) {
    list.push({
      id: "pool-showdown",
      category: "SHOWDOWN",
      title: "Comportamiento al Showdown (Recs vs Regs)",
      metricBadge: `WTSD Rec: ${recPass.wtsd}% · W$SD: ${recPass.wsd}%`,
      insight: `Los Recs Pasivos llegan al showdown ${recPass.wtsd}% de las veces ganando solo ${recPass.wsd}%${
        tag ? ` (vs Regs TAG: WTSD ${tag.wtsd}% · W$SD ${tag.wsd}%)` : ""
      }.${recAgro ? ` Los Recs Agro suben a WTSD ${recAgro.wtsd}% con Donk Flop ${recAgro.donkFlop}%.` : ""}`,
      actionable:
        recPass.wtsd >= 30
          ? "Contra Recs Pasivos: eliminá bluffs puros sin equity en river y apostá por valor mucho más fino (top pairs medios / 2nd pair fuertes)."
          : "Respetá la resistencia en river y elegí bien tus combos de bluff con blockers clave.",
      tone: "sky",
    });
  }

  return list;
}

export function buildPoolAnalysisPayload(
  rows: RawPt4PlayerRow[],
  options: {
    source: "POSTGRES_LIVE" | "SUPABASE_CLOUD";
    heroName: string;
    databaseName: string;
    totalPlayersInDb: number;
    minHandsForMda?: number;
    maxPlayers?: number;
  }
): PoolAnalysisPayload {
  const minHandsForMda = options.minHandsForMda ?? 50;
  const maxPlayers = options.maxPlayers ?? 800;

  const overallTotals = emptyTotals();
  const archetypeOrder: Array<Exclude<PlayerArchetype, "UNKNOWN">> = [
    "REG_TAG",
    "NIT",
    "REG_LAG",
    "REC_PASSIVE",
    "REC_AGRO",
  ];
  const bucketTotals = new Map<Exclude<PlayerArchetype, "UNKNOWN">, RawTotals>(
    archetypeOrder.map((a) => [a, emptyTotals()])
  );

  const players: PoolPlayerStat[] = [];

  for (const r of rows) {
    const hands = Number(r.hands || 0);
    if (hands <= 0) continue;

    const vpip = pct(Number(r.vpip_cnt || 0), hands);
    const pfr = pct(Number(r.pfr_cnt || 0), hands);
    const limp = pct(Number(r.limp_cnt || 0), hands);
    const threeBetOpp = Number(r.threebet_opp || 0);
    const threeBet = pct(Number(r.threebet_cnt || 0), threeBetOpp);
    const foldTo3BetOpp = Number(r.fold_3bet_opp || 0);
    const foldTo3Bet = pct(Number(r.fold_3bet_cnt || 0), foldTo3BetOpp);
    const coldCall = pct(Number(r.ccall_cnt || 0), hands);
    const stealOpp = Number(r.steal_opp || 0);
    const steal = pct(Number(r.steal_cnt || 0), stealOpp);
    const cbetFlopOpp = Number(r.cbet_f_opp || 0);
    const cbetFlop = pct(Number(r.cbet_f_cnt || 0), cbetFlopOpp);
    const cbetTurnOpp = Number(r.cbet_t_opp || 0);
    const cbetTurn = pct(Number(r.cbet_t_cnt || 0), cbetTurnOpp);
    const foldToCbetFlopOpp = Number(r.fold_cbet_f_opp || 0);
    const foldToCbetFlop = pct(Number(r.fold_cbet_f_cnt || 0), foldToCbetFlopOpp);
    const foldToCbetTurnOpp = Number(r.fold_cbet_t_opp || 0);
    const foldToCbetTurn = pct(Number(r.fold_cbet_t_cnt || 0), foldToCbetTurnOpp);
    const donkFlopOpp = Number(r.donk_f_opp || 0);
    const donkFlop = pct(Number(r.donk_f_cnt || 0), donkFlopOpp);
    const sawFlopCount = Number(r.saw_flop_cnt || 0);
    const showdownCount = Number(r.wtsd_cnt || 0);
    const wtsd = pct(showdownCount, sawFlopCount);
    const wsd = pct(Number(r.wsd_cnt || 0), showdownCount);
    const wwsf = pct(Number(r.wwsf_cnt || 0), sawFlopCount);
    const bb100 = Number(((Number(r.total_bb_won || 0) / hands) * 100).toFixed(1));

    const archetype = classifyPlayerArchetype({ hands, vpip, pfr, limp });

    if (hands >= minHandsForMda && archetype !== "UNKNOWN") {
      addRowToTotals(overallTotals, r);
      const bt = bucketTotals.get(archetype);
      if (bt) addRowToTotals(bt, r);
    }

    const exploits = detectPlayerExploits({
      hands,
      vpip,
      pfr,
      limp,
      threeBet,
      threeBetOpp,
      foldTo3Bet,
      foldTo3BetOpp,
      cbetFlop,
      cbetFlopOpp,
      cbetTurn,
      cbetTurnOpp,
      foldToCbetFlop,
      foldToCbetFlopOpp,
      foldToCbetTurn,
      foldToCbetTurnOpp,
      donkFlop,
      donkFlopOpp,
      wtsd,
      sawFlopCount,
      wsd,
      showdownCount,
    });

    players.push({
      playerName: r.player_name,
      hands,
      vpip,
      pfr,
      limp,
      threeBet,
      threeBetOpp,
      foldTo3Bet,
      foldTo3BetOpp,
      coldCall,
      steal,
      stealOpp,
      cbetFlop,
      cbetFlopOpp,
      cbetTurn,
      cbetTurnOpp,
      foldToCbetFlop,
      foldToCbetFlopOpp,
      foldToCbetTurn,
      foldToCbetTurnOpp,
      donkFlop,
      donkFlopOpp,
      wtsd,
      sawFlopCount,
      wsd,
      showdownCount,
      wwsf,
      bb100,
      lastPlayedAt: r.last_played_at ? new Date(r.last_played_at).toISOString() : null,
      archetype,
      exploits,
    });
  }

  players.sort((a, b) => b.hands - a.hands);

  const overall = {
    vpip: pct(overallTotals.vpip, overallTotals.hands),
    pfr: pct(overallTotals.pfr, overallTotals.hands),
    limp: pct(overallTotals.limp, overallTotals.hands),
    threeBet: pct(overallTotals.threeBet, overallTotals.threeBetOpp),
    foldTo3Bet: pct(overallTotals.fold3Bet, overallTotals.fold3BetOpp),
    cbetFlop: pct(overallTotals.cbetF, overallTotals.cbetFOpp),
    cbetTurn: pct(overallTotals.cbetT, overallTotals.cbetTOpp),
    foldToCbetFlop: pct(overallTotals.foldCbetF, overallTotals.foldCbetFOpp),
    foldToCbetTurn: pct(overallTotals.foldCbetT, overallTotals.foldCbetTOpp),
    donkFlop: pct(overallTotals.donkF, overallTotals.donkFOpp),
    wtsd: pct(overallTotals.wtsd, overallTotals.sawFlop),
    wsd: pct(overallTotals.wsd, overallTotals.wtsd),
    wwsf: pct(overallTotals.wwsf, overallTotals.sawFlop),
  };

  const archetypes: ArchetypePoolBucket[] = archetypeOrder
    .map((arch) => {
      const t = bucketTotals.get(arch)!;
      const meta = ARCHETYPE_META[arch];
      return {
        archetype: arch,
        label: meta.label,
        shortDesc: meta.shortDesc,
        playersCount: t.playersCount,
        playersPct: pct(t.playersCount, overallTotals.playersCount),
        handsCount: t.hands,
        handsPct: pct(t.hands, overallTotals.hands),
        vpip: pct(t.vpip, t.hands),
        pfr: pct(t.pfr, t.hands),
        limp: pct(t.limp, t.hands),
        threeBet: pct(t.threeBet, t.threeBetOpp),
        foldTo3Bet: pct(t.fold3Bet, t.fold3BetOpp),
        cbetFlop: pct(t.cbetF, t.cbetFOpp),
        cbetTurn: pct(t.cbetT, t.cbetTOpp),
        foldToCbetFlop: pct(t.foldCbetF, t.foldCbetFOpp),
        foldToCbetTurn: pct(t.foldCbetT, t.foldCbetTOpp),
        donkFlop: pct(t.donkF, t.donkFOpp),
        wtsd: pct(t.wtsd, t.sawFlop),
        wsd: pct(t.wsd, t.wtsd),
        wwsf: pct(t.wwsf, t.sawFlop),
      };
    })
    .filter((b) => b.playersCount > 0);

  const regCount =
    (bucketTotals.get("REG_TAG")?.playersCount ?? 0) +
    (bucketTotals.get("NIT")?.playersCount ?? 0) +
    (bucketTotals.get("REG_LAG")?.playersCount ?? 0);
  const recCount =
    (bucketTotals.get("REC_PASSIVE")?.playersCount ?? 0) +
    (bucketTotals.get("REC_AGRO")?.playersCount ?? 0);

  const regSharePct = pct(regCount, overallTotals.playersCount);
  const recSharePct = pct(recCount, overallTotals.playersCount);

  const conclusions = buildConclusions(overall, archetypes, regSharePct, recSharePct);

  return {
    version: 1,
    source: options.source,
    heroName: options.heroName,
    databaseName: options.databaseName,
    minHandsForMda,
    totalPlayersInDb: options.totalPlayersInDb,
    analyzedPlayersCount: overallTotals.playersCount,
    analyzedHandsCount: overallTotals.hands,
    regSharePct,
    recSharePct,
    overall,
    archetypes,
    conclusions,
    players: players.slice(0, maxPlayers),
    syncedAt: new Date().toISOString(),
  };
}
