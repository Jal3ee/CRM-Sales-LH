import { pool, type DB } from "./db";
/** Only decorate already-authorized records; never expose records by health lookup. */
export async function withHealth<T extends { id: string; type?: string }>(
  rows: T[],
  db: DB = pool,
): Promise<T[]> {
  const ids = rows.filter((r) => r.type === "potential").map((r) => r.id);
  if (!ids.length) return rows;
  const health = (
    await db.query(
      "SELECT * FROM crm_lh.opportunity_health WHERE id=ANY($1::uuid[])",
      [ids],
    )
  ).rows;
  const byId = new Map(health.map((h) => [h.id, h]));
  return rows.map((r) => ({ ...r, health: byId.get(r.id) || null }));
}
