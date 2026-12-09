import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { app } from "./app";
import { env } from "./env";
import { pool } from "./db";
import { startBackupScheduler } from "./backups";
import { startDigestScheduler } from "./fonnte";
if (env.production) {
  app.all("/api/*", (c) =>
    c.json(
      { error: { code: "NOT_FOUND", message: "Endpoint tidak ditemukan." } },
      404,
    ),
  );
  app.get("/assets/*", serveStatic({ root: "./dist/client" }));
  app.get("/favicon.svg", serveStatic({ path: "./dist/client/favicon.svg" }));
  app.get("*", serveStatic({ path: "./dist/client/index.html" }));
}
const server = serve(
  { fetch: app.fetch, hostname: env.host, port: env.port },
  (info) => console.log(`CRM API ready at http://${env.host}:${info.port}`),
);
const stopBackups = startBackupScheduler();
const stopDigest = startDigestScheduler();
async function shutdown() {
  stopBackups();
  stopDigest();
  server.close();
  await pool.end();
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
