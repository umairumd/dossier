// Server only: never import this from a "use client" file.
import { createHmac } from "node:crypto";
import { FALLBACK_SITE, type Site } from "./theme";

// Talks to Dossier's public hiring endpoints, signing every request with
// HIRING_PUBLIC_SECRET so Dossier knows it came from this site's server.

export type Question = {
  id: string;
  label: string;
  help?: string;
  type: "section" | "short_text" | "long_text" | "single_choice" | "multi_choice" | "yes_no" | "number" | "link" | "email" | "phone" | "date" | "file";
  options?: string[];
  required: boolean;
  /** Asked only when an earlier answer is one of these. On a section, for all its questions. */
  showIf?: { questionId: string; values: string[] };
};

export type Opening = {
  slug: string;
  title: string;
  workType: "onsite" | "remote";
  positionTypes: ("full_time" | "internship" | "part_time")[];
  description: string | null;
  closesOn: string | null;
  status: "open" | "paused";
  questions: Question[];
};

function config() {
  const base = (process.env.DOSSIER_URL ?? "").replace(/\/+$/, "");
  const secret = process.env.HIRING_PUBLIC_SECRET ?? "";
  if (!/^https?:\/\//.test(base) || secret.length < 32) throw new Error("Set DOSSIER_URL and HIRING_PUBLIC_SECRET.");
  return { base, secret };
}

export async function callDossier(method: "GET" | "POST", path: string, body?: unknown): Promise<{ status: number; data: unknown }> {
  const { base, secret } = config();
  const text = body === undefined ? "" : JSON.stringify(body);
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = createHmac("sha256", secret).update(`${timestamp}.${method}.${path}.${text}`).digest("hex");
  const response = await fetch(`${base}${path}`, {
    method,
    headers: {
      "content-type": "application/json",
      "x-careers-timestamp": timestamp,
      "x-careers-signature": signature,
    },
    body: method === "GET" ? undefined : text,
    cache: "no-store",
    signal: AbortSignal.timeout(20000),
  });
  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    data = { ok: false, error: "Something went wrong. Please try again." };
  }
  return { status: response.status, data };
}

type Snapshot = { organization: string | null; openings: Opening[]; site: Site };

let cached: { at: number; value: Snapshot } | null = null;

/** Open roles and the site's look, kept for a minute so pages load fast and Dossier isn't asked on every visit. */
export async function getOpenings(): Promise<Snapshot> {
  if (cached && Date.now() - cached.at < 60_000) return cached.value;
  const fallback: Snapshot = cached?.value ?? { organization: null, openings: [], site: FALLBACK_SITE };
  try {
    const { data } = await callDossier("GET", "/api/public/openings");
    const result = data as { ok: boolean; organization?: string | null; openings?: Opening[]; site?: Site };
    if (!result?.ok) return fallback;
    const value = { organization: result.organization ?? null, openings: result.openings ?? [], site: result.site ?? FALLBACK_SITE };
    cached = { at: Date.now(), value };
    return value;
  } catch {
    return fallback;
  }
}

export const POSITION_LABELS = { full_time: "Full-time", internship: "Internship", part_time: "Part-time" } as const;
