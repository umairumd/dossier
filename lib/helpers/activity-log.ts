import { createAdminClient } from "@/lib/supabase/admin";
import type { ActivityEventType } from "@/types/activity";

interface LogActivityParams {
  orgId: string;
  eventType: ActivityEventType;
  actorId?: string;
  actorName?: string;
  targetId?: string;
  targetName?: string;
  entityType?: string;
  entityId?: string;
  entityName?: string;
  metadata?: Record<string, unknown>;
}

/** Resolve org_id + display name for an actor (used by server actions). */
export async function getActorLogContext(
  actorId: string,
): Promise<{ orgId: string | null; actorName: string | null }> {
  try {
    const adminClient = createAdminClient();
    const { data } = await adminClient
      .from("profiles")
      .select("organization_id, full_name")
      .eq("id", actorId)
      .maybeSingle();

    return {
      orgId: data?.organization_id ?? null,
      actorName: data?.full_name ?? null,
    };
  } catch {
    return { orgId: null, actorName: null };
  }
}

// Testing mode: an owner who switched off their own recording. Looked up
// once a minute per person, so logging stays one insert.
const mutedUntil = new Map<string, { muted: boolean; until: number }>();

async function isMuted(adminClient: ReturnType<typeof createAdminClient>, actorId: string): Promise<boolean> {
  const now = Date.now();
  const known = mutedUntil.get(actorId);
  if (known && known.until > now) return known.muted;
  const { data } = await adminClient.from("profiles").select("activity_muted, role").eq("id", actorId).maybeSingle();
  const muted = Boolean(data?.activity_muted) && data?.role === "owner";
  mutedUntil.set(actorId, { muted, until: now + 60_000 });
  return muted;
}

/** Called when the switch is flipped, so the change is immediate on this instance. */
export function forgetMuteState(actorId: string) {
  mutedUntil.delete(actorId);
}

export async function logActivity(params: LogActivityParams): Promise<void> {
  try {
    const adminClient = createAdminClient();
    if (params.actorId && (await isMuted(adminClient, params.actorId))) return;
    const { error } = await adminClient.from("activity_log").insert({
      org_id: params.orgId,
      event_type: params.eventType,
      actor_id: params.actorId ?? null,
      actor_name: params.actorName ?? null,
      target_id: params.targetId ?? null,
      target_name: params.targetName ?? null,
      entity_type: params.entityType ?? null,
      entity_id: params.entityId ?? null,
      entity_name: params.entityName ?? null,
      metadata: params.metadata ?? null,
    });
    if (error) {
      console.error("[activity-log] Failed to write log entry:", error);
    }
  } catch (error) {
    // Never fail the parent action due to logging failure
    console.error("[activity-log] Failed to write log entry:", error);
  }
}
