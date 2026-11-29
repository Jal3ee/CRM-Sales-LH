import { pool, type DB } from "./db";
import { SETTINGS } from "../shared/settings";
export async function setting<T>(key: string, db: DB = pool): Promise<T> {
  const row = await db.query("SELECT value FROM crm_lh.settings WHERE key=$1", [
    key,
  ]);
  return (row.rows[0]?.value ??
    SETTINGS.find((s) => s.key === key)?.defaultValue) as T;
}
export async function effectiveSettings(db: DB = pool) {
  const { rows } = await db.query(
    "SELECT key,value,version,updated_at FROM crm_lh.settings",
  );
  return Object.fromEntries(
    SETTINGS.map((s) => {
      const row = rows.find((r) => r.key === s.key);
      return [
        s.key,
        {
          value: row?.value ?? s.defaultValue,
          version: row?.version ?? 0,
          updatedAt: row?.updated_at || null,
        },
      ];
    }),
  );
}
