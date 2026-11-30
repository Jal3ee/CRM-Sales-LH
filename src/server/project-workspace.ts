import { randomUUID } from "node:crypto";
import { z } from "zod";
import { Hono } from "hono";
import { pool, tx, type DB } from "./db";
import { AppError, type AppEnv } from "./context";
import { recordById, event, notify, type Actor } from "./records";
import { actorContext } from "./pipeline";
import { audit } from "./audit";
import { setting } from "./settings";
import { canWriteModule } from "../shared/permissions";
import { MEETING_TYPES, HANDOVER_STATUSES } from "../shared/crm-fields";
import { writeCalendarEvent } from "./calendar";

async function writable(id: string, actor: Actor, db: DB) {
  const r = await recordById(id, actor, db, true);
  if (
    r.type !== "potential" ||
    r.archived_at ||
    r.outcome !== "open" ||
    !canWriteModule(actor.user.role, "potential")
  )
    throw new AppError(
      403,
      "PROJECT_READ_ONLY",
      "Potential ini tidak dapat diubah.",
    );
  return r;
}
async function log(
  db: DB,
  actor: Actor,
  r: any,
  action: string,
  summary: string,
) {
  await db.query(
    "UPDATE crm_lh.records SET version=version+1,updated_at=now() WHERE id=$1",
    [r.id],
  );
  await event(db, actor, r.id, action, summary, r.version + 1);
  await audit(
    {
      requestId: actor.requestId,
      actor: actor.user,
      action,
      module: "potential",
      target: r.id,
    },
    db,
  );
}
const meetingSchema = z
  .object({
    purpose: z.string().refine((s) => MEETING_TYPES.includes(s)),
    title: z.string().trim().min(1).max(300),
    clientName: z.string().trim().min(1).max(200),
    startsAt: z.iso.datetime({ offset: true }),
    endsAt: z.iso.datetime({ offset: true }),
    timezone: z.string().refine((s) => {
      try {
        new Intl.DateTimeFormat("en", { timeZone: s });
        return true;
      } catch {
        return false;
      }
    }),
    location: z.string().max(1000).default(""),
    notes: z.string().max(10000).default(""),
    attendees: z
      .array(
        z
          .object({
            email: z.email(),
            displayName: z.string().trim().max(200).optional(),
          })
          .strict(),
      )
      .max(30)
      .default([]),
    status: z
      .enum(["Scheduled", "Completed", "Cancelled"])
      .default("Scheduled"),
    autoSync: z.boolean().optional(),
    sendInvites: z.boolean().optional(),
    createMeet: z.boolean().optional(),
  })
  .strict();
export const SALES_ALWAYS_TAG_EMAIL = "sales@lindungihutan.com";
function extractMeetLink(result: any): string {
  if (!result) return "";
  if (typeof result.hangoutLink === "string" && result.hangoutLink)
    return result.hangoutLink;
  const videoEntry = result.conferenceData?.entryPoints?.find(
    (e: any) => e?.entryPointType === "video" && typeof e?.uri === "string",
  );
  return videoEntry?.uri || "";
}
function ensureSalesTagAndClientEmail(
  attendees: Array<{ email: string; displayName?: string }>,
  recordEmail?: string,
) {
  const seen = new Set<string>();
  const normalized: Array<{ email: string; displayName?: string }> = [];
  for (const a of attendees) {
    const lower = a.email.trim().toLowerCase();
    if (!lower || seen.has(lower)) continue;
    seen.add(lower);
    normalized.push({
      email: lower,
      ...(a.displayName ? { displayName: a.displayName } : {}),
    });
  }
  let primaryClientEmail = "";
  for (const a of normalized) {
    if (
      a.email !== SALES_ALWAYS_TAG_EMAIL &&
      a.email !== "sales@lindungihuta.com" &&
      !a.email.endsWith("@lindungihutan.com") &&
      !a.email.endsWith("@lindungihuta.com")
    ) {
      primaryClientEmail = a.email;
      break;
    }
  }
  if (!primaryClientEmail && recordEmail) primaryClientEmail = recordEmail;
  if (!seen.has(SALES_ALWAYS_TAG_EMAIL)) {
    normalized.push({
      email: SALES_ALWAYS_TAG_EMAIL,
      displayName: "Sales LindungiHutan",
    });
  }
  return { attendees: normalized, primaryClientEmail };
}
export async function saveMeeting(
  recordId: string,
  id: string | null,
  raw: any,
  actor: Actor,
  remote = writeCalendarEvent,
) {
  raw = z.record(z.string(), z.unknown()).parse(raw);
  if (id) z.uuid().parse(id);
  const version = id ? z.number().int().positive().parse(raw.version) : null;
  const { version: _, ...fields } = raw;
  const parsed = meetingSchema.parse(fields);
  const { attendees: taggedAttendees, primaryClientEmail } =
    ensureSalesTagAndClientEmail(parsed.attendees);
  const b = { ...parsed, attendees: taggedAttendees };
  if (new Date(b.endsAt) <= new Date(b.startsAt))
    throw new AppError(
      422,
      "MEETING_RANGE",
      "Waktu selesai harus setelah mulai.",
    );
  if (b.status === "Completed" && new Date(b.startsAt) > new Date())
    throw new AppError(
      422,
      "MEETING_FUTURE",
      "Meeting masa depan belum dapat ditandai selesai.",
    );
  return tx(async (db) => {
    const r = await writable(recordId, actor, db);
    await actorContext(db, actor, "meeting.save");
    const current = id
      ? (
        await db.query(
          "SELECT * FROM crm_lh.meetings WHERE id=$1 AND record_id=$2 FOR UPDATE",
          [id, recordId],
        )
      ).rows[0]
      : null;
    if (id && !current)
      throw new AppError(404, "MEETING_NOT_FOUND", "Meeting tidak ditemukan.");
    if (current && current.version !== version)
      throw new AppError(
        409,
        "VERSION_CONFLICT",
        "Meeting berubah. Muat ulang.",
      );
    const meetingId = id || randomUUID();
    const result = current
      ? await db.query(
        "UPDATE crm_lh.meetings SET purpose=$1,title=$2,client_name=$3,starts_at=$4,ends_at=$5,timezone=$6,location=$7,notes=$8,attendees=$9,status=$10,completed_at=CASE WHEN $10='Completed' THEN coalesce(completed_at,now()) ELSE NULL END,cancelled_at=CASE WHEN $10='Cancelled' THEN coalesce(cancelled_at,now()) ELSE NULL END,calendar_state='local',sync_error=NULL,version=version+1,updated_at=now() WHERE id=$11 RETURNING *",
        [
          b.purpose,
          b.title,
          b.clientName,
          b.startsAt,
          b.endsAt,
          b.timezone,
          b.location,
          b.notes,
          JSON.stringify(b.attendees),
          b.status,
          meetingId,
        ],
      )
      : await db.query(
        "INSERT INTO crm_lh.meetings(id,record_id,purpose,title,client_name,starts_at,ends_at,timezone,location,notes,attendees,status,calendar_event_id,created_by,completed_at,cancelled_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,CASE WHEN $12='Completed' THEN now() END,CASE WHEN $12='Cancelled' THEN now() END) RETURNING *",
        [
          meetingId,
          recordId,
          b.purpose,
          b.title,
          b.clientName,
          b.startsAt,
          b.endsAt,
          b.timezone,
          b.location,
          b.notes,
          JSON.stringify(b.attendees),
          b.status,
          meetingId.replaceAll("-", ""),
          actor.user.id,
        ],
      );
    const savedMeeting = result.rows[0];
    const allMeetings = (
      await db.query(
        "SELECT * FROM crm_lh.meetings WHERE record_id=$1 ORDER BY starts_at DESC",
        [recordId],
      )
    ).rows;
    const latestInitial = allMeetings.find(
      (m: any) => m.purpose === "Initial Meeting",
    );
    const latestNego = allMeetings.find(
      (m: any) => m.purpose === "Negotiation Meeting",
    );
    const fmtSchedule = (m: any) => {
      if (!m) return null;
      const d = new Date(m.starts_at).toLocaleString("id-ID", {
        timeZone: m.timezone || "Asia/Makassar",
        dateStyle: "medium",
        timeStyle: "short",
      });
      return `${d} (${m.status})${m.client_name ? ` · PIC: ${m.client_name}` : ""}${m.location ? ` · ${m.location}` : ""}`;
    };
    const nextData: Record<string, any> = {
      ...r.data,
      lastMeetingType: b.purpose,
      lastMeetingTitle: b.title,
      lastMeetingAt: b.startsAt,
      lastMeetingStatus: b.status,
      lastMeetingClient: b.clientName,
      lastMeetingLocation: b.location || r.data.lastMeetingLocation || "",
      lastMeetingNotes: b.notes || r.data.lastMeetingNotes || "",
    };
    if (latestInitial) {
      nextData.initialMeetAt = latestInitial.starts_at;
      nextData.initialMeetStatus = latestInitial.status;
      nextData.initialMeetSummary = fmtSchedule(latestInitial);
      nextData.initialMeetNotes =
        latestInitial.notes || nextData.initialMeetNotes || "";
    }
    if (latestNego) {
      nextData.negoMeetAt = latestNego.starts_at;
      nextData.negoMeetStatus = latestNego.status;
      nextData.negoMeetSummary = fmtSchedule(latestNego);
      nextData.negoMeetNotes = latestNego.notes || nextData.negoMeetNotes || "";
    }
    if (b.clientName && !nextData.contact) nextData.contact = b.clientName;
    if (primaryClientEmail && !nextData.email)
      nextData.email = primaryClientEmail;
    const meetDay = new Intl.DateTimeFormat("en-CA", {
      timeZone: b.timezone || "Asia/Makassar",
    }).format(new Date(b.startsAt));
    if (b.status === "Scheduled") {
      nextData.nextAction = `${b.purpose}: ${b.title} (${new Date(
        b.startsAt,
      ).toLocaleString("id-ID", {
        timeZone: b.timezone || "Asia/Makassar",
        dateStyle: "medium",
        timeStyle: "short",
      })})`;
    } else if (b.status === "Completed" && b.notes) {
      const stamp = new Date(b.startsAt).toLocaleDateString("id-ID", {
        timeZone: b.timezone || "Asia/Makassar",
        dateStyle: "medium",
      });
      const noteLine = `[${b.purpose} · ${stamp}] ${b.notes}`;
      const existingNotes = String(r.data.notes || "");
      if (!existingNotes.includes(b.notes)) {
        nextData.notes = existingNotes
          ? `${existingNotes}\n${noteLine}`
          : noteLine;
      }
      nextData.lastMeaningfulActivityAt = new Date().toISOString();
    }
    await db.query(
      "UPDATE crm_lh.records SET data=$1,due_on=CASE WHEN $2='Scheduled' THEN $3::date ELSE due_on END WHERE id=$4",
      [JSON.stringify(nextData), b.status, meetDay, r.id],
    );
    await log(
      db,
      actor,
      r,
      current ? "meeting.updated" : "meeting.created",
      `${b.purpose}: ${b.title} / ${b.status}${b.notes ? " — " + b.notes.slice(0, 120) : ""}`,
    );
    return savedMeeting;
  }).then(async (savedMeeting) => {
    if (parsed.autoSync) {
      try {
        return await syncMeeting(
          recordId,
          savedMeeting.id,
          {
            version: savedMeeting.version,
            sendInvites: parsed.sendInvites ?? true,
            createMeet: parsed.createMeet ?? true,
          },
          actor,
          remote,
        );
      } catch {
        return savedMeeting;
      }
    }
    return savedMeeting;
  });
}
export async function syncMeeting(
  recordId: string,
  id: string,
  raw: unknown,
  actor: Actor,
  remote = writeCalendarEvent,
) {
  z.uuid().parse(id);
  const b = z
    .object({
      version: z.number().int().positive(),
      sendInvites: z.boolean().default(false),
      createMeet: z.boolean().default(true),
    })
    .strict()
    .parse(raw);
  try {
    return await tx(async (db) => {
      const r = await writable(recordId, actor, db);
      const m = (
        await db.query(
          "SELECT * FROM crm_lh.meetings WHERE id=$1 AND record_id=$2 FOR UPDATE",
          [id, recordId],
        )
      ).rows[0];
      if (!m)
        throw new AppError(
          404,
          "MEETING_NOT_FOUND",
          "Meeting tidak ditemukan.",
        );
      if (m.version !== b.version)
        throw new AppError(
          409,
          "VERSION_CONFLICT",
          "Meeting berubah. Muat ulang.",
        );
      const result = await remote(m, b.sendInvites, b.createMeet);
      const meetUri = extractMeetLink(result);
      const nextLocation =
        meetUri && !String(m.location || "").includes("meet.google.com")
          ? m.location
            ? `${m.location} · ${meetUri}`
            : meetUri
          : m.location || "";
      const saved = await db.query(
        "UPDATE crm_lh.meetings SET calendar_state='synced',calendar_link=$1,location=$2,sync_error=NULL,version=version+1,updated_at=now() WHERE id=$3 RETURNING *",
        [result.htmlLink || null, nextLocation, id],
      );
      if (meetUri) {
        const nextRecordData = {
          ...r.data,
          lastMeetingLocation: nextLocation,
          lastMeetLink: meetUri,
        };
        await db.query("UPDATE crm_lh.records SET data=$1 WHERE id=$2", [
          JSON.stringify(nextRecordData),
          r.id,
        ]);
      }
      await log(
        db,
        actor,
        r,
        "meeting.calendar.synced",
        `Google Calendar${meetUri ? " & Google Meet" : ""} tersinkron: ${m.title}${meetUri ? ` (${meetUri})` : ""}`,
      );
      return saved.rows[0];
    });
  } catch (e) {
    if (
      e instanceof AppError &&
      [
        "CALENDAR_NOT_CONNECTED",
        "CALENDAR_RECONNECT",
        "CALENDAR_SYNC_FAILED",
      ].includes(e.code)
    )
      await pool.query(
        "UPDATE crm_lh.meetings SET calendar_state='error',sync_error=$1 WHERE id=$2 AND record_id=$3 AND version=$4",
        [e.code, id, recordId, b.version],
      );
    throw e;
  }
}
export async function saveProposal(
  recordId: string,
  id: string | null,
  raw: any,
  actor: Actor,
) {
  if (id) z.uuid().parse(id);
  const b = z
    .object({
      version: z.number().int().positive().optional(),
      kind: z.enum(["Proposal", "LoI"]),
      requestedOn: z.iso.date(),
      notes: z.string().max(10000).default(""),
    })
    .strict()
    .parse(raw);
  return tx(async (db) => {
    const r = await writable(recordId, actor, db);
    const today = new Intl.DateTimeFormat("en-CA", {
      timeZone: await setting<string>("workspace.timezone", db),
    }).format(new Date());
    if (b.requestedOn > today)
      throw new AppError(
        422,
        "REQUEST_FUTURE",
        "Tanggal request client tidak boleh di masa depan.",
      );
    const current = id
      ? (
        await db.query(
          "SELECT * FROM crm_lh.proposals WHERE id=$1 AND record_id=$2 FOR UPDATE",
          [id, recordId],
        )
      ).rows[0]
      : null;
    if (id && !current)
      throw new AppError(
        404,
        "PROPOSAL_NOT_FOUND",
        "Proposal tidak ditemukan.",
      );
    if (
      current &&
      (current.status !== "Draft" || current.version !== b.version)
    )
      throw new AppError(
        409,
        "PROPOSAL_IMMUTABLE",
        "Proposal telah berubah atau dikirim. Buat request baru untuk revisi.",
      );
    const result = current
      ? await db.query(
        "UPDATE crm_lh.proposals SET kind=$1,requested_on=$2,notes=$3,version=version+1,updated_at=now() WHERE id=$4 RETURNING *",
        [b.kind, b.requestedOn, b.notes, id],
      )
      : await db.query(
        "INSERT INTO crm_lh.proposals(id,record_id,kind,requested_on,notes,created_by) VALUES($1,$2,$3,$4,$5,$6) RETURNING *",
        [
          randomUUID(),
          recordId,
          b.kind,
          b.requestedOn,
          b.notes,
          actor.user.id,
        ],
      );
    await log(
      db,
      actor,
      r,
      "proposal.request",
      `${b.kind} diminta client pada ${b.requestedOn}`,
    );
    return result.rows[0];
  });
}
export async function proposalCommand(
  recordId: string,
  id: string,
  raw: unknown,
  actor: Actor,
) {
  z.uuid().parse(id);
  const b = z
    .object({
      version: z.number().int().positive(),
      action: z.enum(["attach", "send", "cancel"]),
      fileId: z.uuid().optional(),
    })
    .strict()
    .parse(raw);
  return tx(async (db) => {
    const r = await writable(recordId, actor, db);
    const p = (
      await db.query(
        "SELECT * FROM crm_lh.proposals WHERE id=$1 AND record_id=$2 FOR UPDATE",
        [id, recordId],
      )
    ).rows[0];
    if (!p)
      throw new AppError(
        404,
        "PROPOSAL_NOT_FOUND",
        "Simpan tanggal request sebelum mengunggah lampiran.",
      );
    if (p.status !== "Draft" || p.version !== b.version)
      throw new AppError(
        409,
        "PROPOSAL_IMMUTABLE",
        "Proposal telah berubah atau dikirim. Muat ulang.",
      );
    if (
      b.action === "attach" &&
      (!b.fileId ||
        !(
          await db.query(
            "SELECT 1 FROM crm_lh.files WHERE id=$1 AND record_id=$2",
            [b.fileId, recordId],
          )
        ).rowCount)
    )
      throw new AppError(
        422,
        "PROPOSAL_FILE",
        "Pilih lampiran Drive milik Potential ini.",
      );
    if (b.action === "send" && !p.file_id)
      throw new AppError(
        422,
        "PROPOSAL_FILE",
        "Unggah lampiran sebelum mengonfirmasi pengiriman.",
      );
    const result = await db.query(
      "UPDATE crm_lh.proposals SET file_id=CASE WHEN $1='attach' THEN $2 ELSE file_id END,status=CASE WHEN $1='send' THEN 'Sent' WHEN $1='cancel' THEN 'Cancelled' ELSE status END,sent_at=CASE WHEN $1='send' THEN now() ELSE sent_at END,version=version+1,updated_at=now() WHERE id=$3 RETURNING *",
      [b.action, b.fileId || null, id],
    );
    await log(
      db,
      actor,
      r,
      `proposal.${b.action}`,
      `${p.kind}: ${b.action === "send" ? "pengiriman dikonfirmasi, tanggal otomatis dicatat" : b.action}`,
    );
    return result.rows[0];
  });
}
export async function projectHandover(
  recordId: string,
  raw: unknown,
  actor: Actor,
) {
  const b = z
    .object({
      version: z.number().int().positive(),
      status: z.string().refine((s) => HANDOVER_STATUSES.includes(s)),
      closerId: z.uuid().nullable(),
      reason: z.string().trim().min(5).max(2000),
    })
    .strict()
    .parse(raw);
  if (actor.user.accountType === "intern")
    throw new AppError(
      403,
      "HANDOVER_FORBIDDEN",
      "Handover memerlukan salesperson tetap.",
    );
  return tx(async (db) => {
    const r = await writable(recordId, actor, db);
    if (r.version !== b.version)
      throw new AppError(
        409,
        "VERSION_CONFLICT",
        "Potential berubah. Muat ulang.",
      );
    const cl = b.closerId
      ? (
        await db.query(
          "SELECT id,name FROM crm_lh.users WHERE id=$1 AND role='CL' AND active AND account_type='permanent' AND (access_expires_at IS NULL OR access_expires_at>now())",
          [b.closerId],
        )
      ).rows[0]
      : null;
    if (b.status !== "Belum" && !cl)
      throw new AppError(
        422,
        "CLOSER_REQUIRED",
        "Pilih CL permanen aktif untuk handover.",
      );
    if (b.status === "Belum" && b.closerId)
      throw new AppError(
        422,
        "HANDOVER_INVALID",
        "Status Belum tidak memiliki CL penerima.",
      );
    await actorContext(db, actor, "project.handover", b.reason);
    const data = {
      ...r.data,
      handoverStatus: b.status,
      closerId: cl?.id || null,
      closerName: cl?.name || null,
    };
    const saved = await db.query(
      "UPDATE crm_lh.records SET owner_id=$1,data=$2,handover_at=CASE WHEN $3='Belum' THEN handover_at ELSE now() END,version=version+1,updated_at=now() WHERE id=$4 RETURNING *",
      [
        b.status === "Full" ? cl.id : r.owner_id,
        JSON.stringify(data),
        b.status,
        recordId,
      ],
    );
    await db.query(
      "INSERT INTO crm_lh.handover_history(id,record_id,closer_id,status,reason,actor_id) VALUES($1,$2,$3,$4,$5,$6)",
      [
        randomUUID(),
        recordId,
        cl?.id || null,
        b.status,
        b.reason,
        actor.user.id,
      ],
    );
    if (cl && cl.id !== actor.user.id)
      await notify(
        db,
        cl.id,
        "Handover Potential",
        `${r.code} / ${b.status}`,
        recordId,
      );
    await event(
      db,
      actor,
      recordId,
      "handover",
      `Handover ${b.status}${cl ? " ke " + cl.name : ""}: ${b.reason}`,
      r.version + 1,
    );
    await audit(
      {
        requestId: actor.requestId,
        actor: actor.user,
        action: "project.handover",
        module: "potential",
        target: recordId,
        detail: { status: b.status, closerId: cl?.id },
      },
      db,
    );
    return saved.rows[0];
  });
}
export async function projectSqlConfirm(
  recordId: string,
  raw: unknown,
  actor: Actor,
) {
  const b = z
    .object({
      version: z.number().int().positive(),
      kind: z.enum(["manager", "lead"]),
      note: z.string().trim().max(1000).default(""),
    })
    .strict()
    .parse(raw);
  if (b.kind === "manager" && actor.user.role !== "Manager")
    throw new AppError(
      403,
      "SQL_CONFIRM_FORBIDDEN",
      "Konfirmasi pembaruan forecast hanya dapat dilakukan oleh Manager.",
    );
  if (b.kind === "lead" && !["Lead", "Manager"].includes(actor.user.role))
    throw new AppError(
      403,
      "SQL_CONFIRM_FORBIDDEN",
      "Konfirmasi pengecekan Cycle Time & Next Action hanya dapat dilakukan oleh Lead atau Manager.",
    );
  return tx(async (db) => {
    const r = await recordById(recordId, actor, db, true);
    if (r.type !== "potential")
      throw new AppError(422, "POTENTIAL_REQUIRED", "Pilih Potential.");
    if (r.version !== b.version)
      throw new AppError(
        409,
        "VERSION_CONFLICT",
        "Potential berubah. Muat ulang.",
      );
    await actorContext(db, actor, "project.sql_confirm", b.note || b.kind);
    const nowIso = new Date().toISOString();
    const data =
      b.kind === "manager"
        ? {
            ...r.data,
            sqlManagerConfirmedAt: nowIso,
            sqlManagerConfirmedBy: actor.user.name,
            sqlManagerNote: b.note || r.data.sqlManagerNote || "",
          }
        : {
            ...r.data,
            sqlLeadConfirmedAt: nowIso,
            sqlLeadConfirmedBy: actor.user.name,
            sqlLeadNote: b.note || r.data.sqlLeadNote || "",
          };
    const saved = await db.query(
      "UPDATE crm_lh.records SET data=$1,version=version+1,updated_at=now() WHERE id=$2 RETURNING *",
      [JSON.stringify(data), recordId],
    );
    await log(
      db,
      actor,
      r,
      `sql.confirm.${b.kind}`,
      b.kind === "manager"
        ? `Manager (${actor.user.name}) mengonfirmasi pembaruan forecast SQL${b.note ? ": " + b.note : ""}`
        : `Lead (${actor.user.name}) mengonfirmasi pengecekan Cycle Time & Next Action SQL${b.note ? ": " + b.note : ""}`,
    );
    return saved.rows[0];
  });
}
export async function projectDetail(id: string) {
  const [meetings, proposals, handovers] = await Promise.all([
    pool.query(
      "SELECT * FROM crm_lh.meetings WHERE record_id=$1 ORDER BY starts_at DESC LIMIT 200",
      [id],
    ),
    pool.query(
      "SELECT p.*,f.name AS file_name FROM crm_lh.proposals p LEFT JOIN crm_lh.files f ON f.id=p.file_id WHERE p.record_id=$1 ORDER BY p.created_at DESC LIMIT 200",
      [id],
    ),
    pool.query(
      "SELECT h.*,u.name AS closer_name,a.name AS actor_name FROM crm_lh.handover_history h LEFT JOIN crm_lh.users u ON u.id=h.closer_id JOIN crm_lh.users a ON a.id=h.actor_id WHERE h.record_id=$1 ORDER BY h.occurred_at DESC LIMIT 200",
      [id],
    ),
  ]);
  return {
    meetings: meetings.rows,
    proposals: proposals.rows,
    handovers: handovers.rows,
  };
}
export const projectRoutes = new Hono<AppEnv>();
const actor = (c: any): Actor => ({
  user: c.get("user"),
  requestId: c.get("requestId"),
});
projectRoutes.get("/:id/history", async (c) => {
  const r = await recordById(c.req.param("id"), actor(c));
  if (r.type !== "potential")
    throw new AppError(422, "POTENTIAL_REQUIRED", "Pilih Potential.");
  let cursor: { version: number; at: string; id: string } | undefined;
  if (c.req.query("cursor")) {
    try {
      cursor = z
        .object({
          version: z.number().int().positive(),
          at: z.iso.datetime({ offset: true }),
          id: z.uuid(),
        })
        .strict()
        .parse(
          JSON.parse(
            Buffer.from(c.req.query("cursor")!, "base64url").toString(),
          ),
        );
    } catch {
      throw new AppError(
        422,
        "CURSOR_INVALID",
        "Posisi riwayat tidak valid. Muat ulang.",
      );
    }
  }
  const rows = (
    await pool.query(
      `SELECT h.*,u.name AS actor_name,a.name AS from_owner_name,b.name AS to_owner_name FROM crm_lh.stage_history h LEFT JOIN crm_lh.users u ON u.id=h.actor_id LEFT JOIN crm_lh.users a ON a.id=h.from_owner LEFT JOIN crm_lh.users b ON b.id=h.to_owner WHERE h.record_id=$1 ${cursor ? "AND (h.record_version,h.occurred_at,h.id)<($2::int,$3::timestamptz,$4::uuid)" : ""} ORDER BY h.record_version DESC,h.occurred_at DESC,h.id DESC LIMIT 51`,
      cursor ? [r.id, cursor.version, cursor.at, cursor.id] : [r.id],
    )
  ).rows;
  const hasMore = rows.length > 50;
  if (hasMore) rows.pop();
  const last = rows.at(-1);
  return c.json({
    items: rows,
    nextCursor: hasMore
      ? Buffer.from(
        JSON.stringify({
          version: last.record_version,
          at: new Date(last.occurred_at).toISOString(),
          id: last.id,
        }),
      ).toString("base64url")
      : null,
  });
});
projectRoutes.post("/:id/meetings", async (c) =>
  c.json(
    await saveMeeting(c.req.param("id"), null, await c.req.json(), actor(c)),
    201,
  ),
);
projectRoutes.patch("/:id/meetings/:meeting", async (c) =>
  c.json(
    await saveMeeting(
      c.req.param("id"),
      c.req.param("meeting"),
      await c.req.json(),
      actor(c),
    ),
  ),
);
projectRoutes.post("/:id/meetings/:meeting/sync", async (c) =>
  c.json(
    await syncMeeting(
      c.req.param("id"),
      c.req.param("meeting"),
      await c.req.json(),
      actor(c),
    ),
  ),
);
projectRoutes.post("/:id/proposals", async (c) =>
  c.json(
    await saveProposal(c.req.param("id"), null, await c.req.json(), actor(c)),
    201,
  ),
);
projectRoutes.patch("/:id/proposals/:proposal", async (c) =>
  c.json(
    await saveProposal(
      c.req.param("id"),
      c.req.param("proposal"),
      await c.req.json(),
      actor(c),
    ),
  ),
);
projectRoutes.post("/:id/proposals/:proposal/command", async (c) =>
  c.json(
    await proposalCommand(
      c.req.param("id"),
      c.req.param("proposal"),
      await c.req.json(),
      actor(c),
    ),
  ),
);
projectRoutes.post("/:id/handover", async (c) =>
  c.json(
    await projectHandover(c.req.param("id"), await c.req.json(), actor(c)),
  ),
);
projectRoutes.post("/:id/sql-confirm", async (c) =>
  c.json(
    await projectSqlConfirm(c.req.param("id"), await c.req.json(), actor(c)),
  ),
);
