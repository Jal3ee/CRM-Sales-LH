import { pool, tx } from "../src/server/db";
import { readFile, readdir } from "node:fs/promises";
import { resolve } from "node:path";
async function main() {
  const info = await pool.query(
    "SELECT current_setting('server_version_num') AS version, current_setting('server_version') AS display, current_user AS role",
  );
  const version = Number(info.rows[0].version);
  console.log(
    JSON.stringify({
      connected: true,
      postgresVersion: info.rows[0].display,
      major16: version >= 160000 && version < 170000,
    }),
  );
  if (version < 160000 || version >= 170000)
    throw new Error("Expected PostgreSQL 16; refusing schema changes.");
  if (process.argv[2] === "check") {
    const r = await pool.query(
      "SELECT schema_name FROM information_schema.schemata WHERE schema_name NOT LIKE 'pg_%' AND schema_name<>'information_schema'",
    );
    console.log(JSON.stringify({ schemas: r.rows.map((x) => x.schema_name) }));
    return;
  }
  if (process.argv[2] !== "migrate") throw new Error("Use check or migrate");
  await pool.query("CREATE SCHEMA IF NOT EXISTS crm_lh");
  await pool.query(
    "CREATE TABLE IF NOT EXISTS crm_lh.migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())",
  );
  const files = (await readdir(resolve("db")))
    .filter((n) => /^\d{3}_.*\.sql$/.test(n))
    .sort();
  for (const file of files) {
    const name = file.replace(/\.sql$/, "");
    const sql = await readFile(resolve("db", file), "utf8");
    await tx(async (db) => {
      await db.query("LOCK TABLE crm_lh.migrations IN EXCLUSIVE MODE");
      if (
        (
          await db.query("SELECT 1 FROM crm_lh.migrations WHERE name=$1", [
            name,
          ])
        ).rowCount
      ) {
        console.log("Schema already up to date.");
        return;
      }
      await db.query(sql);
      await db.query("INSERT INTO crm_lh.migrations(name) VALUES($1)", [name]);
      console.log(
        "CRM schema migration applied. Existing application schemas untouched.",
      );
    });
  }
}
main()
  .catch((e) => {
    console.error(
      JSON.stringify({
        error: e.code || "DB_ERROR",
        message: String(e.message).replace(/postgresql:\/\/\S+/g, "[redacted]"),
      }),
    );
    process.exitCode = 1;
  })
  .finally(() => pool.end());
