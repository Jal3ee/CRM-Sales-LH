import { randomUUID } from "node:crypto";
import { Hono } from "hono";
import { z } from "zod";
import { pool, tx, type DB } from "./db";
import { AppError, type AppEnv, type AuthUser } from "./context";
import { canWriteModule, canAdmin } from "../shared/permissions";
import { audit } from "./audit";
import { actorContext } from "./pipeline";
type Actor = { user: AuthUser; requestId: string };
import {
  ROUTING_DESTINATIONS,
  ROUTING_STATUSES,
  LEAD_SEGMENTS,
} from "../shared/crm-fields";

export const routingRoutes = new Hono<AppEnv>();

async function sendRoutingNotification(
  db: DB,
  userId: string | null | undefined,
  title: string,
  body: string,
  recordId: string,
) {
  if (!userId) return;
  await db.query(
    "INSERT INTO crm_lh.notifications(id,user_id,title,body,record_id) VALUES($1,$2,$3,$4,$5)",
    [randomUUID(), userId, title, body, recordId],
  );
}

routingRoutes.get("/", async (c) => {
  const status = c.req.query("status") || "";
  const destination = c.req.query("destination") || "";
  const segment = c.req.query("segment") || "";
  const sla = c.req.query("sla") || "";
  const mine = c.req.query("mine") === "true";
  const q = (c.req.query("q") || "").trim();
  const user = c.get("user");

  const where: string[] = ["r.archived_at IS NULL"];
  const params: any[] = [];
  const add = (v: unknown) => {
    params.push(v);
    return `$${params.length}`;
  };

  if (status && ROUTING_STATUSES.includes(status as any)) {
    where.push(`lr.status = ${add(status)}`);
  }
  if (destination && ROUTING_DESTINATIONS.includes(destination as any)) {
    where.push(`lr.destination = ${add(destination)}`);
  }
  if (segment && LEAD_SEGMENTS.includes(segment as any)) {
    where.push(`lr.segment = ${add(segment)}`);
  }
  if (sla === "overdue") {
    where.push(
      `lr.sla_due_at < now() AND lr.status IN ('Pending','Sent','Rerouted')`,
    );
  } else if (sla === "ok") {
    where.push(
      `(lr.sla_due_at >= now() OR lr.status NOT IN ('Pending','Sent','Rerouted'))`,
    );
  }
  if (mine) {
    where.push(
      `(lr.assigned_to = ${add(user.id)} OR lr.routed_by = ${add(user.id)})`,
    );
  }
  if (q) {
    const p = add(`%${q}%`);
    where.push(
      `(r.company ILIKE ${p} OR r.code ILIKE ${p} OR coalesce(r.data->>'contact','') ILIKE ${p} OR coalesce(r.data->>'email','') ILIKE ${p} OR coalesce(lr.reason,'') ILIKE ${p})`,
    );
  }

  const sqlWhere = where.join(" AND ");
  const [rowsRes, countsRes] = await Promise.all([
    pool.query(
      `SELECT lr.*,
              r.code, r.type AS record_type, r.company, r.title, r.status AS record_status,
              r.owner_id, r.data,
              ou.name AS owner_name,
              rb.name AS routed_by_name,
              at_u.name AS assigned_to_name,
              ab.name AS acted_by_name,
              (lr.sla_due_at < now() AND lr.status IN ('Pending','Sent','Rerouted')) AS sla_overdue
       FROM crm_lh.lead_routings lr
       JOIN crm_lh.records r ON r.id = lr.record_id
       LEFT JOIN crm_lh.users ou ON ou.id = r.owner_id
       LEFT JOIN crm_lh.users rb ON rb.id = lr.routed_by
       LEFT JOIN crm_lh.users at_u ON at_u.id = lr.assigned_to
       LEFT JOIN crm_lh.users ab ON ab.id = lr.acted_by
       WHERE ${sqlWhere}
       ORDER BY
         CASE WHEN lr.status IN ('Pending','Sent','Rerouted') THEN 0 ELSE 1 END,
         lr.sla_due_at ASC,
         lr.updated_at DESC
       LIMIT 200`,
      params,
    ),
    pool.query(
      `SELECT
         count(*)::int AS total,
         count(*) FILTER (WHERE lr.status IN ('Pending','Sent'))::int AS pending,
         count(*) FILTER (WHERE lr.status = 'Accepted')::int AS accepted,
         count(*) FILTER (WHERE lr.status = 'Returned')::int AS returned,
         count(*) FILTER (WHERE lr.status = 'Rerouted')::int AS rerouted,
         count(*) FILTER (WHERE lr.status = 'Rejected')::int AS rejected,
         count(*) FILTER (WHERE lr.status = 'Nurture')::int AS nurture,
         count(*) FILTER (WHERE lr.sla_due_at < now() AND lr.status IN ('Pending','Sent','Rerouted'))::int AS overdue
       FROM crm_lh.lead_routings lr
       JOIN crm_lh.records r ON r.id = lr.record_id
       WHERE r.archived_at IS NULL`,
    ),
  ]);

  return c.json({
    items: rowsRes.rows,
    summary: countsRes.rows[0] || {
      total: 0,
      pending: 0,
      accepted: 0,
      returned: 0,
      rerouted: 0,
      rejected: 0,
      nurture: 0,
      overdue: 0,
    },
  });
});

routingRoutes.get("/:recordId/history", async (c) => {
  const recordId = z.uuid().parse(c.req.param("recordId"));
  const [routingRes, eventsRes] = await Promise.all([
    pool.query(
      `SELECT lr.*,
              rb.name AS routed_by_name,
              at_u.name AS assigned_to_name,
              ab.name AS acted_by_name
       FROM crm_lh.lead_routings lr
       LEFT JOIN crm_lh.users rb ON rb.id = lr.routed_by
       LEFT JOIN crm_lh.users at_u ON at_u.id = lr.assigned_to
       LEFT JOIN crm_lh.users ab ON ab.id = lr.acted_by
       WHERE lr.record_id = $1`,
      [recordId],
    ),
    pool.query(
      `SELECT e.*, u.name AS actor_name, au.name AS assigned_to_name
       FROM crm_lh.lead_routing_events e
       LEFT JOIN crm_lh.users u ON u.id = e.actor_id
       LEFT JOIN crm_lh.users au ON au.id = e.assigned_to
       WHERE e.record_id = $1
       ORDER BY e.created_at DESC
       LIMIT 100`,
      [recordId],
    ),
  ]);

  return c.json({
    routing: routingRes.rows[0] || null,
    events: eventsRes.rows,
  });
});

const RouteBody = z.object({
  destination: z.enum(["Sales", "Partnership", "Marketing"]),
  segment: z.enum(["B2B", "B2C", "Community/Institution"]).default("B2B"),
  assignedTo: z.uuid().nullable().optional(),
  slaHours: z.number().int().min(1).max(336).default(24),
  reason: z.string().trim().max(500).optional(),
  notes: z.string().trim().max(2000).optional(),
});

routingRoutes.post("/:recordId/route", async (c) => {
  const user = c.get("user");
  if (!canWriteModule(user.role, "leads")) {
    throw new AppError(403, "FORBIDDEN", "Tidak memiliki akses untuk routing lead.");
  }
  const recordId = z.uuid().parse(c.req.param("recordId"));
  const body = RouteBody.parse(await c.req.json());
  const actor: Actor = { user, requestId: c.get("requestId") };

  const result = await tx(async (db) => {
    const recRes = await db.query(
      "SELECT * FROM crm_lh.records WHERE id = $1 FOR UPDATE",
      [recordId],
    );
    const rec = recRes.rows[0];
    if (!rec || rec.archived_at) {
      throw new AppError(404, "RECORD_NOT_FOUND", "Lead tidak ditemukan atau sudah diarsipkan.");
    }
    if (!["leads", "outbound"].includes(rec.type)) {
      throw new AppError(422, "ROUTING_INVALID", "Hanya data All Leads atau Outbound yang dapat di-route.");
    }

    if (body.assignedTo) {
      const uRes = await db.query(
        "SELECT id FROM crm_lh.users WHERE id=$1 AND active=true",
        [body.assignedTo],
      );
      if (!uRes.rowCount) {
        throw new AppError(422, "ASSIGNEE_INVALID", "User penerima tidak aktif atau tidak ditemukan.");
      }
    }

    await actorContext(db, actor, "lead.route", body.reason || `Route to ${body.destination}`);

    const existing = (
      await db.query(
        "SELECT * FROM crm_lh.lead_routings WHERE record_id = $1 FOR UPDATE",
        [recordId],
      )
    ).rows[0];

    const slaDue = new Date(Date.now() + body.slaHours * 3600 * 1000);
    let routingId: string;

    if (existing) {
      routingId = existing.id;
      await db.query(
        `UPDATE crm_lh.lead_routings
         SET destination = $2,
             segment = $3,
             status = 'Sent',
             routed_by = $4,
             routed_at = now(),
             sla_due_at = $5,
             assigned_to = $6,
             acted_by = NULL,
             acted_at = NULL,
             reason = $7,
             notes = $8,
             version = version + 1,
             updated_at = now()
         WHERE id = $1`,
        [
          routingId,
          body.destination,
          body.segment,
          user.id,
          slaDue,
          body.assignedTo || null,
          body.reason || null,
          body.notes || null,
        ],
      );
    } else {
      routingId = randomUUID();
      await db.query(
        `INSERT INTO crm_lh.lead_routings(
           id, record_id, from_team, destination, segment, status,
           routed_by, routed_at, sla_due_at, assigned_to, reason, notes
         ) VALUES($1,$2,'Marketing',$3,$4,'Sent',$5,now(),$6,$7,$8,$9)`,
        [
          routingId,
          recordId,
          body.destination,
          body.segment,
          user.id,
          slaDue,
          body.assignedTo || null,
          body.reason || null,
          body.notes || null,
        ],
      );
    }

    await db.query(
      `INSERT INTO crm_lh.lead_routing_events(
         id, routing_id, record_id, action, from_destination, to_destination,
         from_status, to_status, actor_id, assigned_to, reason, notes
       ) VALUES($1,$2,$3,'route',$4,$5,$6,'Sent',$7,$8,$9,$10)`,
      [
        randomUUID(),
        routingId,
        recordId,
        existing?.destination || "Marketing",
        body.destination,
        existing?.status || null,
        user.id,
        body.assignedTo || null,
        body.reason || null,
        body.notes || null,
      ],
    );

    const nextData = {
      ...(rec.data || {}),
      routingDestination: body.destination,
      segment: body.segment,
      routingStatus: "Sent",
    };
    await db.query(
      "UPDATE crm_lh.records SET data = $2::jsonb, version = version + 1, updated_at = now() WHERE id = $1",
      [recordId, JSON.stringify(nextData)],
    );
    await db.query(
      "INSERT INTO crm_lh.record_events(id,record_id,actor_id,event_type,detail) VALUES($1,$2,$3,'lead.routed',$4::jsonb)",
      [
        randomUUID(),
        recordId,
        user.id,
        JSON.stringify({
          destination: body.destination,
          segment: body.segment,
          assignedTo: body.assignedTo || null,
          reason: body.reason || null,
        }),
      ],
    );

    if (body.assignedTo && body.assignedTo !== user.id) {
      await sendRoutingNotification(
        db,
        body.assignedTo,
        `Lead routed to ${body.destination}`,
        `${rec.company} (${rec.code}) assigned for ${body.segment} review.`,
        recordId,
      );
    }

    await audit(
      {
        requestId: actor.requestId,
        actor: user,
        action: "lead.route",
        module: "leads",
        target: recordId,
        detail: { destination: body.destination, segment: body.segment },
      },
      db,
    );

    return { routingId, status: "Sent", destination: body.destination };
  });

  return c.json(result);
});

const RoutingActionBody = z.object({
  action: z.enum(["accept", "reroute", "return", "reject", "nurture"]),
  destination: z.enum(["Sales", "Partnership", "Marketing"]).optional(),
  assignedTo: z.uuid().nullable().optional(),
  assignToSelf: z.boolean().optional(),
  reason: z.string().trim().max(500).optional(),
  notes: z.string().trim().max(2000).optional(),
});

routingRoutes.post("/:id/action", async (c) => {
  const user = c.get("user");
  if (!canWriteModule(user.role, "leads") && !canAdmin(user.role)) {
    throw new AppError(403, "FORBIDDEN", "Tidak memiliki akses untuk memproses routing.");
  }
  const routingId = z.uuid().parse(c.req.param("id"));
  const body = RoutingActionBody.parse(await c.req.json());
  const actor: Actor = { user, requestId: c.get("requestId") };

  if (
    ["reroute", "return", "reject"].includes(body.action) &&
    !body.reason?.trim()
  ) {
    throw new AppError(
      422,
      "REASON_REQUIRED",
      "Alasan wajib diisi untuk aksi Re-route, Return, atau Reject.",
    );
  }
  if (body.action === "reroute" && !body.destination) {
    throw new AppError(
      422,
      "DESTINATION_REQUIRED",
      "Pilih tujuan departemen untuk Re-route.",
    );
  }

  const out = await tx(async (db) => {
    const lrRes = await db.query(
      "SELECT * FROM crm_lh.lead_routings WHERE id = $1 FOR UPDATE",
      [routingId],
    );
    const lr = lrRes.rows[0];
    if (!lr) {
      throw new AppError(404, "ROUTING_NOT_FOUND", "Data routing tidak ditemukan.");
    }
    const recRes = await db.query(
      "SELECT * FROM crm_lh.records WHERE id = $1 FOR UPDATE",
      [lr.record_id],
    );
    const rec = recRes.rows[0];
    if (!rec) {
      throw new AppError(404, "RECORD_NOT_FOUND", "Lead tidak ditemukan.");
    }

    await actorContext(db, actor, `routing.${body.action}`, body.reason || body.action);

    const statusMap: Record<string, string> = {
      accept: "Accepted",
      reroute: "Rerouted",
      return: "Returned",
      reject: "Rejected",
      nurture: "Nurture",
    };
    const nextStatus = statusMap[body.action];
    const nextDest =
      body.action === "reroute"
        ? body.destination!
        : body.action === "return" || body.action === "nurture"
          ? "Marketing"
          : lr.destination;
    const nextAssignee =
      body.action === "accept"
        ? body.assignToSelf
          ? user.id
          : body.assignedTo ?? lr.assigned_to ?? user.id
        : body.action === "reroute"
          ? body.assignedTo ?? null
          : lr.assigned_to;

    await db.query(
      `UPDATE crm_lh.lead_routings
       SET destination = $2,
           status = $3,
           assigned_to = $4,
           acted_by = $5,
           acted_at = now(),
           sla_due_at = CASE WHEN $3 = 'Rerouted' THEN now() + interval '24 hours' ELSE sla_due_at END,
           reason = COALESCE($6, reason),
           notes = COALESCE($7, notes),
           version = version + 1,
           updated_at = now()
       WHERE id = $1`,
      [
        routingId,
        nextDest,
        nextStatus,
        nextAssignee,
        user.id,
        body.reason || null,
        body.notes || null,
      ],
    );

    await db.query(
      `INSERT INTO crm_lh.lead_routing_events(
         id, routing_id, record_id, action, from_destination, to_destination,
         from_status, to_status, actor_id, assigned_to, reason, notes
       ) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [
        randomUUID(),
        routingId,
        rec.id,
        body.action,
        lr.destination,
        nextDest,
        lr.status,
        nextStatus,
        user.id,
        nextAssignee,
        body.reason || null,
        body.notes || null,
      ],
    );

    const nextData = {
      ...(rec.data || {}),
      routingDestination: nextDest,
      routingStatus: nextStatus,
      ...(body.action === "reject"
        ? {
            lifecycleStage: "Disqualified",
            disqualificationReason: body.reason || rec.data?.disqualificationReason,
          }
        : {}),
      ...(body.action === "accept" ? { lifecycleStage: "SQL" } : {}),
    };

    const nextOwnerId =
      body.action === "accept" && nextAssignee ? nextAssignee : rec.owner_id;

    await db.query(
      "UPDATE crm_lh.records SET owner_id = $2, data = $3::jsonb, version = version + 1, updated_at = now() WHERE id = $1",
      [rec.id, nextOwnerId, JSON.stringify(nextData)],
    );

    await db.query(
      "INSERT INTO crm_lh.record_events(id,record_id,actor_id,event_type,detail) VALUES($1,$2,$3,$4,$5::jsonb)",
      [
        randomUUID(),
        rec.id,
        user.id,
        `routing.${body.action}`,
        JSON.stringify({
          from: lr.destination,
          to: nextDest,
          status: nextStatus,
          reason: body.reason || null,
        }),
      ],
    );

    // Notify original router or new assignee
    if (["return", "reject", "accept", "nurture"].includes(body.action) && lr.routed_by !== user.id) {
      await sendRoutingNotification(
        db,
        lr.routed_by,
        `Lead ${nextStatus}: ${rec.company}`,
        body.reason
          ? `${rec.code} (${nextDest}) — ${body.reason}`
          : `${rec.code} (${nextDest}) diproses oleh ${user.name}.`,
        rec.id,
      );
    }
    if (body.action === "reroute" && nextAssignee && nextAssignee !== user.id) {
      await sendRoutingNotification(
        db,
        nextAssignee,
        `Lead Re-routed to ${nextDest}`,
        `${rec.company} (${rec.code}) dialihkan: ${body.reason}`,
        rec.id,
      );
    }

    await audit(
      {
        requestId: actor.requestId,
        actor: user,
        action: `routing.${body.action}`,
        module: "leads",
        target: rec.id,
        detail: { routingId, from: lr.destination, to: nextDest, status: nextStatus },
      },
      db,
    );

    return { id: routingId, recordId: rec.id, status: nextStatus, destination: nextDest };
  });

  return c.json(out);
});
