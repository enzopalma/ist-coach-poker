import {
  type HandSpotType,
  type StreetActionStep,
  type StreetSequences,
  type VillainPosition,
  createEmptyStreets,
  formatStreetsSummary,
} from "@/lib/poolAnalytics";

export interface ParsedPt4Seat {
  seatNumber: number;
  playerName: string;
  stackUsd: number;
  stackBb: number;
  position: VillainPosition;
  shownCards?: string;
}

export interface ParsedPt4HandCandidate {
  targetVillainName: string;
  otherPlayerName: string;
  otherIsHero: boolean;
  spot: HandSpotType;
  heroPosition: VillainPosition; // Posición del "otro" jugador (Hero o 2do rival)
  heroStackBb: number;
  villainPosition: VillainPosition;
  villainStackBb: number;
  board: string;
  heroHand?: string;
  villainHand?: string;
  streets: StreetSequences;
  summaryText: string;
}

export interface ParsedPt4HandResult {
  ok: true;
  handId: string | null;
  bigBlindUsd: number;
  stakeLabel: string;
  heroName: string | null;
  board: string;
  seats: ParsedPt4Seat[];
  /** Jugadores que efectivamente disputaron el pozo (no foldearon sin invertir preflop) */
  involvedPlayers: string[];
  /** Candidato recomendado por defecto (villano principal) */
  defaultVillainName: string;
  /** Genera el payload exacto del ticker eligiendo qué jugador es el Villano objetivo */
  buildForVillain: (villainName: string) => ParsedPt4HandCandidate | null;
}

export interface ParsedPt4HandError {
  ok: false;
  error: string;
}

function parseMoney(raw: string): number {
  const cleaned = raw.replace(/[^0-9.,]/g, "").replace(",", ".");
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

function toBb(amountUsd: number, bbUsd: number): number {
  if (bbUsd <= 0) return 0;
  return Number((amountUsd / bbUsd).toFixed(1));
}

function assignPositions(
  seats: Array<{ seatNumber: number; playerName: string; stackUsd: number }>,
  buttonSeat: number | null,
  sbPlayer: string | null,
  bbPlayer: string | null
): Map<string, VillainPosition> {
  const result = new Map<string, VillainPosition>();
  if (seats.length === 0) return result;

  const sorted = [...seats].sort((a, b) => a.seatNumber - b.seatNumber);
  let btnIdx = buttonSeat !== null ? sorted.findIndex((s) => s.seatNumber === buttonSeat) : -1;

  // Fallback si el asiento del botón está vacío o no apareció
  if (btnIdx === -1 && sbPlayer) {
    const sbIdx = sorted.findIndex((s) => s.playerName === sbPlayer);
    if (sbIdx !== -1) {
      btnIdx = (sbIdx - 1 + sorted.length) % sorted.length;
    }
  }
  if (btnIdx === -1) btnIdx = 0;

  // Orden en sentido horario comenzando por BTN
  const ordered: typeof sorted = [];
  for (let i = 0; i < sorted.length; i++) {
    ordered.push(sorted[(btnIdx + i) % sorted.length]);
  }

  const n = ordered.length;
  let labels: VillainPosition[];
  if (n === 2) {
    labels = ["BTN", "BB"];
  } else if (n === 3) {
    labels = ["BTN", "SB", "BB"];
  } else if (n === 4) {
    labels = ["BTN", "SB", "BB", "CO"];
  } else if (n === 5) {
    labels = ["BTN", "SB", "BB", "MP", "CO"];
  } else if (n === 6) {
    labels = ["BTN", "SB", "BB", "UTG", "MP", "CO"];
  } else {
    // 7-9 max: mapear posiciones tempranas a UTG/MP y las últimas a CO/BTN
    labels = ["BTN", "SB", "BB"];
    const middleCount = n - 3;
    for (let i = 0; i < middleCount; i++) {
      if (i === middleCount - 1) labels.push("CO");
      else if (i >= middleCount - 2) labels.push("MP");
      else labels.push("UTG");
    }
  }

  ordered.forEach((s, i) => {
    result.set(s.playerName, labels[i] || "MP");
  });

  // Asegurar SB/BB exactos si se detectaron posts explícitos (y no es HU)
  if (n >= 3) {
    if (sbPlayer && result.has(sbPlayer)) result.set(sbPlayer, "SB");
    if (bbPlayer && result.has(bbPlayer)) result.set(bbPlayer, "BB");
  }

  return result;
}

interface RawStreetAction {
  street: "PF" | "F" | "T" | "R";
  playerName: string;
  kind: "FOLD" | "CHECK" | "CALL" | "BET" | "RAISE";
  amountUsd?: number;
  toUsd?: number;
  isAllIn: boolean;
}

export function parsePt4HandText(
  rawText: string,
  preferredVillainName?: string
): ParsedPt4HandResult | ParsedPt4HandError {
  const lines = rawText
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 4) {
    return {
      ok: false,
      error: "El texto es demasiado corto. Pegá la mano completa copiada desde PokerTracker 4.",
    };
  }

  // 1. Header: Hand ID y blinds ($0.05/$0.10 USD)
  let handId: string | null = null;
  let bigBlindUsd = 0;
  let stakeLabel = "";

  for (const line of lines.slice(0, 4)) {
    const idMatch = line.match(/Hand\s+#([A-Za-z0-9_-]+)/i);
    if (idMatch) handId = idMatch[1];

    const blindMatch = line.match(/\(\s*[$€£]?([0-9.,]+)\s*\/\s*[$€£]?([0-9.,]+)[^)]*\)/);
    if (blindMatch) {
      const sb = parseMoney(blindMatch[1]);
      const bb = parseMoney(blindMatch[2]);
      if (bb > 0) {
        bigBlindUsd = bb;
        stakeLabel = `$${sb}/$${bb}`;
      }
    }
  }

  // 2. Button seat
  let buttonSeat: number | null = null;
  for (const line of lines.slice(0, 6)) {
    const btnMatch = line.match(/Seat\s+#(\d+)\s+is\s+the\s+button/i);
    if (btnMatch) {
      buttonSeat = Number(btnMatch[1]);
      break;
    }
  }

  // 3. Seats, posts, hero, actions, boards, showdowns
  const rawSeats: Array<{ seatNumber: number; playerName: string; stackUsd: number }> = [];
  const seatNameSet = new Set<string>();
  let sbPlayer: string | null = null;
  let bbPlayer: string | null = null;
  let heroName: string | null = null;
  const shownCardsByPlayer = new Map<string, string>();

  let currentStreet: "SETUP" | "PF" | "F" | "T" | "R" | "SUMMARY" = "SETUP";
  const rawActions: RawStreetAction[] = [];
  const flopCards: string[] = [];
  let turnCard = "";
  let riverCard = "";
  let summaryBoard = "";

  for (const line of lines) {
    if (line.startsWith("*** HOLE CARDS ***")) {
      currentStreet = "PF";
      continue;
    }
    if (line.startsWith("*** FLOP ***")) {
      currentStreet = "F";
      const m = line.match(/\[([^\]]+)\]/);
      if (m) flopCards.push(...m[1].trim().split(/\s+/));
      continue;
    }
    if (line.startsWith("*** TURN ***")) {
      currentStreet = "T";
      const brackets = [...line.matchAll(/\[([^\]]+)\]/g)];
      if (brackets.length >= 2) {
        turnCard = brackets[1][1].trim();
      } else if (brackets.length === 1) {
        turnCard = brackets[0][1].trim();
      }
      continue;
    }
    if (line.startsWith("*** RIVER ***")) {
      currentStreet = "R";
      const brackets = [...line.matchAll(/\[([^\]]+)\]/g)];
      if (brackets.length >= 2) {
        riverCard = brackets[1][1].trim();
      } else if (brackets.length === 1) {
        riverCard = brackets[0][1].trim();
      }
      continue;
    }
    if (line.startsWith("*** SHOW DOWN ***") || line.startsWith("*** SHOWDOWN ***")) {
      continue;
    }
    if (line.startsWith("*** SUMMARY ***")) {
      currentStreet = "SUMMARY";
      continue;
    }

    if (currentStreet === "SETUP") {
      const seatMatch = line.match(
        /^Seat\s+(\d+):\s+(.+?)\s+\([$€£]?([0-9.,]+)\s+in\s+chips\)/i
      );
      if (seatMatch) {
        const name = seatMatch[2].trim();
        rawSeats.push({
          seatNumber: Number(seatMatch[1]),
          playerName: name,
          stackUsd: parseMoney(seatMatch[3]),
        });
        seatNameSet.add(name);
        continue;
      }

      const sbMatch = line.match(/^(.+?):\s+posts\s+small\s+blind\s+[$€£]?([0-9.,]+)/i);
      if (sbMatch) {
        sbPlayer = sbMatch[1].trim();
        continue;
      }
      const bbMatch = line.match(/^(.+?):\s+posts\s+big\s+blind\s+[$€£]?([0-9.,]+)/i);
      if (bbMatch) {
        bbPlayer = bbMatch[1].trim();
        if (bigBlindUsd <= 0) {
          bigBlindUsd = parseMoney(bbMatch[2]);
        }
        continue;
      }
      continue;
    }

    if (currentStreet === "SUMMARY") {
      const boardMatch = line.match(/^Board\s+\[([^\]]+)\]/i);
      if (boardMatch) {
        summaryBoard = boardMatch[1].trim();
        continue;
      }
      const showedMatch = line.match(
        /^Seat\s+\d+:\s+(.+?)\s+(?:\([^)]+\)\s+)?(?:showed|mucked)\s+\[([^\]]+)\]/i
      );
      if (showedMatch) {
        const pName = showedMatch[1].trim();
        const cards = showedMatch[2].trim().replace(/\s+/g, "");
        if (seatNameSet.has(pName)) {
          shownCardsByPlayer.set(pName, cards);
        }
      }
      continue;
    }

    // Inside PF / F / T / R
    const dealtMatch = line.match(/^Dealt\s+to\s+(.+?)\s+\[([^\]]+)\]/i);
    if (dealtMatch) {
      heroName = dealtMatch[1].trim();
      shownCardsByPlayer.set(heroName, dealtMatch[2].trim().replace(/\s+/g, ""));
      continue;
    }

    // Showdown cards line: "Player: shows [Ah Kh] (...)"
    const showsMatch = line.match(/^(.+?):\s+(?:shows|mucks)\s+\[([^\]]+)\]/i);
    if (showsMatch) {
      const pName = showsMatch[1].trim();
      if (seatNameSet.has(pName)) {
        shownCardsByPlayer.set(pName, showsMatch[2].trim().replace(/\s+/g, ""));
      }
      continue;
    }

    // Actions: "Player: folds / checks / calls $X / bets $X / raises $X to $Y"
    const colonIdx = line.indexOf(":");
    if (colonIdx <= 0) continue;
    const actorName = line.slice(0, colonIdx).trim();
    if (!seatNameSet.has(actorName)) continue;

    const rest = line.slice(colonIdx + 1).trim();
    const isAllIn = /all-in/i.test(rest);

    if (/^folds/i.test(rest)) {
      rawActions.push({ street: currentStreet, playerName: actorName, kind: "FOLD", isAllIn });
    } else if (/^checks/i.test(rest)) {
      rawActions.push({ street: currentStreet, playerName: actorName, kind: "CHECK", isAllIn });
    } else if (/^calls/i.test(rest)) {
      const m = rest.match(/^calls\s+[$€£]?([0-9.,]+)/i);
      rawActions.push({
        street: currentStreet,
        playerName: actorName,
        kind: "CALL",
        amountUsd: m ? parseMoney(m[1]) : undefined,
        isAllIn,
      });
    } else if (/^bets/i.test(rest)) {
      const m = rest.match(/^bets\s+[$€£]?([0-9.,]+)/i);
      rawActions.push({
        street: currentStreet,
        playerName: actorName,
        kind: "BET",
        amountUsd: m ? parseMoney(m[1]) : undefined,
        isAllIn,
      });
    } else if (/^raises/i.test(rest)) {
      const toMatch = rest.match(/to\s+[$€£]?([0-9.,]+)/i);
      const amtMatch = rest.match(/^raises\s+[$€£]?([0-9.,]+)/i);
      rawActions.push({
        street: currentStreet,
        playerName: actorName,
        kind: "RAISE",
        amountUsd: amtMatch ? parseMoney(amtMatch[1]) : undefined,
        toUsd: toMatch ? parseMoney(toMatch[1]) : undefined,
        isAllIn,
      });
    }
  }

  if (rawSeats.length < 2) {
    return {
      ok: false,
      error: "No se pudieron detectar los asientos/jugadores en el texto de la mano.",
    };
  }

  if (bigBlindUsd <= 0) {
    bigBlindUsd = 0.1;
  }

  const posMap = assignPositions(rawSeats, buttonSeat, sbPlayer, bbPlayer);
  const seats: ParsedPt4Seat[] = rawSeats.map((s) => ({
    seatNumber: s.seatNumber,
    playerName: s.playerName,
    stackUsd: s.stackUsd,
    stackBb: toBb(s.stackUsd, bigBlindUsd),
    position: posMap.get(s.playerName) || "MP",
    shownCards: shownCardsByPlayer.get(s.playerName),
  }));

  const seatByName = new Map(seats.map((s) => [s.playerName, s]));

  // Board consolidado (preferir SUMMARY, si no construir de flop+turn+river)
  const assembledBoard = [
    ...flopCards,
    ...(turnCard ? [turnCard] : []),
    ...(riverCard ? [riverCard] : []),
  ]
    .join(" ")
    .trim();
  const board = (summaryBoard || assembledBoard).replace(/\s+/g, " ").trim();

  // Detectar jugadores realmente involucrados en el pozo (no foldearon gratis PF)
  const postflopActors = new Set<string>();
  const pfInvested = new Set<string>();
  const actionScore = new Map<string, number>();

  for (const a of rawActions) {
    if (a.street !== "PF") {
      postflopActors.add(a.playerName);
      actionScore.set(a.playerName, (actionScore.get(a.playerName) || 0) + 5);
    } else if (a.kind !== "FOLD") {
      pfInvested.add(a.playerName);
      actionScore.set(
        a.playerName,
        (actionScore.get(a.playerName) || 0) + (a.kind === "RAISE" ? 3 : 2)
      );
    }
  }

  const involvedSet = postflopActors.size >= 2 ? postflopActors : pfInvested;
  const involvedPlayers = Array.from(involvedSet).sort(
    (a, b) => (actionScore.get(b) || 0) - (actionScore.get(a) || 0)
  );

  if (involvedPlayers.length < 2) {
    // Fallback: cualquier jugador con acciones o posts
    for (const s of seats) {
      if (!involvedPlayers.includes(s.playerName)) involvedPlayers.push(s.playerName);
      if (involvedPlayers.length >= 2) break;
    }
  }

  // Determinar Spot global de la mano
  const pfActions = rawActions.filter((a) => a.street === "PF");
  let pfRaiseCount = 0;
  let hadLimpBeforeRaise = false;
  for (const a of pfActions) {
    if (a.kind === "CALL" && pfRaiseCount === 0) {
      hadLimpBeforeRaise = true;
    }
    if (a.kind === "RAISE") {
      pfRaiseCount += 1;
    }
  }

  const computeSpot = (p1Pos: VillainPosition, p2Pos: VillainPosition): HandSpotType => {
    const isBvb =
      (p1Pos === "SB" && p2Pos === "BB") || (p1Pos === "BB" && p2Pos === "SB");
    if (pfRaiseCount >= 3) return "4BP";
    if (pfRaiseCount === 2) return "3BP";
    if (pfRaiseCount === 1) {
      if (hadLimpBeforeRaise) return "ROLL";
      if (isBvb) return "BWB";
      return "SRP";
    }
    return isBvb ? "BWB" : "LIMP";
  };

  // Elegir villano por defecto
  const prefKey = preferredVillainName?.trim().toLowerCase() || "";
  const matchedPreferred = prefKey
    ? involvedPlayers.find((n) => n.toLowerCase() === prefKey) ||
      seats.find((s) => s.playerName.toLowerCase() === prefKey)?.playerName
    : undefined;

  const nonHeroInvolved = involvedPlayers.filter(
    (n) => !heroName || n.toLowerCase() !== heroName.toLowerCase()
  );
  const defaultVillainName =
    matchedPreferred || nonHeroInvolved[0] || involvedPlayers[0] || seats[0].playerName;

  function buildForVillain(targetVillainName: string): ParsedPt4HandCandidate | null {
    const villainSeat = seatByName.get(targetVillainName);
    if (!villainSeat) return null;

    // Elegir el "otro" jugador principal del pozo:
    // 1. Si Hero participó en el pozo y no es el villano elegido -> Hero
    // 2. Si no -> el otro jugador involucrado con mayor actividad
    let otherName: string | undefined;
    if (
      heroName &&
      heroName !== targetVillainName &&
      involvedPlayers.includes(heroName)
    ) {
      otherName = heroName;
    } else {
      otherName = involvedPlayers.find((n) => n !== targetVillainName);
    }
    if (!otherName) {
      otherName = seats.find((s) => s.playerName !== targetVillainName)?.playerName;
    }
    if (!otherName) return null;

    const otherSeat = seatByName.get(otherName)!;
    const otherIsHero =
      Boolean(heroName) && otherName.toLowerCase() === heroName!.toLowerCase();

    const streets = createEmptyStreets();
    let seenPfRaise = false;

    for (const a of rawActions) {
      const isVillain = a.playerName === targetVillainName;
      const isOther = a.playerName === otherName;

      // Trackear si alguien (aunque sea otro) ya abrió PF para distinguir Limp vs Call y OR vs Raise
      if (a.street === "PF" && a.kind === "RAISE" && !isVillain && !isOther) {
        seenPfRaise = true;
        continue;
      }

      if (!isVillain && !isOther) continue;

      const actor: "H" | "V" = isVillain ? "V" : "H";
      let step: StreetActionStep;

      if (a.street === "PF") {
        if (a.kind === "FOLD") {
          step = { actor, action: "F" };
        } else if (a.kind === "CHECK") {
          step = { actor, action: "X" };
        } else if (a.kind === "CALL") {
          if (a.isAllIn) {
            step = { actor, action: "AI", sizeBb: a.amountUsd ? toBb(a.amountUsd, bigBlindUsd) : undefined };
          } else {
            step = { actor, action: seenPfRaise ? "C" : "LIMP" };
          }
        } else {
          // RAISE / BET preflop
          const sizeBb = toBb(a.toUsd ?? a.amountUsd ?? 0, bigBlindUsd);
          if (a.isAllIn) {
            step = { actor, action: "AI", ...(sizeBb > 0 ? { sizeBb } : {}) };
          } else if (!seenPfRaise) {
            step = { actor, action: "OR", ...(sizeBb > 0 ? { sizeBb } : {}) };
          } else {
            step = { actor, action: "R", ...(sizeBb > 0 ? { sizeBb } : {}) };
          }
          seenPfRaise = true;
        }
      } else {
        if (a.kind === "FOLD") {
          step = { actor, action: "F" };
        } else if (a.kind === "CHECK") {
          step = { actor, action: "X" };
        } else if (a.kind === "CALL") {
          step = { actor, action: "C" };
        } else if (a.kind === "BET") {
          const sizeBb = toBb(a.amountUsd ?? 0, bigBlindUsd);
          step = {
            actor,
            action: a.isAllIn ? "AI" : "B",
            ...(sizeBb > 0 ? { sizeBb } : {}),
          };
        } else {
          const sizeBb = toBb(a.toUsd ?? a.amountUsd ?? 0, bigBlindUsd);
          step = {
            actor,
            action: a.isAllIn ? "AI" : "R",
            ...(sizeBb > 0 ? { sizeBb } : {}),
          };
        }
      }

      streets[a.street].push(step);
    }

    const spot = computeSpot(otherSeat.position, villainSeat.position);
    const summaryText =
      formatStreetsSummary(streets) || (board ? `Board ${board}` : "Mano importada PT4");

    // Solo usar villainHand si mostró cartas (y no es la mano de Hero cuando elegimos otro)
    const villainHand =
      villainSeat.shownCards && villainSeat.playerName !== heroName
        ? villainSeat.shownCards
        : undefined;
    const heroHand = otherSeat.shownCards || undefined;

    return {
      targetVillainName,
      otherPlayerName: otherName,
      otherIsHero,
      spot,
      heroPosition: otherSeat.position,
      heroStackBb: otherSeat.stackBb,
      villainPosition: villainSeat.position,
      villainStackBb: villainSeat.stackBb,
      board,
      heroHand,
      villainHand,
      streets,
      summaryText,
    };
  }

  return {
    ok: true,
    handId,
    bigBlindUsd,
    stakeLabel,
    heroName,
    board,
    seats,
    involvedPlayers,
    defaultVillainName,
    buildForVillain,
  };
}
