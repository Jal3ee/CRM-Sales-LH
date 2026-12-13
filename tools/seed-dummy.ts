import { pool, tx } from "../src/server/db";
import { seedDummyDataset, clearDummyDataset } from "../src/server/seed-dummy";

async function main() {
  const clearOnly = process.argv.includes("--clear");
  if (clearOnly) {
    const res = await tx((db) => clearDummyDataset(db));
    console.log("Dummy data cleared:", res);
    return;
  }
  const users = await pool.query(
    "SELECT id FROM crm_lh.users WHERE active=true ORDER BY created_at ASC LIMIT 1",
  );
  const actorId = users.rows[0]?.id;
  if (!actorId)
    throw new Error("No active user found. Bootstrap an initial user first.");
  const res = await tx((db) => seedDummyDataset(db, actorId));
  console.log("Dummy data seeded:", res);
}

main()
  .catch((e) => {
    console.error(e.message || e);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
