import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabasePublicEnv, sanitizeRedirectPath } from "./env";

const PUBLIC_PATHS = ["/login", "/auth/callback", "/auth/reset-password"];

function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`)
  );
}

export async function updateSession(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  const isApiRoute = pathname.startsWith("/api/");
  const isPublic = isPublicPath(pathname);

  const env = getSupabasePublicEnv();
  if (!env) {
    // Fail closed if auth env vars are missing so protected content is never exposed accidentally.
    if (isApiRoute) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Autenticación no configurada en el servidor (faltan NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY).",
        },
        { status: 503 }
      );
    }
    if (!isPublic) {
      const url = request.nextUrl.clone();
      url.pathname = "/login";
      url.searchParams.set("error", "config");
      return NextResponse.redirect(url);
    }
    return NextResponse.next({ request });
  }

  let supabaseResponse = NextResponse.next({ request });

  // Always instantiate a fresh client per request (required for serverless/Fluid compute isolation).
  const supabase = createServerClient(env.url, env.publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => {
          supabaseResponse.cookies.set(name, value, options);
        });
        Object.entries(headers).forEach(([key, value]) => {
          supabaseResponse.headers.set(key, value);
        });
      },
    },
  });

  // Always validate against Supabase Auth server via getUser() so revoked/logged-out sessions are rejected immediately.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Prevent any CDN or proxy from caching authenticated responses or Set-Cookie headers.
  supabaseResponse.headers.set("Cache-Control", "private, no-store");

  if (!user) {
    if (isApiRoute) {
      return NextResponse.json(
        {
          ok: false,
          requiresLogin: true,
          error: "Sesión requerida. Inicia sesión en IST para acceder a esta API.",
        },
        {
          status: 401,
          headers: { "Cache-Control": "private, no-store" },
        }
      );
    }

    if (!isPublic) {
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = "/login";
      const safeNext = sanitizeRedirectPath(
        `${pathname}${request.nextUrl.search}`
      );
      if (safeNext !== "/") {
        loginUrl.searchParams.set("next", safeNext);
      }
      return NextResponse.redirect(loginUrl);
    }

    return supabaseResponse;
  }

  // Authenticated users visiting /login go straight to the IST scene
  if (pathname === "/login") {
    const nextParam = sanitizeRedirectPath(
      request.nextUrl.searchParams.get("next")
    );
    const targetUrl = request.nextUrl.clone();
    targetUrl.pathname = nextParam;
    targetUrl.search = "";
    return NextResponse.redirect(targetUrl);
  }

  return supabaseResponse;
}
