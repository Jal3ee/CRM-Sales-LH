import { randomUUID } from "node:crypto";
import { pool, type DB } from "./db";
import type { AuthUser } from "./context";
export type LogEvent = {
  requestId: string;
  actor?: Pick<AuthUser, "id" | "role">;
  action: string;
  module: string;
  target?: string;
  result?: string;
  source?: string;
  detail?: Record<string, unknown>;
  duration?: number;
};
export async function audit(event: LogEvent, db: DB = pool) {
  await db.query(
    "INSERT INTO crm_lh.action_logs(id,request_id,actor_id,actor_role,action,module,target_id,result,source,detail,duration_ms) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)",
    [
      randomUUID(),
      event.requestId,
      event.actor?.id || null,
      event.actor?.role || null,
      event.action,
      event.module,
      event.target || null,
      event.result || "success",
      event.source || "api",
      JSON.stringify(event.detail || {}),
      event.duration || null,
    ],
  );
}
