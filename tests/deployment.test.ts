import { test } from "node:test";
import assert from "node:assert/strict";
import {
  deploymentOrigin,
  productionConfigErrors,
} from "../src/server/deployment";
const valid = (): NodeJS.ProcessEnv => ({
  NODE_ENV: "production",
  RENDER_EXTERNAL_URL: "https://crm-example.onrender.com",
  DATABASE_URL: "postgresql://example:synthetic-only@db.example.com:6432/crm",
  APP_ENCRYPTION_KEY: "ab".repeat(32),
  BACKUP_ENCRYPTION_KEY: "cd".repeat(32),
  GOOGLE_CLIENT_ID: "synthetic.apps.googleusercontent.com",
  GOOGLE_CLIENT_SECRET: "synthetic-only",
  GOOGLE_DRIVE_FOLDER_ID: "synthetic-folder",
});
test("production derives one HTTPS origin and rejects stale local OAuth redirects", () => {
  const values = valid();
  assert.equal(deploymentOrigin(values), values.RENDER_EXTERNAL_URL);
  assert.deepEqual(productionConfigErrors(values), []);
  values.GOOGLE_REDIRECT_URI = "http://127.0.0.1:5173/api/v1/drive/callback";
  assert.match(productionConfigErrors(values).join(), /GOOGLE_REDIRECT_URI/);
  values.GOOGLE_REDIRECT_URI =
    values.RENDER_EXTERNAL_URL + "/api/v1/drive/callback";
  assert.deepEqual(productionConfigErrors(values), []);
});
test("production refuses development transport, dummy schema and missing or replaced keys", () => {
  const values = {
    ...valid(),
    DATABASE_ALLOW_INSECURE_DEV: "true",
    CRM_DB_SCHEMA: "crm_lh_test_fixture",
    APP_ENCRYPTION_KEY: "0".repeat(64),
    BACKUP_ENCRYPTION_KEY: "",
  };
  const errors = productionConfigErrors(values).join();
  for (const name of [
    "DATABASE_ALLOW_INSECURE_DEV",
    "schema",
    "APP_ENCRYPTION_KEY",
    "BACKUP_ENCRYPTION_KEY",
  ])
    assert.match(errors, new RegExp(name));
});
test("preflight diagnostics never contain credentials or connection strings", () => {
  const values = {
    ...valid(),
    APP_ORIGIN: "http://unsafe.example",
    DATABASE_URL: valid().DATABASE_URL + "?sslmode=no-verify",
  };
  const errors = productionConfigErrors(values).join();
  assert.match(errors, /HTTPS/);
  assert.match(errors, /TLS/);
  assert.ok(
    !errors.includes("synthetic-only") && !errors.includes("postgresql://"),
  );
});
