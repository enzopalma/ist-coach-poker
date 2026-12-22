import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { Pt4DatabaseSummary, SampleFilterPreset } from "@/data/pt4Analytics";
import { fetchCloudPresets, fetchCloudSnapshot, isSupabaseConfigured } from "@/lib/supabaseRest";
import { isPt4OwnerEmail, requireAuthenticatedUser } from "@/lib/supabase/authGuard";

export const dynamic = "force-dynamic";

const CLOUD_COOKIE_NAME = "ist_cloud_token";
const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" };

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
    const preset = (sp.get("preset") as SampleFilterPreset) || "ALL_TIME";
    const player = sp.get("player") || undefined;
    const includeBaseline = sp.get("includeBaseline") === "1";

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
        { status: 404 }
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

    return NextResponse.json({
      ok: true,
      summary,
      ...(baseline ? { baseline } : {}),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Error desconocido";
    return NextResponse.json(
      { ok: false, error: `Error al consultar la nube de Supabase: ${message}` },
      { status: 500 }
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
