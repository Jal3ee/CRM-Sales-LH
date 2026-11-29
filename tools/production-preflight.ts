import "../src/server/env";
import { readdir } from "node:fs/promises";
import { productionConfigErrors } from "../src/server/deployment";

async function main() {
  const errors = productionConfigErrors(process.env);
  if (errors.length) {
    console.error(
      JSON.stringify({ ready: false, code: "PRODUCTION_CONFIG", errors }),
    );
    process.exitCode = 1;
    return;
  }
  const { pool } = await import("../src/server/db");
  try {
    // db.ts enforces certificate validation; this query never downgrades TLS.
    const version = Number(
      (await pool.query("SELECT current_setting('server_version_num') AS n"))
        .rows[0].n,
    );
    if (version < 160000 || version >= 170000)
      throw Object.assign(new Error(), { code: "POSTGRES_16_REQUIRED" });
    const required = (await readdir("db"))
      .filter((name) => /^\d{3}_.*\.sql$/.test(name))
      .map((name) => name.replace(/\.sql$/, ""));
    const applied = new Set(
      (await pool.query("SELECT name FROM crm_lh.migrations")).rows.map(
        (row) => row.name,
      ),
    );
    if (required.some((name) => !applied.has(name)))
      throw Object.assign(new Error(), { code: "MIGRATIONS_REQUIRED" });
    const { decrypt } = await import("../src/server/security");
    for (const row of (
      await pool.query("SELECT encrypted_credentials FROM crm_lh.integrations")
    ).rows) {
      try {
        JSON.parse(decrypt(row.encrypted_credentials));
      } catch {
        throw Object.assign(new Error(), {
          code: "APP_ENCRYPTION_KEY_MISMATCH",
        });
      }
    }
    for (const row of (
      await pool.query(
        "SELECT mfa_secret FROM crm_lh.users WHERE mfa_enabled AND mfa_secret IS NOT NULL",
      )
    ).rows) {
      try {
        decrypt(row.mfa_secret);
      } catch {
        throw Object.assign(new Error(), {
          code: "APP_ENCRYPTION_KEY_MISMATCH",
        });
      }
    }
    console.log(
      JSON.stringify({
        ready: true,
        postgres16: true,
        verifiedTls: true,
        migrations: required.length,
        storedCredentialsReadable: true,
      }),
    );
  } catch (error) {
    const code = String(
      (error as any)?.code || "DATABASE_TLS_OR_CONNECTION_FAILED",
    );
    console.error(
      JSON.stringify({
        ready: false,
        code: /^[A-Z0-9_]{1,60}$/.test(code)
          ? code
          : "DATABASE_TLS_OR_CONNECTION_FAILED",
        message:
          "Production preflight failed. Check the TLS endpoint, CA, schema and existing encryption keys. No database changes were made.",
      }),
    );
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
main().catch(() => {
  console.error('{"ready":false,"code":"PREFLIGHT_FAILED"}');
  process.exitCode = 1;
});
