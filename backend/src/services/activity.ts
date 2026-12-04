import type { Types } from "mongoose";
import { ActivityAction, ActivityLog } from "../models/ActivityLog";
import type { UserRole } from "../models/User";

export interface Actor { _id: Types.ObjectId; name: string; role: UserRole }

/**
 * Writes one audit-trail entry. A failure here is logged and swallowed: it must never fail the request that triggered it
 * (same rule as notifications).
 */
export async function logActivity(
  actor: Actor | null | undefined,
  action: ActivityAction,
  summary: string,
  target?: { type: string; id?: Types.ObjectId | string }
): Promise<void> {
  try {
    await ActivityLog.create({
      actor: actor?._id, actorName: actor?.name, actorRole: actor?.role,
      action, summary: summary.slice(0, 300),
      targetType: target?.type, targetId: target?.id ? String(target.id) : undefined,
    });
  } catch (err) {
    console.error("Failed to write activity log:", err instanceof Error ? err.message : err);
  }
}
