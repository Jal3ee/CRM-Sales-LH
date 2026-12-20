import { calendarRoutes } from "./calendar";
import { fonnteRoutes } from "./fonnte";
import { withHealth } from "./opportunity-health";
import { projectRoutes, projectDetail } from "./project-workspace";
import { Hono } from "hono";
import { secureHeaders } from "hono/secure-headers";
import { bodyLimit } from "hono/body-limit";
import { randomUUID } from "node:crypto";
import { z, ZodError } from "zod";
import { pool } from "./db";
import { env } from "./env";
import { AppError, type AppEnv } from "./context";
import { authRoutes, requireAuth } from "./auth";
import { adminRoutes } from "./admin";
import { importRoutes } from "./imports";
import { driveRoutes, uploadDrive, driveStatus } from "./drive";
import { routingRoutes } from "./lead-routing";
import { audit } from "./audit";
import ExcelJS from "exceljs";
import { MODULES, getModule } from "../shared/modules";
import {
  ROLES,
  canAccessModule,
  canFinance,
  canAdmin,
  type ModuleKey,
} from "../shared/permissions";
import { setting } from "./settings";
import { normalizePhone } from "../shared/crm-fields";
import * as records from "./records";
import { transitionPotential, handover, archiveRecord } from "./pipeline";
import { recordFilter } from "./query";
import { reportData, dashboardData } from "./analytics";
import { editFinancial, voidInvoice } from "./financial-edit";
export const app = new Hono<AppEnv>();
app.use(
  "*",
  secureHeaders({
    contentSecurityPolicy: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", "data:"],
      connectSrc: ["'self'"],
      fontSrc: ["'self'"],
      frameAncestors: ["'none'"],
    },
    strictTransportSecurity: env.production
      ? "max-age=31536000; includeSubDomains"
      : false,
  }),
);
app.use(
  "/api/*",
  bodyLimit({
    maxSize: 21 * 1024 * 1024,
    onError: (c) =>
      c.json(
        {
          error: {
            code: "PAYLOAD_TOO_LARGE",
            message: "Ukuran permintaan terlalu besar.",
          },
        },
        413,
      ),
  }),
);
app.use("/api/*", async (c, next) => {
  const started = Date.now();
  c.set("requestId", randomUUID());
  c.header("Cache-Control", "no-store");
  c.header("X-Request-Id", c.get("requestId"));
  if (
    !["GET", "HEAD", "OPTIONS"].includes(c.req.method) &&
    c.req.header("origin") !== new URL(env.origin).origin
  )
    throw new AppError(
      403,
      "ORIGIN_FORBIDDEN",
      "Asal permintaan tidak diizinkan.",
    );
  await next();
  if (c.req.path.startsWith("/api/v1/") && c.get("user"))
    await audit({
      requestId: c.get("requestId"),
      actor: c.get("user"),
      action: `request.${c.req.method.toLowerCase()}`,
      module: c.req.path.split("/")[3] || "app",
      target: c.req.path.split("/")[4],
      result: c.res.status >= 400 ? "failed" : "success",
      duration: Date.now() - started,
    });
});
app.get("/api/health/live", (c) =>
  c.json({ ok: true, service: "crm-sales-lh" }),
);
app.get("/api/public", async (c) => {
  try {
    return c.json({
      name: await setting<string>("workspace.name"),
      databaseReady: true,
      storage: "Google Drive",
      roles: [...ROLES],
    });
  } catch {
    return c.json({
      name: "CRM Sales LH",
      databaseReady: false,
      storage: "Google Drive",
      roles: [],
    });
  }
});
app.route("/api/auth", authRoutes);
app.use("/api/v1/*", requireAuth);
app.route("/api/v1/calendar", calendarRoutes);
app.route("/api/v1/fonnte", fonnteRoutes);
app.route("/api/v1/projects", projectRoutes);
app.get("/api/v1/catalog", async (c) =>
  c.json({
    products: await setting<string[]>("master.products"),
    sources: await setting<string[]>("master.sources"),
    channels: await setting<string[]>("master.channels"),
    industries: await setting<string[]>("master.industries"),
    cities: await setting<string[]>("master.cities"),
    funnels: await setting<string[]>("master.funnels"),
    sourceDirections: await setting<string[]>("master.sourceDirections"),
    lossReasons: await setting<string[]>("master.lossReasons"),
    stages: await setting<string[]>("pipeline.stages"),
    users: (
      await pool.query(
        "SELECT id,name,email,role,account_type FROM crm_lh.users WHERE active AND (access_expires_at IS NULL OR access_expires_at>now()) AND ($1::uuid IS NULL OR id=$1) ORDER BY name",
        [c.get("user").accountType === "intern" ? c.get("user").id : null],
      )
    ).rows,
    salespeople: (
      await pool.query(
        "SELECT id,name,email,active,role FROM crm_lh.users WHERE ($1::uuid IS NULL OR id=$1) ORDER BY name",
        [c.get("user").accountType === "intern" ? c.get("user").id : null],
      )
    ).rows,
    workspaceName: await setting<string>("workspace.name"),
    timezone: await setting<string>("workspace.timezone"),
    defaultTheme: await setting<string>("appearance.defaultTheme"),
    invoicePrefix: await setting<string>("finance.invoicePrefix"),
    defaultTermDays: await setting<number>("finance.defaultTermDays"),
    reportDays: await setting<number>("reports.defaultDays"),
  }),
);
app.get("/api/v1/search", async (c) => {
  const q = (c.req.query("q") || "").trim().slice(0, 200);
  if (q.length < 2) return c.json({ items: [] });
  const { params, where } = await recordFilter({ q }, c.get("user"));
  const result = await pool.query(
    `SELECT r.id,r.type,r.code,r.title,r.company,r.status FROM crm_lh.records r WHERE ${where} ORDER BY r.updated_at DESC LIMIT 25`,
    params,
  );
  return c.json({ items: result.rows });
});
app.get("/api/v1/reports", async (c) => {
  return c.json(await reportData(c.req.query(), c.get("user")));
});
app.get("/api/v1/dashboard", async (c) => {
  return c.json(await dashboardData(c.get("user")));
});
app.get("/api/v1/records/:type", async (c) => {
  const type = c.req.param("type") as ModuleKey;
  if (!getModule(type))
    throw new AppError(404, "MODULE_NOT_FOUND", "Modul tidak ditemukan.");
  if (!canAccessModule(c.get("user").role, type))
    throw new AppError(
      403,
      "MODULE_FORBIDDEN",
      "Role kamu tidak memiliki akses ke modul ini.",
    );
  const { f, params, where, order } = await recordFilter(
      c.req.query(),
      c.get("user"),
      type,
    ),
    { page, limit } = f;
  const count = await pool.query(
    `SELECT count(*)::int AS n FROM crm_lh.records r WHERE ${where}`,
    params,
  );
  const result = await pool.query(
    `SELECT r.*,u.name AS owner_name,coalesce(p.settled,0)::text AS settled,(r.amount-coalesce(p.settled,0))::text AS balance,(r.outcome='open' AND r.sla_due_at<now()) AS sla_overdue FROM crm_lh.records r JOIN crm_lh.users u ON u.id=r.owner_id LEFT JOIN (SELECT invoice_id,sum(amount) AS settled FROM crm_lh.allocations GROUP BY invoice_id) p ON p.invoice_id=r.id WHERE ${where} ORDER BY ${order} LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, limit, (page - 1) * limit],
  );
  return c.json({
    items: (await withHealth(result.rows)).map((r) =>
      records.sanitizeRecordForRole(r, c.get("user").role),
    ),
    total: count.rows[0].n,
    page,
    limit,
  });
});
app.get("/api/v1/records-duplicates", async (c) => {
  const rawTypes = String(c.req.query("types") || "")
    .split(",")
    .map((s) => s.trim())
    .filter((s): s is ModuleKey => s === "leads" || s === "outbound");
  const items = await records.findRecordDuplicates(pool, {
    company: String(c.req.query("company") || ""),
    email: String(c.req.query("email") || ""),
    phone: String(c.req.query("phone") || ""),
    excludeId: String(c.req.query("excludeId") || ""),
    types: rawTypes.length ? rawTypes : ["leads", "outbound"],
  });
  return c.json({ items });
});
app.get("/api/v1/record/:id", async (c) => {
  const actor = { user: c.get("user"), requestId: c.get("requestId") },
    r = await records.recordById(c.req.param("id"), actor);
  const timeline = await pool.query(
    "SELECT e.*,u.name AS actor_name FROM crm_lh.record_events e LEFT JOIN crm_lh.users u ON u.id=e.actor_id WHERE e.record_id=$1 ORDER BY e.created_at DESC LIMIT 100",
    [r.id],
  );
  const files = await pool.query(
    "SELECT id,name,mime_type,byte_size,para_category,para_path,department_scope,para_tags,archived_at,created_at FROM crm_lh.files WHERE record_id=$1 ORDER BY created_at DESC",
    [r.id],
  );
  const allowed = MODULES.filter(
    (m) =>
      canAccessModule(actor.user.role, m.key) &&
      !(
        actor.user.accountType === "intern" &&
        ["deals", "deal-admin", "receivables"].includes(m.key)
      ),
  ).map((m) => m.key);
  const linked = await pool.query(
    "SELECT id,code,type,title,company,status,outcome FROM crm_lh.records WHERE id<>$1 AND type=ANY($2::text[]) AND (lead_id=$1 OR opportunity_id=$1 OR deal_id=$1 OR id=$3 OR id=$4 OR id=$5) ORDER BY created_at LIMIT 100",
    [r.id, allowed, r.lead_id, r.opportunity_id, r.deal_id],
  );
  let payments: any[] = [];
  if (r.type === "receivables") {
    r.settled = await records.balance(pool, r.id);
    r.balance = (
      await pool.query("SELECT ($1::numeric-$2::numeric)::text AS n", [
        r.amount,
        r.settled,
      ])
    ).rows[0].n;
    payments = (
      await pool.query(
        "SELECT a.*,p.reference,p.received_on,u.name AS actor_name,(SELECT id FROM crm_lh.allocations x WHERE x.reversal_of=a.id) AS reversed_by FROM crm_lh.allocations a JOIN crm_lh.payments p ON p.id=a.payment_id JOIN crm_lh.users u ON u.id=a.actor_id WHERE a.invoice_id=$1 ORDER BY a.created_at DESC",
        [r.id],
      )
    ).rows;
  }
  return c.json({
    record: r,
    stages: (
      await pool.query(
        "SELECT h.*,u.name AS actor_name,old_owner.name AS from_owner_name,new_owner.name AS to_owner_name FROM crm_lh.stage_history h LEFT JOIN crm_lh.users u ON u.id=h.actor_id LEFT JOIN crm_lh.users old_owner ON old_owner.id=h.from_owner LEFT JOIN crm_lh.users new_owner ON new_owner.id=h.to_owner WHERE h.record_id=$1 ORDER BY h.record_version DESC,h.occurred_at DESC,h.id DESC LIMIT 200",
        [r.id],
      )
    ).rows,
    ...(r.type === "potential" ? await projectDetail(r.id) : {}),
    timeline: timeline.rows,
    files: files.rows,
    linked: linked.rows,
    payments,
  });
});
app.post("/api/v1/records/:type", async (c) =>
  c.json(
    await records.createRecord(
      c.req.param("type") as ModuleKey,
      await c.req.json(),
      { user: c.get("user"), requestId: c.get("requestId") },
    ),
    201,
  ),
);
app.patch("/api/v1/record/:id", async (c) =>
  c.json(
    await records.updateRecord(c.req.param("id"), await c.req.json(), {
      user: c.get("user"),
      requestId: c.get("requestId"),
    }),
  ),
);
app.post("/api/v1/record/:id/stage", async (c) =>
  c.json(
    await transitionPotential(c.req.param("id"), await c.req.json(), {
      user: c.get("user"),
      requestId: c.get("requestId"),
    }),
  ),
);
app.post("/api/v1/record/:id/financial-details", async (c) =>
  c.json(
    await editFinancial(c.req.param("id"), await c.req.json(), {
      user: c.get("user"),
      requestId: c.get("requestId"),
    }),
  ),
);
app.post("/api/v1/record/:id/void", async (c) =>
  c.json(
    await voidInvoice(c.req.param("id"), await c.req.json(), {
      user: c.get("user"),
      requestId: c.get("requestId"),
    }),
  ),
);
app.post("/api/v1/record/:id/handover", async (c) =>
  c.json(
    await handover(c.req.param("id"), await c.req.json(), {
      user: c.get("user"),
      requestId: c.get("requestId"),
    }),
  ),
);
app.post("/api/v1/record/:id/archive", async (c) =>
  c.json(
    await archiveRecord(c.req.param("id"), await c.req.json(), {
      user: c.get("user"),
      requestId: c.get("requestId"),
    }),
  ),
);
app.post("/api/v1/record/:id/restore", async (c) =>
  c.json(
    await archiveRecord(
      c.req.param("id"),
      await c.req.json(),
      { user: c.get("user"), requestId: c.get("requestId") },
      true,
    ),
  ),
);
app.get("/api/v1/pipeline", async (c) => {
  const { params, where, order } = await recordFilter(
    c.req.query(),
    c.get("user"),
    "potential",
  );
  const counts = (
    await pool.query(
      `SELECT status,count(*)::int AS n FROM crm_lh.records r WHERE ${where} GROUP BY status`,
      params,
    )
  ).rows;
  const items = (
    await pool.query(
      `SELECT * FROM (SELECT r.id,r.code,r.type,r.title,r.company,r.status,r.outcome,r.amount,r.owner_id,u.name AS owner_name,r.version,r.entered_at,r.stage_entered_at,r.sla_due_at,r.stage_sla_hours,r.handover_at,r.closed_at,r.updated_at,jsonb_build_object('temperature',r.data->'temperature','products',r.data->'products','nextAction',r.data->'nextAction') AS data,row_number() OVER(PARTITION BY r.status ORDER BY ${order}) AS rank FROM crm_lh.records r JOIN crm_lh.users u ON u.id=r.owner_id WHERE ${where}) cards WHERE rank<=20`,
      params,
    )
  ).rows;
  return c.json({
    stages: [
      ...new Set([
        ...(await setting<string[]>("pipeline.stages")),
        "Deal",
        "Lost Deal",
        "Rejected",
        ...counts.map((r) => r.status),
      ]),
    ],
    counts,
    items: await withHealth(items),
    pageSize: 20,
  });
});
app.get("/api/v1/pipeline/movement", async (c) => {
  const { params, where } = await recordFilter(
    c.req.query(),
    c.get("user"),
    "potential",
  );
  const activity = String(c.req.query("activity") || "all");
  const activityClause =
    activity === "active"
      ? "AND r.outcome='open' AND r.archived_at IS NULL"
      : activity === "inactive"
        ? "AND r.outcome<>'open'"
        : "";
  const items = (
    await pool.query(
      `SELECT r.id,r.code,r.type,r.title,r.company,r.status,r.outcome,r.amount,r.owner_id,u.name AS owner_name,r.version,r.entered_at,r.stage_entered_at,r.handover_at,r.closed_at,r.lost_at,r.rejected_at,r.archived_at,r.updated_at,jsonb_build_object('temperature',r.data->'temperature','products',r.data->'products','nextAction',r.data->'nextAction') AS data FROM crm_lh.records r JOIN crm_lh.users u ON u.id=r.owner_id WHERE ${where} ${activityClause} ORDER BY r.updated_at DESC LIMIT 200`,
      params,
    )
  ).rows;
  const ids = items.map((r) => r.id);
  const historyRows = ids.length
    ? (
        await pool.query(
          `SELECT h.id,h.record_id,h.from_stage,h.to_stage,h.from_temperature,h.to_temperature,h.to_outcome,h.occurred_at,h.elapsed_seconds,h.reason,h.source,u.name AS actor_name FROM crm_lh.stage_history h LEFT JOIN crm_lh.users u ON u.id=h.actor_id WHERE h.record_id = ANY($1::uuid[]) ORDER BY h.occurred_at ASC, h.record_version ASC, h.id ASC`,
          [ids],
        )
      ).rows
    : [];
  const historyByRecord: Record<string, any[]> = {};
  for (const h of historyRows) {
    if (!historyByRecord[h.record_id]) historyByRecord[h.record_id] = [];
    historyByRecord[h.record_id].push(h);
  }
  return c.json({ items, historyByRecord });
});
app.post("/api/v1/record/:id/promote", async (c) => {
  const b = z
    .object({ target: z.string(), title: z.string().max(500).default("") })
    .parse(await c.req.json());
  return c.json(
    await records.promoteRecord(
      c.req.param("id"),
      b.target as ModuleKey,
      b.title,
      { user: c.get("user"), requestId: c.get("requestId") },
      c.req.header("idempotency-key") || "",
    ),
  );
});
app.post("/api/v1/outbound/bulk", async (c) =>
  c.json(
    await records.bulkOutbound(await c.req.json(), {
      user: c.get("user"),
      requestId: c.get("requestId"),
    }),
  ),
);
app.post("/api/v1/record/:id/won", async (c) =>
  c.json(
    await records.won(
      c.req.param("id"),
      await c.req.json(),
      { user: c.get("user"), requestId: c.get("requestId") },
      c.req.header("idempotency-key") || "",
    ),
  ),
);
app.post("/api/v1/record/:id/outcome", async (c) =>
  c.json(
    await records.closePotential(c.req.param("id"), await c.req.json(), {
      user: c.get("user"),
      requestId: c.get("requestId"),
    }),
  ),
);
app.post("/api/v1/record/:id/quick-whatsapp", async (c) =>
  c.json(
    await records.quickWhatsappActivity(
      c.req.param("id"),
      await c.req.json().catch(() => ({})),
      { user: c.get("user"), requestId: c.get("requestId") },
    ),
  ),
);
app.post("/api/v1/record/:id/checklist", async (c) =>
  c.json(
    await records.updateChecklist(c.req.param("id"), await c.req.json(), {
      user: c.get("user"),
      requestId: c.get("requestId"),
    }),
  ),
);
app.post("/api/v1/record/:id/issue", async (c) =>
  c.json(
    await records.issueInvoice(
      c.req.param("id"),
      { user: c.get("user"), requestId: c.get("requestId") },
      c.req.header("idempotency-key") || "",
    ),
  ),
);
app.post("/api/v1/record/:id/payment", async (c) =>
  c.json(
    await records.receivePayment(
      c.req.param("id"),
      await c.req.json(),
      { user: c.get("user"), requestId: c.get("requestId") },
      c.req.header("idempotency-key") || "",
    ),
  ),
);
app.post("/api/v1/allocations/:id/reverse", async (c) =>
  c.json(
    await records.reverseAllocation(
      z.uuid().parse(c.req.param("id")),
      await c.req.json(),
      { user: c.get("user"), requestId: c.get("requestId") },
      c.req.header("idempotency-key") || "",
    ),
  ),
);
app.post("/api/v1/records/:type/export", async (c) => {
  const type = c.req.param("type") as ModuleKey;
  if (!getModule(type) || !canAccessModule(c.get("user").role, type))
    throw new AppError(
      403,
      "EXPORT_FORBIDDEN",
      "Tidak memiliki akses ke ekspor ini.",
    );
  const { params, where, order } = await recordFilter(
    await c.req.json(),
    c.get("user"),
    type,
  );
  const rows = await pool.query(
    `SELECT r.code,r.title,r.company,r.status,r.outcome,r.amount,r.currency,r.due_on,r.entered_at,r.entered_on,r.entered_week,r.entered_week_year,r.handover_at,r.closed_at,r.lost_at,r.rejected_at,r.sla_due_at,r.data->>'temperature' AS temperature,u.name AS salesperson,h.stagnant_days,h.rotten_days,h.last_activity_at,h.stagnant,h.rotten FROM crm_lh.records r JOIN crm_lh.users u ON u.id=r.owner_id LEFT JOIN crm_lh.opportunity_health h ON h.id=r.id WHERE ${where} ORDER BY ${order} LIMIT 10001`,
    params,
  );
  if (rows.rowCount! > 10000)
    throw new AppError(
      422,
      "EXPORT_LIMIT",
      "Ekspor dibatasi 10.000 record. Persempit pencarian atau status.",
    );
  const escape = (v: unknown) =>
    `"${String(v ?? "")
      .replace(/^[=+\-@]/, "'$&")
      .replaceAll('"', '""')}"`;
  const keys = [
    "code",
    "title",
    "company",
    "status",
    "outcome",
    "amount",
    "currency",
    "due_on",
    "entered_at",
    "entered_on",
    "entered_week",
    "entered_week_year",
    "handover_at",
    "closed_at",
    "lost_at",
    "rejected_at",
    "sla_due_at",
    "temperature",
    "salesperson",
    "stagnant_days",
    "rotten_days",
    "last_activity_at",
    "stagnant",
    "rotten",
  ];
  const csv =
    "\uFEFF" +
    [
      keys.join(","),
      ...rows.rows.map((row) =>
        keys
          .map((k) =>
            escape(row[k] instanceof Date ? row[k].toISOString() : row[k]),
          )
          .join(","),
      ),
    ].join("\r\n");
  const file = await uploadDrive(
    Buffer.from(csv),
    `${type}-${new Date().toISOString().slice(0, 10)}.csv`,
    "text/csv",
    `export:${type}`,
    null,
    c.get("user"),
    c.get("requestId"),
  );
  return c.json(file);
});
app.post("/api/v1/reports/export", async (c) => {
  const result = await reportData(await c.req.json(), c.get("user"));
  const rows = result.salespeople,
    keys = [
      "name",
      "role",
      "leads",
      "potential",
      "won",
      "lost",
      "rejected",
      "handovers",
      "overdue",
      "stagnant",
      "rotten",
      "won_value",
      "avg_cycle_hours",
    ];
  const esc = (v: unknown) =>
    `"${String(v ?? "")
      .replace(/^[=+\-@]/, "'$&")
      .replaceAll('"', '""')}"`;
  const csv =
    "\uFEFF" +
    [
      keys.join(","),
      ...rows.map((r) => keys.map((k) => esc(r[k])).join(",")),
    ].join("\r\n");
  return c.json(
    await uploadDrive(
      Buffer.from(csv),
      `salesperson-report-${new Date().toISOString().slice(0, 10)}.csv`,
      "text/csv",
      canFinance(c.get("user").role) ? "report:finance" : "report:general",
      null,
      c.get("user"),
      c.get("requestId"),
    ),
  );
});
app.post("/api/v1/records/:type/export-xlsx", async (c) => {
  const type = c.req.param("type") as ModuleKey;
  const mod = getModule(type);
  if (!mod || !canAccessModule(c.get("user").role, type))
    throw new AppError(
      403,
      "EXPORT_FORBIDDEN",
      "Tidak memiliki akses ke ekspor ini.",
    );
  const { params, where, order } = await recordFilter(
    await c.req.json().catch(() => ({})),
    c.get("user"),
    type,
  );
  const rows = await pool.query(
    `SELECT r.code,r.title,r.company,r.status,r.outcome,r.amount,r.currency,r.due_on,r.entered_at,r.entered_on,r.entered_week,r.entered_week_year,r.handover_at,r.closed_at,r.lost_at,r.rejected_at,r.sla_due_at,r.data,u.name AS salesperson,h.stagnant_days,h.rotten_days,h.last_activity_at,h.stagnant,h.rotten,(SELECT (r.amount - coalesce(sum(a.amount),0))::text FROM crm_lh.allocations a WHERE a.invoice_id=r.id) AS balance FROM crm_lh.records r JOIN crm_lh.users u ON u.id=r.owner_id LEFT JOIN crm_lh.opportunity_health h ON h.id=r.id WHERE ${where} ORDER BY ${order} LIMIT 10001`,
    params,
  );
  if (rows.rowCount! > 10000)
    throw new AppError(
      422,
      "EXPORT_LIMIT",
      "Ekspor dibatasi 10.000 record. Persempit pencarian atau status.",
    );
  const wb = new ExcelJS.Workbook();
  wb.creator = "CRM Sales LH";
  const ws = wb.addWorksheet(mod.label.slice(0, 31));
  const safeStr = (v: unknown) =>
    String(v ?? "").replace(/^[=+\-@]/, "'$&");
  const baseCols: Array<{ header: string; key: string; width: number }> = [
    { header: "Kode", key: "code", width: 15 },
    { header: "Perusahaan", key: "company", width: 28 },
    { header: "Subjek / Proyek", key: "title", width: 30 },
    { header: "Status", key: "status", width: 18 },
    { header: "Outcome", key: "outcome", width: 14 },
    { header: "PIC Internal", key: "salesperson", width: 20 },
    { header: "Nilai (Rp)", key: "amount", width: 18 },
    ...(type === "receivables"
      ? [
          { header: "ID Tanam", key: "plantingId", width: 16 },
          { header: "Termin", key: "paymentTerm", width: 18 },
          { header: "Piutang", key: "receivableLabel", width: 16 },
          { header: "Pajak (Rp)", key: "taxAmount", width: 16 },
          { header: "Sisa Saldo (Rp)", key: "balance", width: 18 },
          { header: "Status KPI Lag", key: "lagStatus", width: 16 },
          { header: "Bulan Payment", key: "paymentMonth", width: 16 },
          { header: "Kualitas Next Action", key: "agingActionQuality", width: 22 },
        ]
      : type === "documents"
        ? [
            { header: "Jenis Dokumen", key: "documentType", width: 18 },
            { header: "Jenis Request", key: "requestType", width: 28 },
            { header: "Tgl Request", key: "requestedOn", width: 15 },
            { header: "Tgl Dikirim Admin", key: "sentOn", width: 17 },
          ]
        : [
            { header: "Intensity", key: "temperature", width: 14 },
            { header: "Rotten Days", key: "rotten_days", width: 14 },
          ]),
    { header: "Jatuh Tempo / Tindak Lanjut", key: "due_on", width: 18 },
    { header: "Tanggal Masuk", key: "entered_on", width: 16 },
    { header: "Week", key: "week", width: 12 },
    { header: "Next Action", key: "nextAction", width: 28 },
    { header: "Catatan", key: "notes", width: 36 },
  ];
  ws.columns = baseCols;
  ws.getRow(1).font = { bold: true };
  for (const r of rows.rows) {
    const d = (r.data || {}) as Record<string, unknown>;
    ws.addRow({
      code: safeStr(r.code),
      company: safeStr(r.company),
      title: safeStr(r.title),
      status: safeStr(r.status),
      outcome: safeStr(r.outcome),
      salesperson: safeStr(r.salesperson),
      amount: r.amount !== null ? Number(r.amount) : null,
      plantingId: safeStr(d.plantingId),
      paymentTerm: safeStr(d.paymentTerm),
      receivableLabel: safeStr(d.receivableLabel),
      taxAmount: d.taxAmount ? Number(d.taxAmount) : null,
      balance: r.balance !== null && r.balance !== undefined ? Number(r.balance) : null,
      lagStatus: safeStr(d.lagStatus),
      paymentMonth: safeStr(d.paymentMonth),
      agingActionQuality: safeStr(d.agingActionQuality),
      documentType: safeStr(d.documentType),
      requestType: safeStr(d.requestType),
      requestedOn: safeStr(d.requestedOn),
      sentOn: safeStr(d.sentOn),
      temperature: safeStr(d.temperature),
      rotten_days: r.rotten_days ?? null,
      due_on: r.due_on ? String(r.due_on).slice(0, 10) : "",
      entered_on: r.entered_on ? String(r.entered_on).slice(0, 10) : "",
      week:
        r.entered_week_year && r.entered_week
          ? `${r.entered_week_year}-${r.entered_week}`
          : "",
      nextAction: safeStr(d.nextAction),
      notes: safeStr(d.notes),
    });
  }
  const buf = Buffer.from(await wb.xlsx.writeBuffer());
  const filename = `${type}-${new Date().toISOString().slice(0, 10)}.xlsx`;
  await audit({
    requestId: c.get("requestId"),
    actor: c.get("user"),
    action: "record.export.xlsx",
    module: type,
    detail: { rows: rows.rowCount },
  });
  return new Response(buf, {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
});
app.post("/api/v1/reports/export-xlsx", async (c) => {
  const result = await reportData(
    await c.req.json().catch(() => ({})),
    c.get("user"),
  );
  const wb = new ExcelJS.Workbook();
  wb.creator = "CRM Sales LH";
  const ws = wb.addWorksheet("Kinerja Salesperson");
  ws.columns = [
    { header: "Nama", key: "name", width: 24 },
    { header: "Role", key: "role", width: 12 },
    { header: "Leads", key: "leads", width: 10 },
    { header: "Potential", key: "potential", width: 12 },
    { header: "Won", key: "won", width: 10 },
    { header: "Lost", key: "lost", width: 10 },
    { header: "Rejected", key: "rejected", width: 12 },
    { header: "Handovers", key: "handovers", width: 12 },
    { header: "Overdue", key: "overdue", width: 10 },
    { header: "Stagnant", key: "stagnant", width: 10 },
    { header: "Rotten", key: "rotten", width: 10 },
    { header: "Nilai Won (Rp)", key: "won_value", width: 18 },
    { header: "Avg Cycle (Jam)", key: "avg_cycle_hours", width: 16 },
  ];
  ws.getRow(1).font = { bold: true };
  for (const r of result.salespeople) {
    ws.addRow({
      ...r,
      won_value: r.won_value !== null ? Number(r.won_value) : 0,
    });
  }
  const buf = Buffer.from(await wb.xlsx.writeBuffer());
  const filename = `laporan-sales-${new Date().toISOString().slice(0, 10)}.xlsx`;
  await audit({
    requestId: c.get("requestId"),
    actor: c.get("user"),
    action: "report.export.xlsx",
    module: "reports",
    detail: { rows: result.salespeople.length },
  });
  return new Response(buf, {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
});
app.get("/api/v1/notifications", async (c) => {
  const allowed = MODULES.filter((m) =>
    canAccessModule(c.get("user").role, m.key),
  ).map((m) => m.key);
  const [items, unread] = await Promise.all([
    pool.query(
      "SELECT n.*,r.type FROM crm_lh.notifications n LEFT JOIN crm_lh.records r ON r.id=n.record_id WHERE n.user_id=$1 AND (r.type IS NULL OR r.type=ANY($2::text[])) ORDER BY n.created_at DESC LIMIT 50",
      [c.get("user").id, allowed],
    ),
    pool.query(
      "SELECT count(*)::int AS n FROM crm_lh.notifications n LEFT JOIN crm_lh.records r ON r.id=n.record_id WHERE n.user_id=$1 AND n.read_at IS NULL AND (r.type IS NULL OR r.type=ANY($2::text[]))",
      [c.get("user").id, allowed],
    ),
  ]);
  return c.json({
    items: items.rows,
    unreadCount: unread.rows[0]?.n ?? 0,
  });
});
app.post("/api/v1/notifications/:id/read", async (c) => {
  await pool.query(
    "UPDATE crm_lh.notifications SET read_at=now() WHERE id=$1 AND user_id=$2",
    [z.uuid().parse(c.req.param("id")), c.get("user").id],
  );
  return c.json({ ok: true });
});
app.post("/api/v1/notifications/read-all", async (c) => {
  await pool.query(
    "UPDATE crm_lh.notifications SET read_at=now() WHERE user_id=$1 AND read_at IS NULL",
    [c.get("user").id],
  );
  return c.json({ ok: true });
});
app.get("/api/v1/saved-views", async (c) => {
  const module = z.string().trim().min(1).max(30).parse(c.req.query("module"));
  const rows = await pool.query(
    "SELECT id,module,name,filters,is_default,created_at FROM crm_lh.saved_views WHERE user_id=$1 AND module=$2 ORDER BY is_default DESC, created_at ASC",
    [c.get("user").id, module],
  );
  return c.json({ items: rows.rows });
});
app.post("/api/v1/saved-views", async (c) => {
  const b = z
    .object({
      module: z.string().trim().min(1).max(30),
      name: z.string().trim().min(1).max(60),
      filters: z.record(z.string(), z.string().max(200)),
      isDefault: z.boolean().default(false),
    })
    .parse(await c.req.json());
  if (!getModule(b.module))
    throw new AppError(404, "MODULE_NOT_FOUND", "Module not found.");
  const count = await pool.query(
    "SELECT count(*)::int AS n FROM crm_lh.saved_views WHERE user_id=$1 AND module=$2",
    [c.get("user").id, b.module],
  );
  if (count.rows[0].n >= 20)
    throw new AppError(422, "VIEW_LIMIT", "Maximum 20 saved views per module.");
  if (b.isDefault) {
    await pool.query(
      "UPDATE crm_lh.saved_views SET is_default=false WHERE user_id=$1 AND module=$2",
      [c.get("user").id, b.module],
    );
  }
  const id = randomUUID();
  const row = await pool.query(
    "INSERT INTO crm_lh.saved_views(id,user_id,module,name,filters,is_default) VALUES($1,$2,$3,$4,$5,$6) RETURNING id,module,name,filters,is_default,created_at",
    [id, c.get("user").id, b.module, b.name, JSON.stringify(b.filters), b.isDefault],
  );
  return c.json(row.rows[0], 201);
});
app.delete("/api/v1/saved-views/:id", async (c) => {
  await pool.query(
    "DELETE FROM crm_lh.saved_views WHERE id=$1 AND user_id=$2",
    [z.uuid().parse(c.req.param("id")), c.get("user").id],
  );
  return c.json({ ok: true });
});
app.post("/api/v1/usage/heartbeat", async (c) => {
  const b = z
    .object({
      activeSeconds: z.number().int().min(1).max(60),
      interactions: z.number().int().min(1).max(500),
      module: z
        .string()
        .trim()
        .max(40)
        .regex(/^[a-z0-9_-]+$/i)
        .default("dashboard"),
    })
    .strict()
    .parse(await c.req.json());
  const zone = await setting<string>("workspace.timezone");
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(
    new Date(),
  );
  await pool.query(
    `INSERT INTO crm_lh.user_daily_usage(user_id,usage_day,active_seconds,interaction_count,first_active_at,last_active_at,module_breakdown)
     VALUES($1,$2::date,$3,$4,now(),now(),jsonb_build_object($5::text,$3::int))
     ON CONFLICT(user_id,usage_day) DO UPDATE SET
       active_seconds=least(86400,crm_lh.user_daily_usage.active_seconds+$3),
       interaction_count=crm_lh.user_daily_usage.interaction_count+$4,
       last_active_at=now(),
       module_breakdown=jsonb_set(
         crm_lh.user_daily_usage.module_breakdown,
         ARRAY[$5::text],
         to_jsonb(coalesce((crm_lh.user_daily_usage.module_breakdown->>$5)::int,0)+$3),
         true
       )`,
    [c.get("user").id, day, b.activeSeconds, b.interactions, b.module],
  );
  return c.json({ ok: true, day });
});
app.post("/api/v1/client-actions", async (c) => {
  const b = z
    .object({
      action: z.enum([
        "page.view",
        "theme.change",
        "form.cancel",
        "filter.apply",
        "view.change",
      ]),
      module: z.string().max(80),
    })
    .strict()
    .parse(await c.req.json());
  await audit({
    requestId: c.get("requestId"),
    actor: c.get("user"),
    action: b.action,
    module: b.module,
    source: "client",
  });
  return c.json({ ok: true });
});
app.route("/api/v1/drive", driveRoutes);
app.route("/api/v1/routing", routingRoutes);
app.route("/api/v1/imports", importRoutes);
app.route("/api/v1/admin", adminRoutes);
app.notFound((c) =>
  c.json(
    {
      error: {
        code: "NOT_FOUND",
        message: "Halaman atau endpoint tidak ditemukan.",
        requestId: c.get("requestId"),
      },
    },
    404,
  ),
);
app.onError(async (error, c) => {
  let status = 500,
    code = "INTERNAL_ERROR",
    message = "Layanan belum dapat memproses permintaan. Coba lagi.";
  let fieldErrors: Record<string, string> = {};
  if (error instanceof AppError) {
    status = error.status;
    code = error.code;
    message = error.message;
  } else if (error instanceof SyntaxError) {
    status = 400;
    code = "INVALID_JSON";
    message = "Format permintaan tidak valid.";
  } else if (error instanceof ZodError) {
    status = 422;
    code = "VALIDATION_ERROR";
    message = "Periksa kembali data yang diisi.";
    fieldErrors = Object.fromEntries(
      error.issues.map((i) => [
        i.path.join("."),
        !/^(Invalid|Too |Unrecognized)/.test(i.message)
          ? i.message
          : i.code === "invalid_type"
            ? "Lengkapi field ini dengan nilai yang sesuai."
            : i.code === "invalid_format"
              ? "Format nilai tidak sesuai. Periksa kembali."
              : i.code === "too_small"
                ? "Nilai belum memenuhi batas minimum."
                : i.code === "too_big"
                  ? "Nilai melebihi batas maksimum."
                  : "Pilih nilai yang sesuai dengan ketentuan.",
      ]),
    );
  } else if (
    (error as any).code === "23514" &&
    /BANT_REQUIRED|bant_meaningful/.test(error.message)
  ) {
    status = 422;
    code = "BANT_REQUIRED";
    message =
      "Lengkapi Budget, Authority, Needs dan Timeline sebelum Warm/Hot atau Deal.";
  } else if ((error as any).code === "23505") {
    status = 409;
    code = "DUPLICATE";
    message = "Data dengan identitas atau referensi ini sudah digunakan.";
  } else if (
    ["ECONNREFUSED", "ENOTFOUND", "ETIMEDOUT", "ECONNRESET"].includes(
      (error as any).code,
    ) ||
    /timeout|connection|database/i.test(error.message)
  ) {
    status = 503;
    code = "DATABASE_UNAVAILABLE";
    message = "Koneksi database belum tersedia. Coba lagi nanti.";
  }
  try {
    await audit({
      requestId: c.get("requestId") || randomUUID(),
      actor: c.get("user"),
      action: `request.${c.req.method.toLowerCase()}`,
      module: c.req.path.split("/")[3] || "auth",
      result: status === 403 ? "denied" : "failed",
      detail: { code, status },
    });
  } catch {
    console.error(
      JSON.stringify({
        requestId: c.get("requestId"),
        code: "AUDIT_SINK_UNAVAILABLE",
      }),
    );
  }
  if (status >= 500)
    console.error(
      JSON.stringify({
        requestId: c.get("requestId"),
        code,
        errorCode: (error as any).code || "UNEXPECTED",
      }),
    );
  return c.json(
    { error: { code, message, fieldErrors, requestId: c.get("requestId") } },
    status as any,
  );
});
