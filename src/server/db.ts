import pg from "pg";
import { env } from "./env";
const parsed = new URL(
  env.databaseUrl || "postgresql://invalid:invalid@localhost/invalid",
);
parsed.searchParams.delete("sslmode");
const insecureDevelopment = process.env.DATABASE_ALLOW_INSECURE_DEV === "true";
if (insecureDevelopment && env.production)
  throw new Error(
    "Plaintext PostgreSQL is prohibited in production. Configure a TLS endpoint.",
  );
const nativePool = new pg.Pool({
  connectionString: parsed.toString(),
  max: 5,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 12_000,
  statement_timeout: 12_000,
  ssl: insecureDevelopment
    ? false
    : {
        rejectUnauthorized: true,
        ...(process.env.DATABASE_CA_BASE64
          ? {
              ca: Buffer.from(
                process.env.DATABASE_CA_BASE64,
                "base64",
              ).toString(),
            }
          : {}),
      },
  application_name: "crm-sales-lh",
});
nativePool.on("error", () =>
  console.error("Database connection error (details withheld)."),
);
export const schemaName = process.env.CRM_DB_SCHEMA || "crm_lh";
if (!/^crm_lh(?:_test_[a-z0-9]{8,24})?$/.test(schemaName))
  throw new Error("Invalid CRM schema namespace.");
const sql = (text: string) =>
  schemaName === "crm_lh" ? text : text.replace(/\bcrm_lh\b/g, schemaName);
export type DB = {
  query: (text: string, values?: any[]) => Promise<pg.QueryResult<any>>;
};
export const pool: DB & {
  connect: () => Promise<DB & { release: () => void }>;
  end: () => Promise<void>;
} = {
  query: (text, values) => nativePool.query(sql(text), values),
  connect: async () => {
    const c = await nativePool.connect();
    return {
      query: (text: string, values?: any[]) => c.query(sql(text), values),
      release: () => c.release(),
    };
  },
  end: () => nativePool.end(),
};
export async function tx<T>(fn: (db: DB) => Promise<T>): Promise<T> {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const result = await fn(db);
    await db.query("COMMIT");
    return result;
  } catch (e) {
    await db.query("ROLLBACK");
    throw e;
  } finally {
    db.release();
  }
}
