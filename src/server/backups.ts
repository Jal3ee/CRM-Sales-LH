import {
  randomUUID,
  randomBytes,
  createCipheriv,
  createDecipheriv,
  createHash,
} from "node:crypto";
import { gzipSync, gunzipSync } from "node:zlib";
import { readFile, readdir } from "node:fs/promises";
import { resolve } from "node:path";
import { pool, schemaName, type DB } from "./db";
import { AppError } from "./context";
import { setting } from "./settings";
import { uploadDrive, readDriveFileBytes } from "./drive";
import { audit } from "./audit";
export const EXCLUDED_BACKUP_TABLES = new Set([
  "sessions",
  "oauth_states",
  "command_keys",
  "auth_attempts",
  "invitations",
  "import_leases",
  "backup_runs",
  "user_daily_usage",
]);
export type Snapshot = {
  format: "crm-sales-lh";
  version: 1;
  sourceSchema: string;
  createdAt: string;
  tables: Record<string, Record<string, any>[]>;
  dependencies: Record<string, string[]>;
  sequence: string;
  migrations: { name: string; sql: string }[];
  recordCount: number;
};
function key() {
  const v = process.env.BACKUP_ENCRYPTION_KEY || "";
  if (!/^[a-f0-9]{64}$/i.test(v))
    throw new AppError(
      503,
      "BACKUP_KEY_MISSING",
      "Konfigurasi BACKUP_ENCRYPTION_KEY pada environment server.",
    );
  return Buffer.from(v, "hex");
}
export function packBackup(snapshot: Snapshot) {
  const json = Buffer.from(JSON.stringify(snapshot));
  if (json.length > 100 * 1024 * 1024)
    throw new AppError(
      422,
      "BACKUP_SIZE",
      "Backup melebihi batas 100 MB. Hubungi pengelola untuk backup streaming.",
    );
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key(), iv),
    encrypted = Buffer.concat([cipher.update(gzipSync(json)), cipher.final()]);
  return Buffer.concat([
    Buffer.from("CRMLHBK1"),
    iv,
    cipher.getAuthTag(),
    encrypted,
  ]);
}
export function unpackBackup(bytes: Buffer): Snapshot {
  if (bytes.length < 37 || bytes.subarray(0, 8).toString() !== "CRMLHBK1")
    throw new AppError(422, "BACKUP_FORMAT", "Format backup tidak valid.");
  try {
    const decipher = createDecipheriv(
      "aes-256-gcm",
      key(),
      bytes.subarray(8, 20),
    );
    decipher.setAuthTag(bytes.subarray(20, 36));
    const data = JSON.parse(
      gunzipSync(
        Buffer.concat([decipher.update(bytes.subarray(36)), decipher.final()]),
        { maxOutputLength: 100 * 1024 * 1024 },
      ).toString(),
    );
    if (
      data.format !== "crm-sales-lh" ||
      data.version !== 1 ||
      !data.tables?.users ||
      !data.tables?.records ||
      !Array.isArray(data.migrations)
    )
      throw new Error("invalid");
    return data;
  } catch (e) {
    if (e instanceof AppError) throw e;
    throw new AppError(
      422,
      "BACKUP_INVALID",
      "Backup rusak atau kunci dekripsi tidak cocok.",
    );
  }
}
export async function captureSnapshot(): Promise<Snapshot> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const names = (
      await client.query(
        "SELECT table_name FROM information_schema.tables WHERE table_schema=$1 AND table_type='BASE TABLE' ORDER BY table_name",
        [schemaName],
      )
    ).rows
      .map((r) => r.table_name as string)
      .filter((n) => !EXCLUDED_BACKUP_TABLES.has(n));
    if (names.some((n) => !/^[_a-z0-9]+$/.test(n)))
      throw new AppError(500, "BACKUP_SCHEMA", "Nama tabel tidak valid.");
    const tables: Snapshot["tables"] = {};
    let size = 0;
    for (const name of names) {
      // pg returns numeric/int8 as strings; unlike to_jsonb, this preserves exact money.
      const rows = (await client.query(`SELECT * FROM crm_lh."${name}"`)).rows;
      size += Buffer.byteLength(JSON.stringify(rows));
      if (size > 100 * 1024 * 1024)
        throw new AppError(
          422,
          "BACKUP_SIZE",
          "Data backup melebihi batas 100 MB.",
        );
      tables[name] = rows;
    }
    const relations = (
      await client.query(
        "SELECT c.relname AS child,p.relname AS parent FROM pg_constraint f JOIN pg_class c ON c.oid=f.conrelid JOIN pg_class p ON p.oid=f.confrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE f.contype='f' AND n.nspname=$1",
        [schemaName],
      )
    ).rows;
    const dependencies = Object.fromEntries(
      names.map((n) => [
        n,
        [
          ...new Set<string>(
            relations
              .filter(
                (r) =>
                  r.child === n && r.parent !== n && names.includes(r.parent),
              )
              .map((r) => r.parent),
          ),
        ],
      ]),
    );
    const sequence = String(
      (await client.query("SELECT last_value FROM crm_lh.record_codes")).rows[0]
        .last_value,
    );
    await client.query("COMMIT");
    const files = (await readdir(resolve("db")))
      .filter((n) => /^\d{3}_.*\.sql$/.test(n))
      .sort();
    const applied = new Set((tables.migrations || []).map((r) => r.name));
    const migrations = [];
    for (const name of files)
      if (applied.has(name.replace(/\.sql$/, "")))
        migrations.push({
          name,
          sql: await readFile(resolve("db", name), "utf8"),
        });
    return {
      format: "crm-sales-lh",
      version: 1,
      sourceSchema: schemaName,
      createdAt: new Date().toISOString(),
      tables,
      dependencies,
      sequence,
      migrations,
      recordCount: tables.records?.length || 0,
    };
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}
export async function restoreIsolated(snapshot: Snapshot, target: string) {
  if (!/^crm_lh_test_[a-z0-9]{8,24}$/.test(target))
    throw new AppError(
      422,
      "RESTORE_TARGET",
      "Restore drill hanya di schema test baru. Schema operasional tidak boleh ditimpa.",
    );
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    if (
      (
        await db.query(
          "SELECT 1 FROM information_schema.schemata WHERE schema_name=$1",
          [target],
        )
      ).rowCount
    )
      throw new AppError(409, "RESTORE_EXISTS", "Schema target sudah ada.");
    // DDL comes from this installed source, never from executable text inside an uploaded backup.
    for (const migration of snapshot.migrations) {
      if (!/^\d{3}_[a-z0-9_]+\.sql$/.test(migration.name))
        throw new AppError(
          422,
          "BACKUP_INVALID",
          "Versi schema backup tidak valid.",
        );
      const sql = await readFile(resolve("db", migration.name), "utf8");
      await db.query(sql.replace(/\bcrm_lh\b/g, target));
    }
    const names = Object.keys(snapshot.tables),
      pending = new Set(names),
      ordered: string[] = [];
    if (
      names.some(
        (n) => !/^[_a-z0-9]+$/.test(n) || EXCLUDED_BACKUP_TABLES.has(n),
      )
    )
      throw new AppError(
        422,
        "BACKUP_INVALID",
        "Daftar tabel backup tidak valid.",
      );
    while (pending.size) {
      const ready = [...pending].filter((n) =>
        (snapshot.dependencies[n] || []).every((d) => !pending.has(d)),
      );
      if (!ready.length)
        throw new AppError(
          422,
          "BACKUP_DEPENDENCY",
          "Dependensi tabel tidak dapat dipulihkan.",
        );
      for (const n of ready) {
        ordered.push(n);
        pending.delete(n);
      }
    }
    for (const name of ordered) {
      await db.query(`ALTER TABLE "${target}"."${name}" DISABLE TRIGGER USER`);
      if (snapshot.tables[name].length)
        await db.query(
          `INSERT INTO "${target}"."${name}" SELECT * FROM jsonb_populate_recordset(NULL::"${target}"."${name}",$1::jsonb)`,
          [JSON.stringify(snapshot.tables[name])],
        );
      await db.query(`ALTER TABLE "${target}"."${name}" ENABLE TRIGGER USER`);
    }
    await db.query(
      `SELECT setval('"${target}".record_codes',$1::bigint,true)`,
      [snapshot.sequence],
    );
    const count = (
      await db.query(`SELECT count(*)::int AS n FROM "${target}".records`)
    ).rows[0].n;
    if (count !== snapshot.recordCount)
      throw new AppError(
        422,
        "RESTORE_COUNT",
        "Jumlah record hasil restore tidak cocok.",
      );
    await db.query("COMMIT");
    return {
      schema: target,
      records: count,
      tables: ordered.length,
      sessionsRestored: false,
    };
  } catch (e) {
    await db.query("ROLLBACK");
    throw e;
  } finally {
    db.release();
  }
}
export async function runDailyBackup(
  actorId?: string,
  archive = uploadDrive,
  readback: (id: string) => Promise<Buffer> = readDriveFileBytes,
) {
  if (!(await setting<boolean>("operations.dailyBackup")))
    throw new AppError(
      422,
      "BACKUP_DISABLED",
      "Backup harian dinonaktifkan di Configuration.",
    );
  key();
  const zone = await setting<string>("workspace.timezone"),
    day = new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(
      new Date(),
    );
  const user = (
    await pool.query(
      "SELECT id,role FROM crm_lh.users WHERE active AND account_type='permanent' AND role IN ('Lead','Manager') AND ($1::uuid IS NULL OR id=$1) ORDER BY CASE role WHEN 'Manager' THEN 0 ELSE 1 END,id LIMIT 1",
      [actorId || null],
    )
  ).rows[0];
  if (!user)
    throw new AppError(
      403,
      "BACKUP_ACTOR",
      "Backup memerlukan Lead atau Manager aktif.",
    );
  const id = randomUUID(),
    requestId = randomUUID();
  const run = (
    await pool.query(
      "INSERT INTO crm_lh.backup_runs(id,backup_day,status,actor_id,lease_until) VALUES($1,$2,'running',$3,now()+interval '10 minutes') ON CONFLICT(backup_day) DO UPDATE SET id=excluded.id,status='running',started_at=now(),finished_at=NULL,actor_id=excluded.actor_id,lease_until=excluded.lease_until,error_code=NULL WHERE crm_lh.backup_runs.status='failed' OR crm_lh.backup_runs.status='running' AND crm_lh.backup_runs.lease_until<now() RETURNING *",
      [id, day, user.id],
    )
  ).rows[0];
  if (!run) {
    const current = (
      await pool.query("SELECT * FROM crm_lh.backup_runs WHERE backup_day=$1", [
        day,
      ])
    ).rows[0];
    return {
      id: current.id,
      status: current.status,
      alreadyScheduled: true,
      fileId: current.file_id,
    };
  }
  try {
    const snapshot = await captureSnapshot(),
      bytes = packBackup(snapshot),
      sha = createHash("sha256").update(bytes).digest("hex");
    const file = await archive(
      bytes,
      `CRM-LH-${day}-v1.crmbak`,
      "application/octet-stream",
      "backup",
      null,
      user,
      requestId,
    );
    const stored = await readback(file.id);
    if (createHash("sha256").update(stored).digest("hex") !== sha)
      throw new AppError(
        502,
        "BACKUP_HASH",
        "Verifikasi arsip Drive gagal; backup belum ditandai selesai.",
      );
    unpackBackup(stored);
    await pool.query(
      "UPDATE crm_lh.backup_runs SET status='completed',finished_at=now(),file_id=$1,record_count=$2,encrypted_bytes=$3,sha256=$4 WHERE id=$5",
      [file.id, snapshot.recordCount, bytes.length, sha, id],
    );
    await audit({
      requestId,
      actor: user,
      action: "backup.completed",
      module: "backups",
      target: id,
      source: actorId ? "api" : "scheduler",
      detail: { records: snapshot.recordCount, bytes: bytes.length },
    });
    return {
      id,
      status: "completed",
      fileId: file.id,
      records: snapshot.recordCount,
      encryptedBytes: bytes.length,
    };
  } catch (e) {
    const code = e instanceof AppError ? e.code : "BACKUP_FAILED";
    await pool.query(
      "UPDATE crm_lh.backup_runs SET status='failed',finished_at=now(),error_code=$1 WHERE id=$2",
      [code, id],
    );
    await audit({
      requestId,
      actor: user,
      action: "backup.failed",
      module: "backups",
      target: id,
      result: "failed",
      source: actorId ? "api" : "scheduler",
      detail: { code },
    });
    throw e;
  }
}
export async function verifyStoredBackup(runId: string) {
  const run = (
    await pool.query(
      "SELECT * FROM crm_lh.backup_runs WHERE id=$1 AND status='completed'",
      [runId],
    )
  ).rows[0];
  if (!run)
    throw new AppError(
      404,
      "BACKUP_NOT_FOUND",
      "Backup selesai tidak ditemukan.",
    );
  const bytes = await readDriveFileBytes(run.file_id);
  if (createHash("sha256").update(bytes).digest("hex") !== run.sha256)
    throw new AppError(422, "BACKUP_HASH", "Hash backup tidak cocok.");
  const snapshot = unpackBackup(bytes);
  return { run, snapshot };
}
export async function scheduledBackup() {
  const zone = await setting<string>("workspace.timezone"),
    hour = Number(
      new Intl.DateTimeFormat("en-GB", {
        timeZone: zone,
        hour: "2-digit",
        hourCycle: "h23",
      }).format(new Date()),
    );
  if (
    hour < (await setting<number>("operations.backupHour")) ||
    !(await setting<boolean>("operations.dailyBackup"))
  )
    return { status: "not_due" };
  return runDailyBackup();
}
export function startBackupScheduler() {
  let busy = false;
  async function tick() {
    if (busy || schemaName !== "crm_lh") return;
    busy = true;
    try {
      await scheduledBackup();
    } catch (e) {
      console.error(
        JSON.stringify({
          event: "backup.scheduler",
          code: e instanceof AppError ? e.code : "BACKUP_FAILED",
        }),
      );
    } finally {
      busy = false;
    }
  }
  const interval = setInterval(() => void tick(), 60 * 60 * 1000);
  interval.unref();
  void tick();
  return () => clearInterval(interval);
}
