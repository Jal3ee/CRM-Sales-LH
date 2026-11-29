import {
  runDailyBackup,
  verifyStoredBackup,
  restoreIsolated,
  scheduledBackup,
} from "../src/server/backups";
import { pool } from "../src/server/db";
import { randomUUID } from "node:crypto";
async function main() {
  const action = process.argv[2] || "run";
  if (action === "run") console.log(JSON.stringify(await runDailyBackup()));
  else if (action === "scheduled")
    console.log(JSON.stringify(await scheduledBackup()));
  else if (action === "verify") {
    const { run, snapshot } = await verifyStoredBackup(process.argv[3]);
    console.log(
      JSON.stringify({
        verified: true,
        id: run.id,
        records: snapshot.recordCount,
        tables: Object.keys(snapshot.tables).length,
        encrypted: true,
      }),
    );
  } else if (action === "drill") {
    const { snapshot } = await verifyStoredBackup(process.argv[3]);
    const target = `crm_lh_test_restore${randomUUID().replaceAll("-", "").slice(0, 12)}`;
    try {
      console.log(
        JSON.stringify({
          restoreDrill: await restoreIsolated(snapshot, target),
        }),
      );
    } finally {
      if (!/^crm_lh_test_restore[a-f0-9]{12}$/.test(target))
        throw new Error("Unsafe cleanup target");
      await pool.query(`DROP SCHEMA IF EXISTS "${target}" CASCADE`);
    }
  } else throw new Error("Use run, verify <run-id>, or drill <run-id>.");
}
main()
  .catch((e) => {
    console.error(
      JSON.stringify({
        error: e.code || "BACKUP_FAILED",
        message: e.code ? e.message : "Backup operation failed.",
      }),
    );
    process.exitCode = 1;
  })
  .finally(() => pool.end());
