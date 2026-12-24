import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requireAuthenticatedUser } from "@/lib/supabase/authGuard";
import {
  PlayerNoteEntry,
  StreetActionStep,
  StreetSequences,
} from "@/lib/poolAnalytics";
import { StudyHandRecord, normalizeStudySpotId } from "@/lib/studyHands";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" };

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

function sanitizeHandEntry(raw: unknown, fallbackId: string): PlayerNoteEntry | null {
  if (typeof raw !== "object" || raw === null) return null;
  const e = raw as PlayerNoteEntry;
  const cleanStreets = sanitizeStreets(e.streets);
  const text =
    typeof e.text === "string" && e.text.trim()
      ? e.text.trim().slice(0, 400)
      : "Mano de ejemplo";

  return {
    id:
      typeof e.id === "string" && e.id.trim()
        ? e.id.trim().slice(0, 64)
        : fallbackId,
    createdAt:
      typeof e.createdAt === "string" ? e.createdAt : new Date().toISOString(),
    category: e.category || "GENERAL",
    text,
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
    ...(e.tag ? { tag: e.tag } : {}),
  };
}

interface DbStudyHandRow {
  id: string;
  study_spot_id: string;
  title: string;
  study_note: string;
  villain_label: string;
  entry: unknown;
  created_at: string;
  updated_at: string;
}

function mapDbRowToRecord(row: DbStudyHandRow): StudyHandRecord {
  const entry = sanitizeHandEntry(row.entry, row.id) ?? {
    id: row.id,
    createdAt: row.created_at,
    category: "GENERAL",
    text: "Mano de ejemplo",
  };
  return {
    id: row.id,
    studySpotId: normalizeStudySpotId(row.study_spot_id),
    title: row.title || "",
    studyNote: row.study_note || "",
    villainLabel: row.villain_label || "Villano",
    entry,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function GET() {
  const auth = await requireAuthenticatedUser();
  if (!auth.ok) return auth.response;

  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("study_hands")
      .select("id,study_spot_id,title,study_note,villain_label,entry,created_at,updated_at")
      .eq("user_id", auth.user.id)
      .order("updated_at", { ascending: false });

    if (error) {
      return NextResponse.json(
        { ok: false, error: `Error leyendo manos de estudio: ${error.message}` },
        { status: 500, headers: NO_STORE_HEADERS }
      );
    }

    const hands = ((data || []) as DbStudyHandRow[]).map(mapDbRowToRecord);
    return NextResponse.json({ ok: true, hands }, { headers: NO_STORE_HEADERS });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Error desconocido";
    return NextResponse.json(
      { ok: false, error: `Error al obtener manos de estudio: ${message}` },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

export async function PUT(req: NextRequest) {
  const auth = await requireAuthenticatedUser();
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json();
    const rawId = typeof body?.id === "string" ? body.id.trim().slice(0, 64) : "";
    if (!rawId) {
      return NextResponse.json(
        { ok: false, error: "Falta el id de la mano de estudio." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const entry = sanitizeHandEntry(body?.entry, rawId);
    if (!entry) {
      return NextResponse.json(
        { ok: false, error: "Datos de la mano inválidos." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const studySpotId = normalizeStudySpotId(body?.studySpotId);
    const title = typeof body?.title === "string" ? body.title.trim().slice(0, 140) : "";
    const studyNote =
      typeof body?.studyNote === "string" ? body.studyNote.trim().slice(0, 800) : "";
    const villainLabel =
      typeof body?.villainLabel === "string" && body.villainLabel.trim()
        ? body.villainLabel.trim().slice(0, 64)
        : "Villano";

    const nowIso = new Date().toISOString();
    const createdAt =
      typeof body?.createdAt === "string" && body.createdAt.trim()
        ? body.createdAt
        : nowIso;

    const supabase = await createClient();
    const { data, error } = await supabase
      .from("study_hands")
      .upsert(
        {
          id: rawId,
          user_id: auth.user.id,
          study_spot_id: studySpotId,
          title,
          study_note: studyNote,
          villain_label: villainLabel,
          entry,
          created_at: createdAt,
          updated_at: nowIso,
        },
        { onConflict: "user_id,id" }
      )
      .select("id,study_spot_id,title,study_note,villain_label,entry,created_at,updated_at")
      .single();

    if (error) {
      return NextResponse.json(
        { ok: false, error: `Error guardando mano de estudio: ${error.message}` },
        { status: 500, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      { ok: true, hand: mapDbRowToRecord(data as DbStudyHandRow) },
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
    const id = (req.nextUrl.searchParams.get("id") || "").trim();
    if (!id) {
      return NextResponse.json(
        { ok: false, error: "Falta id." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const supabase = await createClient();
    const { error } = await supabase
      .from("study_hands")
      .delete()
      .eq("user_id", auth.user.id)
      .eq("id", id);

    if (error) {
      return NextResponse.json(
        { ok: false, error: `Error eliminando mano de estudio: ${error.message}` },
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
