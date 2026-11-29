import { config } from "dotenv";
import { deploymentOrigin } from "./deployment";
import { homedir } from "node:os";
import { join } from "node:path";
config({
  path:
    process.env.CRM_ENV_FILE ||
    join(homedir(), ".config", "crm-sales-lh", ".env"),
  quiet: true,
});
const origin = deploymentOrigin(process.env).replace(/\/$/, "");
export const env = {
  databaseUrl: process.env.DATABASE_URL || "",
  origin,
  host:
    process.env.HOST ||
    (process.env.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1"),
  port: Number(process.env.PORT || 3001),
  production: process.env.NODE_ENV === "production",
  encryptionKey: process.env.APP_ENCRYPTION_KEY || "",
  googleClientId: process.env.GOOGLE_CLIENT_ID || "",
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET || "",
  googleRedirect:
    process.env.GOOGLE_REDIRECT_URI ||
    (process.env.NODE_ENV === "production"
      ? `${origin}/api/v1/drive/callback`
      : ""),
  driveFolder: process.env.GOOGLE_DRIVE_FOLDER_ID || "",
};
