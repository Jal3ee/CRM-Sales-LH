import { Hono } from "hono";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { pool, tx } from "./db";
import { AppError, type AppEnv } from "./context";
import { requireAdmin } from "./auth";
import { audit } from "./audit";
import { SETTINGS } from "../shared/settings";
import { ROLES, ADMIN_ROLES } from "../shared/permissions";
import { effectiveSettings, setting } from "./settings";
import { randomToken, hashToken } from "./security";
import { env } from "./env";
import { runDailyBackup } from "./backups";
import { seedDummyDataset, clearDummyDataset } from "./seed-dummy";
export const adminRoutes = new Hono<AppEnv>();
adminRoutes.use("*", requireAdmin);
adminRoutes.get("/backups", async (c) =>
  c.json({
    keyReady: /^[a-f0-9]{64}$/i.test(process.env.BACKUP_ENCRYPTION_KEY || ""),
    schedule: `Harian ${String(await setting<number>("operations.backupHour")).padStart(2, "0")}:00 ${await setting<string>("workspace.timezone")} · pemeriksaan tiap jam + catch-up`,
    items: (
      await pool.query(
        "SELECT id,backup_day,status,started_at,finished_at,file_id,record_count,encrypted_bytes,error_code FROM crm_lh.backup_runs ORDER BY backup_day DESC LIMIT 30",
      )
    ).rows,
  }),
);
adminRoutes.post("/backups", async (c) => {
  requireRecent(c);
  if (!["Lead", "Manager"].includes(c.get("user").role))
    throw new AppError(
      403,
      "BACKUP_FORBIDDEN",
      "Menjalankan backup memerlukan Lead / Manager.",
    );
  return c.json(await runDailyBackup(c.get("user").id));
});
function requireRecent(c: any) {
  const at = c.get("session").elevated_at;
  if (!at || Date.now() - new Date(at).getTime() > 5 * 60_000)
    throw new AppError(
      403,
      "REAUTH_REQUIRED",
      "Verifikasi ulang MFA sebelum mengubah pengaturan atau akun.",
    );
}
adminRoutes.get("/overview", async (c) => {
  const r = await pool.query(
    `SELECT (SELECT count(*)::int FROM crm_lh.users WHERE active) AS users,(SELECT count(*)::int FROM crm_lh.action_logs WHERE created_at>now()-interval '24 hours') AS actions,(SELECT count(*)::int FROM crm_lh.action_logs WHERE result IN ('failed','denied') AND created_at>now()-interval '24 hours') AS errors,(SELECT count(*)::int FROM crm_lh.files) AS files`,
  );
  return c.json(r.rows[0]);
});
adminRoutes.get("/users", async (c) =>
  c.json({
    items: (
      await pool.query(
        "SELECT u.id,u.username,u.name,u.email,u.role,u.active,u.mfa_enabled,u.created_at,u.account_type,u.mentor_id,u.access_expires_at,m.name AS mentor_name FROM crm_lh.users u LEFT JOIN crm_lh.users m ON m.id=u.mentor_id ORDER BY u.created_at",
      )
    ).rows,
  }),
);
adminRoutes.post("/users", async (c) => {
  requireRecent(c);
  const b = z
    .object({
      username: z
        .string()
        .trim()
        .min(3)
        .max(80)
        .regex(/^[a-zA-Z0-9._-]+$/),
      name: z.string().trim().min(1).max(160),
      email: z.email().optional(),
      role: z.enum(ROLES),
      accountType: z.enum(["permanent", "intern"]).default("permanent"),
      mentorId: z.uuid().optional(),
      accessExpiresAt: z.iso.datetime({ offset: true }).optional(),
    })
    .strict()
    .parse(await c.req.json());
  const token = randomToken(),
    id = randomUUID();
  await tx(async (db) => {
    if (b.accountType === "intern") {
      if (
        !["QL", "CL", "BD"].includes(b.role) ||
        !b.mentorId ||
        !b.accessExpiresAt ||
        new Date(b.accessExpiresAt).getTime() <= Date.now()
      )
        throw new AppError(
          422,
          "INTERN_INVALID",
          "Magang memerlukan role QL/CL/BD, pembimbing aktif, dan tanggal kedaluwarsa di masa depan.",
        );
      if (
        !(
          await db.query(
            "SELECT 1 FROM crm_lh.users WHERE id=$1 AND active AND account_type='permanent' AND role IN ('CL','BD','Lead','Manager')",
            [b.mentorId],
          )
        ).rowCount
      )
        throw new AppError(
          422,
          "MENTOR_INVALID",
          "Pilih pembimbing tetap yang aktif.",
        );
    }
    await db.query(
      "INSERT INTO crm_lh.users(id,username,name,email,role,active,account_type,mentor_id,access_expires_at) VALUES($1,$2,$3,$4,$5,false,$6,$7,$8)",
      [
        id,
        b.username,
        b.name,
        b.email || null,
        b.role,
        b.accountType,
        b.mentorId || null,
        b.accessExpiresAt || null,
      ],
    );
    await db.query(
      "INSERT INTO crm_lh.invitations(id,user_id,token_hash,purpose,expires_at) VALUES($1,$2,$3,'activate',now()+interval '24 hours')",
      [randomUUID(), id, hashToken(token)],
    );
    await audit(
      {
        requestId: c.get("requestId"),
        actor: c.get("user"),
        action: "user.invite",
        module: "users",
        target: id,
        detail: { role: b.role },
      },
      db,
    );
  });
  return c.json(
    { id, activationUrl: `${env.origin}/activate?token=${token}` },
    201,
  );
});
adminRoutes.patch("/users/:id", async (c) => {
  requireRecent(c);
  const id = z.uuid().parse(c.req.param("id")),
    b = z
      .object({
        role: z.enum(ROLES),
        active: z.boolean(),
        name: z.string().trim().min(1).max(160).optional(),
        username: z
          .string()
          .trim()
          .min(3)
          .max(80)
          .regex(/^[a-zA-Z0-9._-]+$/)
          .optional(),
        email: z.email().nullable().optional(),
        mentorId: z.uuid().optional(),
        accessExpiresAt: z.iso.datetime({ offset: true }).optional(),
      })
      .strict()
      .parse(await c.req.json());
  await tx(async (db) => {
    await db.query("LOCK TABLE crm_lh.users IN SHARE ROW EXCLUSIVE MODE");
    const rows = await db.query("SELECT * FROM crm_lh.users WHERE id=$1", [id]);
    if (!rows.rowCount)
      throw new AppError(404, "USER_NOT_FOUND", "User tidak ditemukan.");
    if (rows.rows[0].account_type === "intern") {
      if (!["QL", "CL", "BD"].includes(b.role))
        throw new AppError(
          422,
          "INTERN_INVALID",
          "Role magang dibatasi QL/CL/BD.",
        );
      if (
        b.accessExpiresAt &&
        new Date(b.accessExpiresAt).getTime() <= Date.now()
      )
        throw new AppError(
          422,
          "INTERN_INVALID",
          "Tanggal kedaluwarsa harus di masa depan.",
        );
      if (
        b.mentorId &&
        (b.mentorId === id ||
          !(
            await db.query(
              "SELECT 1 FROM crm_lh.users WHERE id=$1 AND active AND account_type='permanent' AND role IN ('CL','BD','Lead','Manager')",
              [b.mentorId],
            )
          ).rowCount)
      )
        throw new AppError(
          422,
          "MENTOR_INVALID",
          "Pilih pembimbing tetap yang aktif.",
        );
    }
    if (
      (!b.active || !ADMIN_ROLES.includes(b.role)) &&
      rows.rows[0].active &&
      ADMIN_ROLES.includes(rows.rows[0].role)
    ) {
      const n = await db.query(
        "SELECT count(*)::int AS n FROM crm_lh.users WHERE active AND (access_expires_at IS NULL OR access_expires_at>now()) AND role=ANY($1::text[]) AND id<>$2",
        [ADMIN_ROLES, id],
      );
      if (n.rows[0].n === 0)
        throw new AppError(
          422,
          "LAST_ADMIN",
          "Minimal satu Lead, Analyst, atau Manager harus tetap aktif.",
        );
    }
    await db.query(
      "UPDATE crm_lh.users SET role=$1,active=$2,name=coalesce($4,name),mentor_id=coalesce($5,mentor_id),access_expires_at=coalesce($6,access_expires_at),username=coalesce($7,username),email=CASE WHEN $8::boolean THEN $9 ELSE email END,auth_version=auth_version+1,updated_at=now() WHERE id=$3",
      [
        b.role,
        b.active,
        id,
        b.name || null,
        b.mentorId || null,
        b.accessExpiresAt || null,
        b.username || null,
        Object.hasOwn(b, "email"),
        b.email || null,
      ],
    );
    await db.query("DELETE FROM crm_lh.sessions WHERE user_id=$1", [id]);
    await audit(
      {
        requestId: c.get("requestId"),
        actor: c.get("user"),
        action: "user.access.update",
        module: "users",
        target: id,
        detail: b,
      },
      db,
    );
  });
  return c.json({ ok: true });
});
adminRoutes.post("/users/:id/reset", async (c) => {
  requireRecent(c);
  const id = z.uuid().parse(c.req.param("id")),
    token = randomToken();
  await tx(async (db) => {
    if (
      !(await db.query("SELECT 1 FROM crm_lh.users WHERE id=$1", [id])).rowCount
    )
      throw new AppError(404, "USER_NOT_FOUND", "User tidak ditemukan.");
    await db.query(
      "UPDATE crm_lh.invitations SET used_at=now() WHERE user_id=$1 AND used_at IS NULL",
      [id],
    );
    await db.query(
      "INSERT INTO crm_lh.invitations(id,user_id,token_hash,purpose,expires_at) VALUES($1,$2,$3,'reset',now()+interval '30 minutes')",
      [randomUUID(), id, hashToken(token)],
    );
    await db.query("DELETE FROM crm_lh.sessions WHERE user_id=$1", [id]);
    await audit(
      {
        requestId: c.get("requestId"),
        actor: c.get("user"),
        action: "user.reset.issue",
        module: "users",
        target: id,
      },
      db,
    );
  });
  return c.json({
    activationUrl: `${env.origin}/reset-password?token=${token}`,
  });
});
adminRoutes.get("/logs", async (c) => {
  const page = Math.max(1, Math.min(100000, Number(c.req.query("page")) || 1)),
    limit = 50;
  const params: unknown[] = [],
    clauses: string[] = [];
  for (const [query, column] of [
    ["module", "l.module"],
    ["result", "l.result"],
    ["actor", "l.actor_id"],
    ["request", "l.request_id"],
  ] as const) {
    const v = c.req.query(query);
    if (v) {
      params.push(v);
      clauses.push(`${column}::text=$${params.length}`);
    }
  }
  const search = (c.req.query("q") || "").trim().slice(0, 200);
  if (search) {
    params.push(`%${search}%`);
    clauses.push(
      `(l.action ILIKE $${params.length} OR l.module ILIKE $${params.length} OR l.request_id::text ILIKE $${params.length} OR l.actor_id IN (SELECT id FROM crm_lh.users WHERE name ILIKE $${params.length} OR username ILIKE $${params.length}))`,
    );
  }
  for (const [query, operator] of [
    ["from", ">="],
    ["to", "<"],
  ] as const) {
    const value = c.req.query(query);
    if (value) {
      z.iso.date().parse(value);
      params.push(value);
      clauses.push(
        `l.created_at ${operator} ($${params.length}::date ${query === "to" ? "+ interval '1 day'" : ""})`,
      );
    }
  }
  const ascending = c.req.query("direction") === "asc";
  const where = clauses.length ? "WHERE " + clauses.join(" AND ") : "";
  const counts = await pool.query(
    `SELECT count(*)::int AS n FROM crm_lh.action_logs l ${where}`,
    params,
  );
  const rows = await pool.query(
    `SELECT l.*,u.name AS actor_name FROM crm_lh.action_logs l LEFT JOIN crm_lh.users u ON u.id=l.actor_id ${where} ORDER BY l.created_at ${ascending ? "ASC" : "DESC"},l.id ${ascending ? "ASC" : "DESC"} LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, limit, (page - 1) * limit],
  );
  return c.json({ items: rows.rows, total: counts.rows[0].n, page, limit });
});
adminRoutes.get("/settings", async (c) =>
  c.json({
    definitions: SETTINGS.map(({ schema, ...s }) => s),
    values: await effectiveSettings(),
  }),
);
adminRoutes.post("/settings/:key", async (c) => {
  requireRecent(c);
  const key = c.req.param("key"),
    def = SETTINGS.find((s) => s.key === key);
  if (!def)
    throw new AppError(404, "SETTING_NOT_FOUND", "Pengaturan tidak ditemukan.");
  const body = z
    .object({
      value: z.unknown(),
      version: z.number().int().nonnegative(),
      reason: z.string().trim().min(5).max(500),
    })
    .strict()
    .parse(await c.req.json());
  const value = def.schema.parse(body.value);
  await tx(async (db) => {
    await db.query(
      "INSERT INTO crm_lh.settings(key,value,version) VALUES($1,$2,0) ON CONFLICT DO NOTHING",
      [key, JSON.stringify(def.defaultValue)],
    );
    const current = (
      await db.query("SELECT * FROM crm_lh.settings WHERE key=$1 FOR UPDATE", [
        key,
      ])
    ).rows[0];
    if (current.version !== body.version)
      throw new AppError(
        409,
        "VERSION_CONFLICT",
        "Pengaturan telah diubah. Muat ulang untuk melihat versi terbaru.",
      );
    await db.query(
      "UPDATE crm_lh.settings SET value=$1,version=version+1,updated_by=$2,updated_at=now() WHERE key=$3",
      [JSON.stringify(value), c.get("user").id, key],
    );
    await db.query(
      "INSERT INTO crm_lh.setting_versions(id,key,value,version,reason,actor_id) VALUES($1,$2,$3,$4,$5,$6)",
      [
        randomUUID(),
        key,
        JSON.stringify(value),
        current.version + 1,
        body.reason,
        c.get("user").id,
      ],
    );
    await audit(
      {
        requestId: c.get("requestId"),
        actor: c.get("user"),
        action: "configuration.publish",
        module: "configuration",
        target: key,
        detail: {
          before: current.value,
          after: value,
          version: current.version + 1,
        },
      },
      db,
    );
  });
  return c.json({ ok: true });
});
adminRoutes.get("/settings/:key/history", async (c) =>
  c.json({
    items: (
      await pool.query(
        "SELECT s.*,u.name AS actor_name FROM crm_lh.setting_versions s JOIN crm_lh.users u ON u.id=s.actor_id WHERE s.key=$1 ORDER BY s.version DESC",
        [c.req.param("key")],
      )
    ).rows,
  }),
);
adminRoutes.get("/usage", async (c) => {
  const days = Math.max(1, Math.min(90, Number(c.req.query("days")) || 14));
  const userId = c.req.query("userId") || "";
  if (userId) z.uuid().parse(userId);
  const zone = await setting<string>("workspace.timezone");
  const todayStr = new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(
    new Date(),
  );
  const summary = await pool.query(
    `SELECT u.id,u.name,u.username,u.role,u.account_type,u.active,
       coalesce(sum(d.active_seconds) FILTER(WHERE d.usage_day=$1::date),0)::int AS today_seconds,
       coalesce(sum(d.interaction_count) FILTER(WHERE d.usage_day=$1::date),0)::int AS today_interactions,
       coalesce(sum(d.active_seconds) FILTER(WHERE d.usage_day>=$1::date - interval '6 days'),0)::int AS week_seconds,
       coalesce(sum(d.active_seconds) FILTER(WHERE d.usage_day>=$1::date - ($2::int - 1) * interval '1 day'),0)::int AS period_seconds,
       coalesce(sum(d.interaction_count) FILTER(WHERE d.usage_day>=$1::date - ($2::int - 1) * interval '1 day'),0)::int AS period_interactions,
       count(d.usage_day) FILTER(WHERE d.active_seconds>0 AND d.usage_day>=$1::date - ($2::int - 1) * interval '1 day')::int AS active_days,
       max(d.last_active_at) AS last_active_at
     FROM crm_lh.users u
     LEFT JOIN crm_lh.user_daily_usage d ON d.user_id=u.id
     WHERE ($3::text='' OR u.id=$3::uuid)
     GROUP BY u.id,u.name,u.username,u.role,u.account_type,u.active
     ORDER BY today_seconds DESC, period_seconds DESC, u.name ASC`,
    [todayStr, days, userId],
  );
  const history = await pool.query(
    `SELECT d.user_id,u.name,u.username,u.role,u.account_type,
       d.usage_day::text AS usage_day,d.active_seconds,d.interaction_count,
       d.first_active_at,d.last_active_at,d.module_breakdown
     FROM crm_lh.user_daily_usage d
     JOIN crm_lh.users u ON u.id=d.user_id
     WHERE d.usage_day>=$1::date - ($2::int - 1) * interval '1 day'
       AND ($3::text='' OR d.user_id=$3::uuid)
     ORDER BY d.usage_day DESC, d.active_seconds DESC, u.name ASC
     LIMIT 500`,
    [todayStr, days, userId],
  );
  return c.json({
    today: todayStr,
    days,
    timezone: zone,
    users: summary.rows,
    history: history.rows,
  });
});
adminRoutes.post("/seed-dummy", async (c) => {
  requireRecent(c);
  if (!["Lead", "Manager"].includes(c.get("user").role))
    throw new AppError(403, "ADMIN_ONLY", "Only Lead or Manager can seed dummy data.");
  const res = await tx((db) => seedDummyDataset(db, c.get("user").id));
  return c.json(res);
});
adminRoutes.delete("/seed-dummy", async (c) => {
  requireRecent(c);
  if (!["Lead", "Manager"].includes(c.get("user").role))
    throw new AppError(403, "ADMIN_ONLY", "Only Lead or Manager can clear dummy data.");
  const res = await tx((db) => clearDummyDataset(db));
  return c.json(res);
});
