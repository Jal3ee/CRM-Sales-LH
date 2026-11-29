import { pool, schemaName } from "../src/server/db";
if (schemaName !== "crm_lh")
  throw new Error("This read-only check expects the application schema.");
try {
  const state = await pool.query(
    "SELECT (SELECT count(*)::int FROM crm_lh.users) AS users,(SELECT count(*)::int FROM crm_lh.records) AS records,(SELECT count(*)::int FROM information_schema.schemata WHERE schema_name LIKE 'crm_lh_test_%') AS test_schemas,(SELECT bool_and(password_hash LIKE 'scrypt$131072$8$1$%') FROM crm_lh.users WHERE password_hash IS NOT NULL) AS strong_password_hashes",
  );
  console.log(JSON.stringify({ schema: schemaName, ...state.rows[0] }));
} finally {
  await pool.end();
}
