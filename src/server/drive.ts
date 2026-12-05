import { Hono } from "hono";
import { randomUUID, createHash } from "node:crypto";
import { z } from "zod";
import { pool, tx } from "./db";
import { env } from "./env";
import { AppError, type AppEnv } from "./context";
import { requireAdmin } from "./auth";
import { audit } from "./audit";
import { encrypt, decrypt, randomToken, hashToken } from "./security";
import { recordById } from "./records";
import {
  canAccessModule,
  canWriteModule,
  type ModuleKey,
} from "../shared/permissions";
import { setting } from "./settings";
type GoogleTokens = {
  refreshToken: string;
  accessToken?: string;
  expiresAt?: number;
};
type DriveMetadata = {
  rootId: string;
  folders: Record<string, string>;
  account?: string;
};
async function integration() {
  const r = await pool.query(
    "SELECT * FROM crm_lh.integrations WHERE provider='google_drive'",
  );
  return r.rows[0];
}
async function driveFetch(
  path: string,
  init: RequestInit = {},
  token?: string,
): Promise<Response> {
  const access = token || (await accessToken());
  const url = path.startsWith("https://")
    ? path
    : `https://www.googleapis.com/drive/v3/${path}`;
  const response = await fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${access}`, ...init.headers },
    signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok)
    throw new AppError(
      response.status === 401 ? 503 : 502,
      "DRIVE_FAILED",
      "Google Drive belum dapat memproses permintaan. Periksa koneksi di Integrasi.",
    );
  return response;
}
async function accessToken(): Promise<string> {
  const row = await integration();
  if (!row)
    throw new AppError(
      503,
      "DRIVE_NOT_CONNECTED",
      "Hubungkan Google Drive dari Pengaturan → Integrasi terlebih dahulu.",
    );
  const tokens = JSON.parse(decrypt(row.encrypted_credentials)) as GoogleTokens;
  if (tokens.accessToken && (tokens.expiresAt || 0) > Date.now() + 60_000)
    return tokens.accessToken;
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      client_id: env.googleClientId,
      client_secret: env.googleClientSecret,
      refresh_token: tokens.refreshToken,
      grant_type: "refresh_token",
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok)
    throw new AppError(
      503,
      "DRIVE_RECONNECT_REQUIRED",
      "Otorisasi Google Drive kedaluwarsa. Hubungkan ulang dari Integrasi.",
    );
  const data = (await res.json()) as any;
  tokens.accessToken = data.access_token;
  tokens.expiresAt = Date.now() + data.expires_in * 1000;
  await pool.query(
    "UPDATE crm_lh.integrations SET encrypted_credentials=$1,updated_at=now() WHERE provider='google_drive'",
    [encrypt(JSON.stringify(tokens))],
  );
  return tokens.accessToken!;
}
async function folder(name: string, parent: string, token?: string) {
  const r = await driveFetch(
    "files?fields=id",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        mimeType: "application/vnd.google-apps.folder",
        parents: [parent],
      }),
    },
    token,
  );
  return ((await r.json()) as any).id as string;
}
export async function driveStatus() {
  const row = await integration();
  return {
    configured: !!(
      env.googleClientId &&
      env.googleClientSecret &&
      env.googleRedirect
    ),
    connected: !!row,
    rootId: row?.metadata?.rootId || env.driveFolder || null,
    account: row?.metadata?.account || null,
    provider: "Google Drive",
    tlsDevelopmentOnly: process.env.DATABASE_ALLOW_INSECURE_DEV === "true",
  };
}
export async function uploadDrive(
  bytes: Buffer,
  name: string,
  mime: string,
  category: string,
  recordId: string | null,
  actor: { id: string; role: any },
  requestId: string,
) {
  const row = await integration();
  if (!row)
    throw new AppError(
      503,
      "DRIVE_NOT_CONNECTED",
      "Hubungkan Google Drive sebelum mengunggah atau mengekspor berkas.",
    );
  const meta = row.metadata as DriveMetadata;
  const categoryKey =
    category === "backup"
      ? "backups"
      : category.startsWith("report:")
        ? "exports"
        : category.startsWith("export:")
          ? "exports"
          : category === "import" || category.startsWith("import:")
            ? "imports"
            : "documents";
  let parent = meta.folders[categoryKey] || meta.rootId;
  if (recordId) {
    const record = await recordById(recordId, {
      user: actor as any,
      requestId,
    });
    const q = `mimeType='application/vnd.google-apps.folder' and trashed=false and '${parent}' in parents and appProperties has { key='crmRecordId' and value='${recordId}' }`;
    const found = await driveFetch(
      `files?q=${encodeURIComponent(q)}&fields=files(id)&pageSize=1`,
    );
    const fs = ((await found.json()) as any).files;
    if (fs.length) parent = fs[0].id;
    else {
      const r = await driveFetch("files?fields=id", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: `${record.code} - ${record.company}`,
          mimeType: "application/vnd.google-apps.folder",
          parents: [parent],
          appProperties: { crmRecordId: recordId },
        }),
      });
      parent = ((await r.json()) as any).id;
    }
  }
  const fileId = randomUUID(),
    filename = name.replace(/[\x00-\x1f\x7f/\\]/g, "_").slice(0, 200) || "file";
  const access = await accessToken();
  const start = await driveFetch(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,mimeType,size",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Upload-Content-Type": mime,
        "X-Upload-Content-Length": String(bytes.length),
      },
      body: JSON.stringify({
        name: filename,
        parents: [parent],
        appProperties: {
          crmFileId: fileId,
          crmRecordId: recordId || "",
          crmCategory: category,
        },
      }),
    },
    access,
  );
  const location = start.headers.get("location");
  if (!location || new URL(location).hostname !== "www.googleapis.com")
    throw new AppError(
      502,
      "DRIVE_UPLOAD_INVALID",
      "Sesi unggahan Drive tidak tersedia.",
    );
  const res = await driveFetch(
    location,
    {
      method: "PUT",
      headers: { "Content-Type": mime },
      body: new Uint8Array(bytes),
    },
    access,
  );
  const uploaded = (await res.json()) as any;
  try {
    await tx(async (db) => {
      await db.query(
        "INSERT INTO crm_lh.files(id,record_id,drive_id,name,mime_type,byte_size,sha256,category,actor_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)",
        [
          fileId,
          recordId,
          uploaded.id,
          filename,
          mime,
          bytes.length,
          createHash("sha256").update(bytes).digest("hex"),
          category,
          actor.id,
        ],
      );
      await audit(
        {
          requestId,
          actor,
          action: category.startsWith("export:")
            ? "file.export"
            : "file.upload",
          module: category.startsWith("export:") ? category.slice(7) : "files",
          target: recordId || fileId,
          detail: { fileId, bytes: bytes.length },
        },
        db,
      );
    });
  } catch (error) {
    try {
      await driveFetch(`files/${uploaded.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ trashed: true }),
      });
    } catch {}
    throw error;
  }
  return {
    id: fileId,
    name: filename,
    mime_type: mime,
    byte_size: bytes.length,
    created_at: new Date().toISOString(),
  };
}
export const driveRoutes = new Hono<AppEnv>();
export async function readDriveFileBytes(id: string) {
  const file = (
    await pool.query("SELECT drive_id FROM crm_lh.files WHERE id=$1", [
      z.uuid().parse(id),
    ])
  ).rows[0];
  if (!file)
    throw new AppError(404, "FILE_NOT_FOUND", "Berkas tidak ditemukan.");
  const response = await driveFetch(`files/${file.drive_id}?alt=media`);
  return Buffer.from(await response.arrayBuffer());
}
driveRoutes.get("/status", async (c) => c.json(await driveStatus()));
driveRoutes.get("/connect", requireAdmin, async (c) => {
  if (!env.googleClientId || !env.googleClientSecret)
    throw new AppError(
      503,
      "GOOGLE_CLIENT_MISSING",
      "Isi GOOGLE_CLIENT_ID dan GOOGLE_CLIENT_SECRET pada environment server.",
    );
  const state = randomToken();
  await pool.query(
    "INSERT INTO crm_lh.oauth_states(state_hash,actor_id,session_id,expires_at) VALUES($1,$2,$3,now()+interval '10 minutes')",
    [hashToken(state), c.get("user").id, c.get("session").id],
  );
  // Existing folder was chosen by its owner. Full Drive scope is needed to access
  // that pre-existing folder; server operations are restricted to this CRM root.
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: env.googleClientId,
    redirect_uri: env.googleRedirect,
    response_type: "code",
    scope: "https://www.googleapis.com/auth/drive",
    access_type: "offline",
    prompt: "consent",
    state,
  }).toString();
  await audit({
    requestId: c.get("requestId"),
    actor: c.get("user"),
    action: "drive.connect.start",
    module: "integrations",
  });
  return c.json({ url: url.toString() });
});
driveRoutes.get("/callback", requireAdmin, async (c) => {
  const state = c.req.query("state"),
    code = c.req.query("code");
  if (!state || !code)
    return c.redirect("/admin/configuration?drive=cancelled");
  const stateRow = await pool.query(
    "DELETE FROM crm_lh.oauth_states WHERE state_hash=$1 AND actor_id=$2 AND session_id=$3 AND provider='google_drive' AND expires_at>now() RETURNING state_hash",
    [hashToken(state), c.get("user").id, c.get("session").id],
  );
  if (!stateRow.rowCount)
    throw new AppError(
      403,
      "OAUTH_STATE_INVALID",
      "Sesi koneksi tidak valid. Mulai lagi dari Integrasi.",
    );
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      code,
      client_id: env.googleClientId,
      client_secret: env.googleClientSecret,
      redirect_uri: env.googleRedirect,
      grant_type: "authorization_code",
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok)
    throw new AppError(
      502,
      "OAUTH_FAILED",
      "Google Drive tidak dapat dihubungkan.",
    );
  const tokens = (await response.json()) as any;
  if (!tokens.refresh_token)
    throw new AppError(
      422,
      "OFFLINE_TOKEN_REQUIRED",
      "Izin offline diperlukan. Hubungkan ulang dengan consent.",
    );
  const rootId =
    env.driveFolder ||
    (await folder("CRM Sales LH", "root", tokens.access_token));
  const root = await driveFetch(
    `files/${rootId}?fields=id,mimeType,capabilities(canAddChildren)`,
    {},
    tokens.access_token,
  );
  const rootMeta = (await root.json()) as any;
  if (
    rootMeta.mimeType !== "application/vnd.google-apps.folder" ||
    !rootMeta.capabilities?.canAddChildren
  )
    throw new AppError(
      422,
      "DRIVE_FOLDER_INVALID",
      "Folder tujuan tidak tersedia atau tidak dapat ditulis.",
    );
  const existingFolders = await driveFetch(
    `files?q=${encodeURIComponent(`'${rootId}' in parents and mimeType='application/vnd.google-apps.folder' and trashed=false`)}&fields=files(id,name)&pageSize=100`,
    {},
    tokens.access_token,
  );
  const list = ((await existingFolders.json()) as any).files,
    folders: Record<string, string> = {};
  for (const [key, name] of Object.entries({
    documents: "01_Dokumen_Proyek",
    imports: "02_Arsip_Impor",
    exports: "03_Ekspor",
    backups: "04_Backup",
  }))
    folders[key] =
      list.find((f: any) => f.name === name)?.id ||
      (await folder(name, rootId, tokens.access_token));
  await tx(async (db) => {
    await db.query(
      "INSERT INTO crm_lh.integrations(provider,encrypted_credentials,metadata) VALUES('google_drive',$1,$2) ON CONFLICT(provider) DO UPDATE SET encrypted_credentials=excluded.encrypted_credentials,metadata=excluded.metadata,updated_at=now()",
      [
        encrypt(
          JSON.stringify({
            refreshToken: tokens.refresh_token,
            accessToken: tokens.access_token,
            expiresAt: Date.now() + tokens.expires_in * 1000,
          }),
        ),
        JSON.stringify({ rootId, folders }),
      ],
    );
    await audit(
      {
        requestId: c.get("requestId"),
        actor: c.get("user"),
        action: "drive.connect.complete",
        module: "integrations",
        detail: { rootId },
      },
      db,
    );
  });
  return c.redirect("/admin/configuration?drive=connected");
});
driveRoutes.post("/upload", async (c) => {
  const body = await c.req.parseBody(),
    recordId = z.uuid().parse(body.recordId),
    file = body.file;
  if (!(file instanceof File))
    throw new AppError(422, "FILE_REQUIRED", "Pilih file untuk diunggah.");
  const actor = { user: c.get("user"), requestId: c.get("requestId") },
    record = await recordById(recordId, actor);
  if (!canWriteModule(actor.user.role, record.type))
    throw new AppError(
      403,
      "FILE_FORBIDDEN",
      "Kamu tidak boleh mengunggah ke data ini.",
    );
  if (record.archived_at)
    throw new AppError(
      422,
      "RECORD_ARCHIVED",
      "Pulihkan arsip sebelum mengunggah file.",
    );
  const limit = (await setting<number>("files.maxUploadMB")) * 1024 * 1024;
  if (file.size > limit || !file.size)
    throw new AppError(
      422,
      "FILE_SIZE",
      "File kosong atau melebihi batas ukuran workspace.",
    );
  return c.json(
    await uploadDrive(
      Buffer.from(await file.arrayBuffer()),
      file.name,
      file.type || "application/octet-stream",
      "document",
      recordId,
      actor.user,
      actor.requestId,
    ),
    201,
  );
});
driveRoutes.get("/files/:id/download", async (c) => {
  const { rows } = await pool.query("SELECT * FROM crm_lh.files WHERE id=$1", [
    z.uuid().parse(c.req.param("id")),
  ]);
  const f = rows[0];
  if (!f) throw new AppError(404, "FILE_NOT_FOUND", "File tidak ditemukan.");
  if (
    c.get("user").accountType === "intern" &&
    !f.record_id &&
    f.actor_id !== c.get("user").id
  )
    throw new AppError(
      403,
      "INTERN_SCOPE",
      "Arsip ekspor akun lain tidak dapat diakses.",
    );
  if (f.record_id)
    await recordById(f.record_id, {
      user: c.get("user"),
      requestId: c.get("requestId"),
    });
  else if (f.category === "backup") {
    await requireAdmin(c, async () => {});
  } else if (f.category.startsWith("report:")) {
    if (
      (f.category === "report:finance" &&
        !["Lead", "Admin", "Analyst", "Manager", "Viewer"].includes(
          c.get("user").role,
        )) ||
      (c.get("user").accountType === "intern" &&
        f.actor_id !== c.get("user").id)
    )
      throw new AppError(
        403,
        "FILE_FORBIDDEN",
        "Tidak memiliki akses ke laporan ini.",
      );
  } else if (f.category.startsWith("import:")) {
    const module = f.category.slice(7);
    if (module === "configuration") {
      await requireAdmin(c, async () => {});
    } else if (!canWriteModule(c.get("user").role, module as ModuleKey))
      throw new AppError(
        403,
        "FILE_FORBIDDEN",
        "Tidak memiliki akses ke arsip impor ini.",
      );
  } else if (
    f.category.startsWith("export:") &&
    !canAccessModule(c.get("user").role, f.category.slice(7) as ModuleKey)
  )
    throw new AppError(
      403,
      "FILE_FORBIDDEN",
      "Tidak memiliki akses ke ekspor ini.",
    );
  else if (
    !f.category.startsWith("export:") &&
    !["Lead", "Analyst", "Manager"].includes(c.get("user").role)
  )
    throw new AppError(
      403,
      "FILE_FORBIDDEN",
      "Tidak memiliki akses ke berkas ini.",
    );
  const res = await driveFetch(`files/${f.drive_id}?alt=media`);
  await audit({
    requestId: c.get("requestId"),
    actor: c.get("user"),
    action: "file.download",
    module: "files",
    target: f.id,
  });
  return new Response(res.body, {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
    },
  });
});
