import { STUDY_SPOTS_CATALOG, mapPt4SpotToStudySpotId } from "@/data/pt4Analytics";
import {
  HandSpotType,
  PlayerNoteEntry,
  StreetSequences,
  VillainPosition,
} from "@/lib/poolAnalytics";

export const STUDY_HANDS_STORAGE_KEY = "ist-coach-study-hands-v1";

export const STUDY_GENERAL_SPOT_ID = "GENERAL";

export interface StudyHandRecord {
  id: string;
  studySpotId: string;
  title: string;
  studyNote: string;
  villainLabel: string;
  entry: PlayerNoteEntry;
  createdAt: string;
  updatedAt: string;
}

export interface StudySpotOption {
  id: string;
  name: string;
  shortName: string;
  category: string;
}

export const STUDY_SPOT_OPTIONS: StudySpotOption[] = [
  {
    id: STUDY_GENERAL_SPOT_ID,
    name: "General / Sin spot fijo",
    shortName: "General",
    category: "General",
  },
  ...STUDY_SPOTS_CATALOG.map((s) => ({
    id: s.id,
    name: s.name,
    shortName: s.name,
    category: s.category,
  })),
];

const VALID_STUDY_SPOT_IDS = new Set(STUDY_SPOT_OPTIONS.map((s) => s.id));

export function normalizeStudySpotId(raw?: string | null): string {
  if (!raw) return STUDY_GENERAL_SPOT_ID;
  const mapped = mapPt4SpotToStudySpotId(raw.trim());
  return VALID_STUDY_SPOT_IDS.has(mapped) ? mapped : STUDY_GENERAL_SPOT_ID;
}

export function getStudySpotLabel(spotId?: string | null): string {
  const normalized = normalizeStudySpotId(spotId);
  return (
    STUDY_SPOT_OPTIONS.find((s) => s.id === normalized)?.name ??
    "General / Sin spot fijo"
  );
}

export function getStudySpotShortLabel(spotId?: string | null): string {
  const normalized = normalizeStudySpotId(spotId);
  return STUDY_SPOT_OPTIONS.find((s) => s.id === normalized)?.shortName ?? "General";
}

/**
 * Sugiere automáticamente el spot de la Sala de Estudio que mejor encaja
 * con una mano importada desde PT4 o creada en el registrador.
 */
export function inferStudySpotIdFromHand(params: {
  spot?: HandSpotType;
  heroPosition?: VillainPosition;
  villainPosition?: VillainPosition;
  streets?: StreetSequences;
}): string {
  const { spot, heroPosition, villainPosition, streets } = params;
  const pf = streets?.PF ?? [];

  if (spot === "ROLL") {
    return "ROLL_TOTAL";
  }

  if (spot === "3BP") {
    // Identificar quién hizo el 3-bet (segundo raise/OR o primer R en PF)
    let raises = 0;
    let threeBettor: "H" | "V" | null = null;
    for (const step of pf) {
      if (step.action === "OR" || step.action === "R" || step.action === "AI") {
        raises += 1;
        if (raises === 2) {
          threeBettor = step.actor;
          break;
        }
      }
    }

    if (threeBettor === "H") {
      if (heroPosition === "BTN") return "THREEBET_BU";
      if (heroPosition === "SB" || heroPosition === "BB") return "THREEBET_OOP";
    }
    if (threeBettor === "V") {
      if (heroPosition === "BTN") return "BU_UO_CALL_3BET";
      if (heroPosition === "SB" && villainPosition === "BB") return "SB_UO_CALL_3BET";
    }
  }

  if (spot === "SRP") {
    const heroOpened = pf.some((s) => s.actor === "H" && s.action === "OR");
    const villainOpened = pf.some((s) => s.actor === "V" && s.action === "OR");

    if (heroPosition === "BTN" && heroOpened) {
      return "BU_UO_NO_3BET_FLOP";
    }
    if (heroPosition === "BB" && villainOpened && villainPosition !== "SB") {
      return "BB_DEFEND_OOP";
    }
  }

  return STUDY_GENERAL_SPOT_ID;
}

export function loadLocalStudyHands(): StudyHandRecord[] {
  try {
    const raw = localStorage.getItem(STUDY_HANDS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is StudyHandRecord =>
          Boolean(item) &&
          typeof item.id === "string" &&
          typeof item.entry === "object" &&
          item.entry !== null
      )
      .map((item) => ({
        ...item,
        studySpotId: normalizeStudySpotId(item.studySpotId),
        title: typeof item.title === "string" ? item.title : "",
        studyNote: typeof item.studyNote === "string" ? item.studyNote : "",
        villainLabel:
          typeof item.villainLabel === "string" && item.villainLabel.trim()
            ? item.villainLabel.trim()
            : "Villano",
      }));
  } catch {
    return [];
  }
}

export function persistLocalStudyHands(hands: StudyHandRecord[]) {
  try {
    localStorage.setItem(STUDY_HANDS_STORAGE_KEY, JSON.stringify(hands));
  } catch {
    // ignore storage quota errors
  }
}
