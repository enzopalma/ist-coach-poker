import { NextResponse } from "next/server";
import type { User } from "@supabase/supabase-js";
import { createClient } from "./server";
import { getSupabasePublicEnv } from "./env";

export type AuthGuardResult =
  | { ok: true; user: User }
  | { ok: false; response: NextResponse };

/**
 * Defense-in-depth server-side auth verification for API Route Handlers.
 * Always calls supabase.auth.getUser() rather than trusting cookies or getSession().
 */
export async function requireAuthenticatedUser(): Promise<AuthGuardResult> {
  if (!getSupabasePublicEnv()) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          ok: false,
          error:
            "Autenticación no configurada en el servidor (faltan variables de Supabase Auth).",
        },
        { status: 503, headers: { "Cache-Control": "private, no-store" } }
      ),
    };
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();

    if (error || !user) {
      return {
        ok: false,
        response: NextResponse.json(
          {
            ok: false,
            requiresLogin: true,
            error: "No autorizado. Inicia sesión en IST.",
          },
          { status: 401, headers: { "Cache-Control": "private, no-store" } }
        ),
      };
    }

    return { ok: true, user };
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        {
          ok: false,
          requiresLogin: true,
          error: "Error verificando la sesión de usuario.",
        },
        { status: 401, headers: { "Cache-Control": "private, no-store" } }
      ),
    };
  }
}

export function isPt4OwnerEmail(email: string | undefined): boolean {
  if (!email) return false;
  const raw = (process.env.PT4_OWNER_EMAILS || process.env.PT4_OWNER_EMAIL || "").trim();
  if (!raw) return false;
  const allowed = raw
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return allowed.includes(email.trim().toLowerCase());
}
