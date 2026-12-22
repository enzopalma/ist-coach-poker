"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getSupabasePublicEnv, sanitizeRedirectPath } from "@/lib/supabase/env";

export interface AuthActionState {
  error?: string;
  success?: string;
}

export async function loginAction(
  _prevState: AuthActionState,
  formData: FormData
): Promise<AuthActionState> {
  if (!getSupabasePublicEnv()) {
    return {
      error:
        "Supabase Auth no está configurado en el servidor. Agregá NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.",
    };
  }

  const email = String(formData.get("email") || "").trim().toLowerCase();
  const password = String(formData.get("password") || "");
  const nextPath = sanitizeRedirectPath(String(formData.get("next") || "/"));

  if (!email || !password) {
    return { error: "Ingresá tu email y contraseña." };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error) {
    if (error.message.toLowerCase().includes("email not confirmed")) {
      return {
        error: "Tu correo todavía no fue confirmado. Revisá tu casilla de entrada.",
      };
    }
    return { error: "Credenciales inválidas. Verificá tu email y contraseña." };
  }

  redirect(nextPath);
}

export async function requestPasswordResetAction(
  _prevState: AuthActionState,
  formData: FormData
): Promise<AuthActionState> {
  if (!getSupabasePublicEnv()) {
    return { error: "Supabase Auth no está configurado en el servidor." };
  }

  const email = String(formData.get("email") || "").trim().toLowerCase();
  if (!email || !email.includes("@")) {
    return { error: "Ingresá un email válido para recuperar el acceso." };
  }

  const hdrs = await headers();
  const proto = hdrs.get("x-forwarded-proto") || "https";
  const host = hdrs.get("x-forwarded-host") || hdrs.get("host") || "localhost:3000";
  const origin = `${proto}://${host}`;

  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${origin}/auth/callback?next=/auth/reset-password`,
  });

  // Always return a generic message to avoid user enumeration
  return {
    success:
      "Si el correo corresponde a una cuenta habilitada, recibirás un enlace para restablecer tu contraseña.",
  };
}

export async function logoutAction() {
  if (getSupabasePublicEnv()) {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }

  // Also clear PT4 cloud token cookie so switching accounts on the same browser stays isolated
  const cookieStore = await cookies();
  cookieStore.set("ist_cloud_token", "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });

  redirect("/login");
}
