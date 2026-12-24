import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requireAuthenticatedUser } from "@/lib/supabase/authGuard";
import {
  PlayerColorTag,
  PlayerNoteEntry,
  PlayerNoteRecord,
  StreetActionStep,
  StreetSequences,
  normalizePlayerKey,
} from "@/lib/poolAnalytics";

function sanitizeStreetSteps(raw: unknown): StreetActionStep[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (s): s is StreetActionStep =>
        typeof s === "object" &&
        s !== null &&
        ((s as StreetActionStep).actor === "H" || (s as StreetActionStep).actor === "V") &&
        typeof (s as StreetActionStep).action === "string"
    )
    .slice(0, 12)
    .map((s) => ({
      actor: s.actor,
      action: s.action,
      ...(typeof s.sizeBb === "number" && !Number.isNaN(s.sizeBb) && s.sizeBb > 0
        ? { sizeBb: Number(s.sizeBb.toFixed(1)) }
        : {}),
    }));
}

function sanitizeStreets(raw: unknown): StreetSequences | undefined {
  if (typeof raw !== "object" || raw === null) return undefined;
  const obj = raw as Partial<StreetSequences>;
  const PF = sanitizeStreetSteps(obj.PF);
  const F = sanitizeStreetSteps(obj.F);
  const T = sanitizeStreetSteps(obj.T);
  const R = sanitizeStreetSteps(obj.R);
  if (PF.length === 0 && F.length === 0 && T.length === 0 && R.length === 0) {
    return undefined;
  }
  return { PF, F, T, R };
}

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" };

const ALLOWED_COLORS = new Set<PlayerColorTag>([
  "NONE",
  "FISH",
  "REG",
  "NIT",
  "AGRO",
  "EXPLOIT",
  "TOUGH",
]);

interface DbPlayerNoteRow {
  player_name: string;
  player_name_key: string;
  color_tag: string;
  summary: string;
  entries: unknown;
  updated_at: string;
}

function mapDbRowToRecord(row: DbPlayerNoteRow): PlayerNoteRecord {
  const colorTag = ALLOWED_COLORS.has(row.color_tag as PlayerColorTag)
    ? (row.color_tag as PlayerColorTag)
    : "NONE";
  const entries = Array.isArray(row.entries) ? (row.entries as PlayerNoteEntry[]) : [];
  return {
    playerName: row.player_name,
    playerNameKey: row.player_name_key,
    colorTag,
    summary: row.summary || "",
    entries,
    updatedAt: row.updated_at,
  };
}

export async function GET() {
  const auth = await requireAuthenticatedUser();
  if (!auth.ok) return auth.response;

  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("player_notes")
      .select("player_name,player_name_key,color_tag,summary,entries,updated_at")
      .eq("user_id", auth.user.id)
      .order("updated_at", { ascending: false });

    if (error) {
      return NextResponse.json(
        { ok: false, error: `Error leyendo notas de jugadores: ${error.message}` },
        { status: 500, headers: NO_STORE_HEADERS }
      );
    }

    const notes = ((data || []) as DbPlayerNoteRow[]).map(mapDbRowToRecord);
    return NextResponse.json({ ok: true, notes }, { headers: NO_STORE_HEADERS });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Error desconocido";
    return NextResponse.json(
      { ok: false, error: `Error al obtener notas: ${message}` },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

export async function PUT(req: NextRequest) {
  const auth = await requireAuthenticatedUser();
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json();
    const rawName = typeof body?.playerName === "string" ? body.playerName.trim() : "";
    if (!rawName) {
      return NextResponse.json(
        { ok: false, error: "Falta el nombre del jugador." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const playerNameKey = normalizePlayerKey(rawName);
    const colorTag: PlayerColorTag = ALLOWED_COLORS.has(body?.colorTag)
      ? body.colorTag
      : "NONE";
    const summary = typeof body?.summary === "string" ? body.summary.slice(0, 600) : "";
    const entries: PlayerNoteEntry[] = Array.isArray(body?.entries)
      ? body.entries
          .filter(
            (e: unknown): e is PlayerNoteEntry =>
              typeof e === "object" &&
              e !== null &&
              typeof (e as PlayerNoteEntry).id === "string" &&
              typeof (e as PlayerNoteEntry).text === "string"
          )
          .slice(0, 150)
          .map((e: PlayerNoteEntry) => {
            const cleanStreets = sanitizeStreets(e.streets);
            return {
              id: e.id.slice(0, 64),
              createdAt:
                typeof e.createdAt === "string" ? e.createdAt : new Date().toISOString(),
              category: e.category || "GENERAL",
              text: e.text.trim().slice(0, 400),
              ...(e.spot ? { spot: e.spot } : {}),
              ...(typeof e.stackBb === "number" && !Number.isNaN(e.stackBb) && e.stackBb > 0
                ? { stackBb: Number(e.stackBb.toFixed(1)) }
                : {}),
              ...(typeof e.heroStackBb === "number" &&
              !Number.isNaN(e.heroStackBb) &&
              e.heroStackBb > 0
                ? { heroStackBb: Number(e.heroStackBb.toFixed(1)) }
                : {}),
              ...(typeof e.villainStackBb === "number" &&
              !Number.isNaN(e.villainStackBb) &&
              e.villainStackBb > 0
                ? { villainStackBb: Number(e.villainStackBb.toFixed(1)) }
                : {}),
              ...(e.position ? { position: e.position } : {}),
              ...(e.heroPosition ? { heroPosition: e.heroPosition } : {}),
              ...(typeof e.otherPlayerName === "string" && e.otherPlayerName.trim()
                ? { otherPlayerName: e.otherPlayerName.trim().slice(0, 64) }
                : {}),
              ...(e.ipOop ? { ipOop: e.ipOop } : {}),
              ...(typeof e.hand === "string" && e.hand.trim()
                ? { hand: e.hand.trim().slice(0, 24) }
                : {}),
              ...(typeof e.heroHand === "string" && e.heroHand.trim()
                ? { heroHand: e.heroHand.trim().slice(0, 24) }
                : {}),
              ...(typeof e.board === "string" && e.board.trim()
                ? { board: e.board.trim().slice(0, 32) }
                : {}),
              ...(cleanStreets ? { streets: cleanStreets } : {}),
              ...(typeof e.preflop === "string" && e.preflop.trim()
                ? { preflop: e.preflop.trim().slice(0, 24) }
                : {}),
              ...(typeof e.flop === "string" && e.flop.trim()
                ? { flop: e.flop.trim().slice(0, 24) }
                : {}),
              ...(typeof e.turn === "string" && e.turn.trim()
                ? { turn: e.turn.trim().slice(0, 24) }
                : {}),
              ...(typeof e.river === "string" && e.river.trim()
                ? { river: e.river.trim().slice(0, 24) }
                : {}),
              ...(e.tag ? { tag: e.tag } : {}),
            };
          })
      : [];

    const nowIso = new Date().toISOString();
    const supabase = await createClient();

    const { data, error } = await supabase
      .from("player_notes")
      .upsert(
        {
          user_id: auth.user.id,
          player_name_key: playerNameKey,
          player_name: rawName,
          color_tag: colorTag,
          summary,
          entries,
          updated_at: nowIso,
        },
        { onConflict: "user_id,player_name_key" }
      )
      .select("player_name,player_name_key,color_tag,summary,entries,updated_at")
      .single();

    if (error) {
      return NextResponse.json(
        { ok: false, error: `Error guardando nota: ${error.message}` },
        { status: 500, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      { ok: true, note: mapDbRowToRecord(data as DbPlayerNoteRow) },
      { headers: NO_STORE_HEADERS }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Solicitud inválida";
    return NextResponse.json(
      { ok: false, error: message },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await requireAuthenticatedUser();
  if (!auth.ok) return auth.response;

  try {
    const rawKey = req.nextUrl.searchParams.get("playerKey") || "";
    const key = normalizePlayerKey(rawKey);
    if (!key) {
      return NextResponse.json(
        { ok: false, error: "Falta playerKey." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const supabase = await createClient();
    const { error } = await supabase
      .from("player_notes")
      .delete()
      .eq("user_id", auth.user.id)
      .eq("player_name_key", key);

    if (error) {
      return NextResponse.json(
        { ok: false, error: `Error eliminando nota: ${error.message}` },
        { status: 500, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json({ ok: true }, { headers: NO_STORE_HEADERS });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Error desconocido";
    return NextResponse.json(
      { ok: false, error: message },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
