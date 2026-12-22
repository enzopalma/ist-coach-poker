import React from "react";
import { sanitizeRedirectPath } from "@/lib/supabase/env";
import LoginForm from "./LoginForm";

export const dynamic = "force-dynamic";

interface LoginPageProps {
  searchParams: Promise<{
    next?: string;
    error?: string;
  }>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;
  const nextPath = sanitizeRedirectPath(params.next);
  const configError = params.error === "config";
  const callbackError = params.error === "auth_callback";

  return (
    <LoginForm
      nextPath={nextPath}
      configError={configError}
      callbackError={callbackError}
    />
  );
}
