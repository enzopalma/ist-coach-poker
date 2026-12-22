import React from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getSupabasePublicEnv } from "@/lib/supabase/env";
import CompactRangeVisor from "@/components/CompactRangeVisor";

export const dynamic = "force-dynamic";

interface RangosPageProps {
  searchParams: Promise<{ spot?: string }>;
}

export default async function RangosPage({ searchParams }: RangosPageProps) {
  if (!getSupabasePublicEnv()) {
    redirect("/login?error=config");
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login?next=/rangos");
  }

  const params = await searchParams;
  return <CompactRangeVisor initialSpotId={params.spot} />;
}
