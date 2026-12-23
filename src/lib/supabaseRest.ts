import { Pt4DatabaseSummary, SampleFilterPreset } from "@/data/pt4Analytics";

export interface CloudSnapshotRow<T = Pt4DatabaseSummary> {
  player_name: string;
  preset: string;
  database_name: string;
  total_hands: number;
  last_hand_at: string | null;
  summary: T;
  synced_at: string;
}

function getSupabaseConfig() {
  const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(
    /\/+$/,
    ""
  );
  const secretKey =
    process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  return { url, secretKey };
}

export function isSupabaseConfigured(): boolean {
  const { url, secretKey } = getSupabaseConfig();
  return Boolean(url && secretKey);
}

function buildHeaders(secretKey: string): Record<string, string> {
  const headers: Record<string, string> = {
    apikey: secretKey,
    "Content-Type": "application/json",
  };
  // Legacy service_role JWTs also need the Bearer Authorization header.
  if (secretKey.startsWith("eyJ")) {
    headers.Authorization = `Bearer ${secretKey}`;
  }
  return headers;
}

export async function fetchCloudSnapshot<T = Pt4DatabaseSummary>(
  preset: SampleFilterPreset | "DAILY_BUCKETS" | "RECENT_SESSIONS" | "POOL_ANALYSIS",
  playerName?: string
): Promise<CloudSnapshotRow<T> | null> {
  const { url, secretKey } = getSupabaseConfig();
  if (!url || !secretKey) {
    throw new Error("Supabase no está configurado en el servidor.");
  }

  const params = new URLSearchParams({
    select: "player_name,preset,database_name,total_hands,last_hand_at,summary,synced_at",
    preset: `eq.${preset}`,
    order: "synced_at.desc",
    limit: "1",
  });
  if (playerName && playerName.trim().length > 0) {
    params.set("player_name", `eq.${playerName.trim()}`);
  }

  const res = await fetch(`${url}/rest/v1/pt4_snapshots?${params.toString()}`, {
    method: "GET",
    headers: buildHeaders(secretKey),
    cache: "no-store",
  });

  if (!res.ok) {
    const bodyText = await res.text();
    throw new Error(`Error leyendo Supabase (${res.status}): ${bodyText}`);
  }

  const rows = (await res.json()) as CloudSnapshotRow<T>[];
  return rows.length > 0 ? rows[0] : null;
}

export async function fetchCloudPresets(playerName?: string): Promise<string[]> {
  const { url, secretKey } = getSupabaseConfig();
  if (!url || !secretKey) return [];

  const params = new URLSearchParams({
    select: "preset",
  });
  if (playerName && playerName.trim().length > 0) {
    params.set("player_name", `eq.${playerName.trim()}`);
  }

  const res = await fetch(`${url}/rest/v1/pt4_snapshots?${params.toString()}`, {
    method: "GET",
    headers: buildHeaders(secretKey),
    cache: "no-store",
  });

  if (!res.ok) return [];
  const rows = (await res.json()) as { preset: string }[];
  return rows.map((r) => r.preset);
}
