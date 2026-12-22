import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getSupabasePublicEnv, sanitizeRedirectPath } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const code = url.searchParams.get("code");
  const next = sanitizeRedirectPath(url.searchParams.get("next"));

  if (!getSupabasePublicEnv()) {
    const errUrl = url.clone();
    errUrl.pathname = "/login";
    errUrl.search = "?error=config";
    return NextResponse.redirect(errUrl);
  }

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const target = url.clone();
      target.pathname = next;
      target.search = "";
      return NextResponse.redirect(target);
    }
  }

  const errUrl = url.clone();
  errUrl.pathname = "/login";
  errUrl.search = "?error=auth_callback";
  return NextResponse.redirect(errUrl);
}
