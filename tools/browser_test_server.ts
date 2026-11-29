import { randomUUID } from "node:crypto";
import { readFile, readdir, mkdir, writeFile, unlink } from "node:fs/promises";
import { spawn } from "node:child_process";
import { serve } from "@hono/node-server";
process.env.CRM_DB_SCHEMA = `crm_lh_test_browser${randomUUID().replaceAll("-", "").slice(0, 12)}`;
process.env.APP_ORIGIN = "http://127.0.0.1:5175";
const { pool, schemaName } = await import("../src/server/db");
const { hashPassword, encrypt } = await import("../src/server/security");
const { app } = await import("../src/server/app");
if (!/^crm_lh_test_browser[a-f0-9]{12}$/.test(schemaName))
  throw new Error("Unsafe browser fixture schema.");
const runId = process.env.CRM_BROWSER_RUN_ID || randomUUID();
if (!/^[a-f0-9-]{36}$/.test(runId)) throw new Error("Invalid browser run ID.");
await mkdir(".local", { recursive: true });
const manifest = `.local/browser-fixture-${runId}.json`;
await writeFile(
  manifest,
  JSON.stringify({
    schema: schemaName,
    runId,
    createdAt: new Date().toISOString(),
  }),
);
for (const file of (await readdir("db"))
  .filter((f) => /^\d{3}_.*\.sql$/.test(f))
  .sort()) {
  await pool.query(await readFile(`db/${file}`, "utf8"));
  await pool.query("INSERT INTO crm_lh.migrations(name) VALUES($1)", [
    file.replace(/\.sql$/, ""),
  ]);
}
const hash = await hashPassword("BrowserDummyOnly2026!"),
  manager = randomUUID(),
  closer = randomUUID(),
  intern = randomUUID();
await pool.query(
  "INSERT INTO crm_lh.users(id,username,name,role,password_hash,mfa_enabled,mfa_secret) VALUES($1,'browser_manager','Dummy Manager','Manager',$2,true,$3)",
  [manager, hash, encrypt("JBSWY3DPEHPK3PXP")],
);
await pool.query(
  "INSERT INTO crm_lh.users(id,username,name,role,password_hash) VALUES($1,'browser_closer','Dummy Closer','CL',$2)",
  [closer, hash],
);
await pool.query(
  "INSERT INTO crm_lh.users(id,username,name,role,password_hash,account_type,mentor_id,access_expires_at) VALUES($1,'browser_intern','Dummy Intern','QL',$2,'intern',$3,now()+interval '7 days')",
  [intern, hash, manager],
);
const server = serve({ fetch: app.fetch, hostname: "127.0.0.1", port: 3101 });
const vite = spawn(
  process.execPath,
  [
    "node_modules/vite/bin/vite.js",
    "--host",
    "127.0.0.1",
    "--port",
    "5175",
    "--strictPort",
  ],
  {
    env: { ...process.env, CRM_API_TARGET: "http://127.0.0.1:3101" },
    stdio: "inherit",
    windowsHide: true,
  },
);
console.log(
  "Isolated dummy browser server ready; no business records in application schema are used.",
);
let closing = false;
async function cleanup() {
  if (closing) return;
  closing = true;
  vite.kill();
  server.close();
  try {
    await pool.query("DROP SCHEMA crm_lh CASCADE");
  } finally {
    await unlink(manifest).catch(() => {});
    await pool.end();
    process.exit(0);
  }
}
process.on("SIGINT", () => void cleanup());
process.on("SIGTERM", () => void cleanup());
vite.on("exit", () => {
  if (!closing) void cleanup();
});
