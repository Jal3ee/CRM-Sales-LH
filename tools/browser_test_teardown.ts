import { readFile, unlink } from "node:fs/promises";
export default async function teardown() {
  const runId = process.env.CRM_BROWSER_RUN_ID;
  if (!runId || !/^[a-f0-9-]{36}$/.test(runId)) return;
  const path = `.local/browser-fixture-${runId}.json`;
  let state: any;
  try {
    state = JSON.parse(await readFile(path, "utf8"));
  } catch {
    return;
  }
  if (
    state.runId !== runId ||
    !/^crm_lh_test_browser[a-f0-9]{12}$/.test(state.schema)
  )
    throw new Error("Unsafe browser fixture cleanup refused.");
  const { pool } = await import("../src/server/db");
  try {
    await pool.query(`DROP SCHEMA IF EXISTS "${state.schema}" CASCADE`);
    await unlink(path);
  } finally {
    await pool.end();
  }
}
