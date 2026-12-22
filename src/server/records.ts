import { randomUUID } from "node:crypto";
import { withHealth } from "./opportunity-health";
import { z } from "zod";
import { pool, tx, type DB } from "./db";
import { AppError, type AuthUser } from "./context";
import {
  canAccessModule,
  canAdmin,
  canWriteModule,
  canFinance,
  type ModuleKey,
} from "../shared/permissions";
import { getModule, type RecordItem } from "../shared/modules";
import { audit } from "./audit";
import { setting } from "./settings";
import { hashToken, toMinor, fromMinor, safeAuditData } from "./security";
import {
  actorContext,
  assertBant,
  validateMasters,
} from "./pipeline";
import {
  addWorkingDays,
  buildPotentialNextActionWeeks,
  getDocumentSlaDays,
  normalizePhone,
  CONTACT_STATUSES,
  OUTBOUND_STAGES,
  monthNameFromDate,
} from "../shared/crm-fields";
import { stageTemperature } from "../shared/pipeline";
export type Actor = { user: AuthUser; requestId: string };
const prefixes: Record<ModuleKey, string> = {
  leads: "LD",
  outbound: "OB",
  potential: "OPP",
  tracking: "ACT",
  ideation: "IDE",
  bd: "BD",
  documents: "DOC",
  deals: "DL",
  "deal-admin": "ADM",
  receivables: "INV",
};
const positiveAmount = z.string().refine((value) => {
  try {
    return toMinor(value) > 0n;
  } catch {
    return false;
  }
}, "Nominal harus angka positif, maksimal 16 digit dan dua desimal.");
export async function recordById(
  id: string,
  actor: Actor,
  db: DB = pool,
  lock = false,
): Promise<RecordItem> {
  if (!z.uuid().safeParse(id).success)
    throw new AppError(404, "NOT_FOUND", "Data tidak ditemukan.");
  const { rows } = await db.query(
    `SELECT r.*,u.name AS owner_name FROM crm_lh.records r JOIN crm_lh.users u ON u.id=r.owner_id WHERE r.id=$1 ${lock ? "FOR UPDATE OF r" : ""}`,
    [id],
  );
  const r = rows[0];
  if (!r) throw new AppError(404, "NOT_FOUND", "Data tidak ditemukan.");
  if (!canAccessModule(actor.user.role, r.type))
    throw new AppError(
      403,
      "MODULE_FORBIDDEN",
      "Role kamu tidak memiliki akses ke modul ini.",
    );
  if (
    actor.user.accountType === "intern" &&
    (["deals", "deal-admin", "receivables"].includes(r.type) ||
      (r.owner_id !== actor.user.id && r.created_by !== actor.user.id))
  )
    throw new AppError(
      403,
      "INTERN_SCOPE",
      "Akun magang hanya dapat mengakses data operasional miliknya.",
    );
  if (!lock && r.type === "potential") {
    return sanitizeRecordForRole((await withHealth([r], db))[0], actor.user.role);
  }
  return !lock ? sanitizeRecordForRole(r, actor.user.role) : r;
}
export function sanitizeRecordForRole<T extends Record<string, any>>(
  r: T,
  role: AuthUser["role"],
): T {
  if (canAdmin(role) || !r?.data || !Object.hasOwn(r.data, "duplicateReview"))
    return r;
  const { duplicateReview: _hidden, ...restData } = r.data;
  return { ...r, data: restData };
}
export async function findRecordDuplicates(
  db: DB,
  opts: {
    company?: string;
    email?: string;
    phone?: string;
    excludeId?: string;
    types?: ModuleKey[];
  },
) {
  const company = String(opts.company || "").trim().toLowerCase();
  const email = String(opts.email || "").trim().toLowerCase();
  const rawPhone = String(opts.phone || "").trim();
  const phone = rawPhone ? normalizePhone(rawPhone) : "";
  const excludeId = String(opts.excludeId || "").trim();
  const types = opts.types?.length ? opts.types : (["leads", "outbound"] as ModuleKey[]);
  const conds: string[] = [];
  const params: unknown[] = [types];
  if (company.length >= 3) {
    params.push(company);
    conds.push(`lower(btrim(r.company))=$${params.length}`);
  }
  if (email.includes("@")) {
    params.push(email);
    conds.push(`lower(btrim(coalesce(r.data->>'email','')))=$${params.length}`);
  }
  if (phone && phone.length >= 9) {
    params.push(phone);
    conds.push(`r.data->>'phone'=$${params.length}`);
  }
  if (!conds.length) return [];
  let excludeClause = "";
  if (/^[0-9a-f-]{36}$/i.test(excludeId)) {
    params.push(excludeId);
    excludeClause = `AND r.id<>$${params.length}`;
  }
  const rows = await db.query(
    `SELECT r.id,r.code,r.type,r.company,r.status,r.data->>'email' AS email,r.data->>'phone' AS phone,u.name AS owner_name FROM crm_lh.records r JOIN crm_lh.users u ON u.id=r.owner_id WHERE r.type = ANY($1::text[]) AND r.archived_at IS NULL ${excludeClause} AND (${conds.join(" OR ")}) ORDER BY r.updated_at DESC LIMIT 5`,
    params,
  );
  return rows.rows.map((r) => {
    const matchBy: string[] = [];
    if (company.length >= 3 && String(r.company || "").trim().toLowerCase() === company)
      matchBy.push("Company");
    if (email.includes("@") && String(r.email || "").trim().toLowerCase() === email)
      matchBy.push("Email");
    if (phone && r.phone === phone) matchBy.push("WhatsApp");
    return {
      id: r.id,
      code: r.code,
      type: r.type,
      company: r.company,
      status: r.status,
      owner_name: r.owner_name,
      matchBy,
    };
  });
}
function canWrite(actor: Actor, type: ModuleKey) {
  if (!canWriteModule(actor.user.role, type))
    throw new AppError(
      403,
      "WRITE_FORBIDDEN",
      "Role kamu tidak memiliki izin mengubah data ini.",
    );
}
export async function event(
  db: DB,
  actor: Actor,
  id: string,
  action: string,
  summary: string,
  version: number,
) {
  await db.query(
    "INSERT INTO crm_lh.record_events(id,record_id,actor_id,action,summary,version) VALUES($1,$2,$3,$4,$5,$6)",
    [randomUUID(), id, actor.user.id, action, summary, version],
  );
}
export async function insertRecord(
  db: DB,
  actor: Actor,
  type: ModuleKey,
  input: Record<string, any>,
): Promise<RecordItem> {
  await actorContext(db, actor, "record.create");
  if (type === "leads") {
    const source = String(input.data?.source || "Outbound");
    const direction = (await import("../shared/crm-fields")).sourceDirection(
      source,
      await setting<string[]>("master.sourceDirections", db),
    );
    if (!direction)
      throw new AppError(
        422,
        "SOURCE_MAPPING_REQUIRED",
        "Source belum dipetakan ke In/Out.",
      );
    input.data = { ...input.data, source, direction };
  }
  if (type === "outbound")
    input.data = { contactStatus: "Not contacted yet", ...input.data };
  if (type === "potential") {
    input.data = {
      ...input.data,
      temperature: input.data?.temperature || "Cold",
      funnel: input.data?.funnel || "Prospect",
    };
    delete input.data.enteredOn;
  }

  const id = randomUUID(),
    n = (await db.query("SELECT nextval('crm_lh.record_codes') AS n")).rows[0]
      .n;
  const r = await db.query(
    `INSERT INTO crm_lh.records(id,code,type,title,company,status,amount,owner_id,lead_id,opportunity_id,deal_id,due_on,data,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *`,
    [
      id,
      `${prefixes[type]}-${String(n).padStart(5, "0")}`,
      type,
      input.title,
      input.company || "",
      input.status,
      input.amount ?? null,
      input.ownerId || actor.user.id,
      input.leadId || null,
      input.opportunityId || null,
      input.dealId || null,
      input.dueOn || null,
      JSON.stringify(input.data || {}),
      actor.user.id,
    ],
  );
  await event(
    db,
    actor,
    id,
    "created",
    `${getModule(type)?.singular || "Data"} dibuat`,
    1,
  );
  await audit(
    {
      requestId: actor.requestId,
      actor: actor.user,
      action: "record.create",
      module: type,
      target: id,
      detail: { fields: Object.keys(input.data || {}) },
    },
    db,
  );
  if (input.ownerId && input.ownerId !== actor.user.id)
    await notify(
      db,
      input.ownerId,
      "Pekerjaan baru",
      `${getModule(type)?.label}: ${input.title}`,
      id,
    );
  return r.rows[0];
}
export async function notify(
  db: DB,
  userId: string,
  title: string,
  body: string,
  recordId?: string,
) {
  if (!(await setting<boolean>("notifications.enabled", db))) return;
  await db.query(
    "INSERT INTO crm_lh.notifications(id,user_id,title,body,record_id) VALUES($1,$2,$3,$4,$5)",
    [randomUUID(), userId, title, body, recordId || null],
  );
}
function syncPotentialWeeklyNextAction(
  data: Record<string, any>,
  meta: {
    enteredAt?: string | null;
    outcome?: string | null;
    archivedAt?: string | null;
    status?: string | null;
    closedAt?: string | null;
    lostAt?: string | null;
    rejectedAt?: string | null;
    updatedAt?: string | null;
  },
) {
  const existingWeekly =
    data.nextActionWeekly && typeof data.nextActionWeekly === "object"
      ? { ...data.nextActionWeekly }
      : {};
  const plan = buildPotentialNextActionWeeks({
    ...meta,
    existingWeekly,
    fallbackNextAction: data.nextAction,
  });
  if (plan.isActive && plan.requiredWeeks.length > 0) {
    const hasWeeklyEntries = Object.keys(existingWeekly).length > 0;
    const missingWeeks: string[] = [];
    for (const [idx, week] of plan.requiredWeeks.entries()) {
      const reqVal = String(
        existingWeekly[week] ??
          (idx === 0 && !hasWeeklyEntries ? data.nextAction : "") ??
          "",
      ).trim();
      if (!reqVal) {
        missingWeeks.push(week);
      } else {
        existingWeekly[week] = reqVal;
      }
    }
    if (missingWeeks.length > 0) {
      throw new AppError(
        422,
        "NEXT_ACTION_REQUIRED",
        `Next Action for the next 2 weeks (${missingWeeks.join(", ")}) is required.`,
      );
    }
    const sanitizedWeekly: Record<string, string> = {};
    for (const [k, v] of Object.entries(existingWeekly)) {
      if (/^\d{4}-W\d{2}$/.test(k) && k <= plan.maxWeek) {
        const trimmed = String(v ?? "").trim();
        if (trimmed) sanitizedWeekly[k] = trimmed;
      }
    }
    data.nextActionWeekly = sanitizedWeekly;
    data.nextAction =
      sanitizedWeekly[plan.requiredWeeks[0]] ||
      sanitizedWeekly[plan.requiredWeeks[1]] ||
      "";
  } else {
    const latest = [...plan.slots]
      .reverse()
      .find((s) => String(s.value || "").trim());
    if (latest) {
      data.nextActionWeekly = existingWeekly;
      data.nextAction = latest.value;
    }
  }
}
function validateInput(type: ModuleKey, input: unknown, partial = false) {
  const module = getModule(type);
  if (!module)
    throw new AppError(404, "MODULE_NOT_FOUND", "Modul tidak ditemukan.");
  const shape: Record<string, z.ZodType> = {
    ownerId: z.uuid().optional(),
    status: z.string().max(100).optional(),
  };
  for (const f of module.fields) {
    let validator: z.ZodType;
    if (["lead", "potential", "deal"].includes(f.type || ""))
      validator = z.uuid();
    else if (f.type === "number")
      validator = z.string().refine((v) => {
        try {
          return toMinor(v) >= 0n;
        } catch {
          return false;
        }
      }, "Format nilai uang tidak valid.");
    else if (f.type === "date") validator = z.iso.date();
    else if (f.type === "month")
      validator = z
        .string()
        .trim()
        .refine(
          (v) => /^\d{4}-\d{2}$/.test(v) || v.length <= 80,
          "Format bulan tidak valid (YYYY-MM).",
        );
    else if (f.type === "products")
      validator = z.array(z.string().max(120)).max(30);
    else if (f.type === "multiselect")
      validator = z.preprocess(
        (v) =>
          typeof v === "string"
            ? v.trim()
              ? v
                  .split(",")
                  .map((s) => s.trim())
                  .filter(Boolean)
              : []
            : v,
        z.array(z.string().max(160)).max(30),
      );
    else if (f.type === "select" && f.options)
      validator = z
        .string()
        .refine((v) => f.options?.includes(v), "Pilihan tidak valid.");
    else if (f.type === "email") validator = z.email();
    else
      validator = z
        .string()
        .trim()
        .min(f.required ? 1 : 0)
        .max(f.type === "textarea" ? 10000 : 500);
    shape[f.key] = !f.required
      ? z.preprocess(
          (v) => (v === "" ? null : v),
          validator.nullable().optional(),
        )
      : partial
        ? validator.optional()
        : validator;
  }
  if (type === "documents") {
    shape.opportunityId = z.preprocess(
      (v) => (v === "" ? null : v),
      z.uuid().nullable().optional(),
    );
    shape.leadId = z.preprocess(
      (v) => (v === "" ? null : v),
      z.uuid().nullable().optional(),
    );
    shape.title = z.string().trim().max(500).optional();
  }
  if (type === "potential") {
    for (const k of ["contact", "jobTitle", "phone"]) {
      shape[k] = z.preprocess(
        (v) => (v === "" ? null : v),
        z.string().trim().max(500).nullable().optional(),
      );
    }
    shape.email = z.preprocess(
      (v) => (v === "" ? null : v),
      z.email().nullable().optional(),
    );
    shape.nextActionWeekly = z
      .record(z.string().regex(/^\d{4}-W\d{2}$/), z.string().trim().max(1000))
      .optional();
  }
  if (type === "leads") {
    shape.discovery = z.preprocess(
      (v) => (v === "" ? null : v),
      z.string().trim().max(500).nullable().optional(),
    );
    shape.confirmDuplicate = z.boolean().optional();
    shape.clearDuplicateReview = z.boolean().optional();
  }
  if (partial) shape.version = z.number().int().positive();
  return z.object(shape).strict().parse(input) as Record<string, any>;
}
async function enrich(
  db: DB,
  actor: Actor,
  type: ModuleKey,
  input: Record<string, any>,
) {
  const data = { ...input };
  delete data.version;
  delete data.status;
  delete data.ownerId;
  const result: Record<string, any> = { ...input, data };
  if (
    input.ownerId &&
    !(
      await db.query(
        "SELECT 1 FROM crm_lh.users WHERE id=$1 AND active=true AND (access_expires_at IS NULL OR access_expires_at>now())",
        [input.ownerId],
      )
    ).rowCount
  )
    throw new AppError(
      422,
      "OWNER_INVALID",
      "PIC tidak aktif atau tidak ditemukan.",
    );
  if (input.leadId) {
    const lead = await recordById(input.leadId, actor, db);
    if (lead.type !== "leads" || lead.archived_at)
      throw new AppError(422, "LEAD_INVALID", "Pilih data dari All Leads.");
    result.company = lead.company;
    result.data = { ...lead.data, ...data };
  }
  if (input.opportunityId) {
    const o = await recordById(input.opportunityId, actor, db);
    if (o.type !== "potential" || o.archived_at)
      throw new AppError(
        422,
        "OPPORTUNITY_INVALID",
        "Pilih Potential yang valid.",
      );
    result.company = o.company;
    result.leadId = o.lead_id;
  }
  if (input.dealId) {
    const deal = await recordById(input.dealId, actor, db);
    if (
      deal.type !== "deals" ||
      deal.status === "Cancelled" ||
      deal.archived_at
    )
      throw new AppError(422, "DEAL_INVALID", "Pilih deal aktif.");
    result.company = deal.company;
    result.leadId = deal.lead_id;
    result.opportunityId = deal.opportunity_id;
  }
  if (type === "leads" || type === "outbound") result.title = input.company;
  if (type === "documents") {
    if (!result.company && !input.leadId && !input.opportunityId)
      throw new AppError(
        422,
        "LEAD_REQUIRED",
        "Pilih Lead / Perusahaan terlebih dahulu.",
      );
    const docType = String(input.documentType || "Dokumen");
    const reqType = String(input.requestType || "");
    const reqOn =
      input.requestedOn ||
      new Intl.DateTimeFormat("en-CA", {
        timeZone: await setting<string>("workspace.timezone", db),
      }).format(new Date());
    result.data.requestedOn = reqOn;
    if (!result.dueOn) {
      const slaDays = getDocumentSlaDays(docType, reqType);
      result.dueOn = addWorkingDays(reqOn, slaDays);
      result.data.dueOn = result.dueOn;
    }
    result.title = `${result.company || "Lead"} ${docType.toUpperCase()}`.trim();
  }
  if (type === "receivables") {
    if (!result.data.paymentTerm)
      result.data.paymentTerm = "One Time Payment";
    if (!result.data.paymentMonth && result.dueOn)
      result.data.paymentMonth = monthNameFromDate(result.dueOn);
    if (!result.data.agingActionQuality)
      result.data.agingActionQuality = "Ongoing Next Action";
    if (!result.data.lagStatus) {
      const todayStr = new Intl.DateTimeFormat("en-CA", {
        timeZone: await setting<string>("workspace.timezone", db),
      }).format(new Date());
      result.data.lagStatus =
        result.dueOn && result.dueOn < todayStr ? "Telat" : "On-going";
    }
  }
  if (type === "potential" && input.products) {
    const products = await setting<string[]>("master.products", db);
    if (input.products.some((p: string) => !products.includes(p)))
      throw new AppError(
        422,
        "PRODUCT_INVALID",
        "Produk tidak tersedia dalam master data.",
      );
  }
  return result;
}
export async function createRecord(
  type: ModuleKey,
  raw: unknown,
  actor: Actor,
) {
  canWrite(actor, type);
  if (["deals", "deal-admin"].includes(type))
    throw new AppError(
      422,
      "WORKFLOW_REQUIRED",
      "Data ini dibuat melalui alur Sales Deal.",
    );
  const input = validateInput(type, {
    ...(type === "potential"
      ? { funnel: "Prospect", temperature: "Cold" }
      : type === "outbound"
        ? { contactStatus: "Not contacted yet" }
        : {}),
    ...(raw as any),
  });
  return tx(async (db) => {
    if (
      actor.user.accountType === "intern" &&
      (["deals", "deal-admin", "receivables"].includes(type) ||
        (input.ownerId && input.ownerId !== actor.user.id))
    )
      throw new AppError(
        403,
        "INTERN_SCOPE",
        "Akun magang tidak dapat membuat / menugaskan data tersebut.",
      );
    await validateMasters(db, type, input);
    const data = await enrich(db, actor, type, input),
      statuses =
        type === "potential"
          ? await setting<string[]>("pipeline.stages", db)
          : getModule(type)!.statuses;
    data.status =
      input.status && statuses.includes(input.status)
        ? input.status
        : statuses[0];
    if (input.status && !statuses.includes(input.status))
      throw new AppError(422, "STAGE_INVALID", "Tahap tidak tersedia.");
    if (type === "potential") {
      syncPotentialWeeklyNextAction(data.data, {
        status: data.status,
        outcome: "open",
      });
    }
    if (type === "leads") {
      delete data.data.confirmDuplicate;
      delete data.data.clearDuplicateReview;
      const dups = await findRecordDuplicates(db, {
        company: data.company,
        email: data.data?.email,
        phone: data.data?.phone,
        types: ["leads"],
      });
      if (dups.length > 0) {
        if (!input.confirmDuplicate) {
          throw new AppError(
            409,
            "DUPLICATE_CONFIRM_REQUIRED",
            `A lead with a matching company or contact already exists in All Leads (${dups.map((d) => `${d.code} ${d.company}`).join(", ")}). Confirm to add anyway.`,
          );
        }
        data.data.duplicateReview = {
          status: "pending",
          flaggedAt: new Date().toISOString(),
          flaggedBy: actor.user.name,
          matches: dups.map((d) => ({
            id: d.id,
            code: d.code,
            company: d.company,
            matchBy: d.matchBy,
          })),
        };
      }
    }
    if (
      type === "potential" &&
      ["Warm", "Hot"].includes(data.data?.temperature)
    )
      assertBant({ amount: data.amount, data: data.data });
    if (type === "tracking") data.status = "Selesai";
    if (type === "receivables" && (!data.amount || toMinor(data.amount) <= 0n))
      throw new AppError(
        422,
        "AMOUNT_INVALID",
        "Nilai tagihan harus lebih dari nol.",
      );
    const row = await insertRecord(db, actor, type, data);
    if (type === "receivables")
      await db.query(
        "INSERT INTO crm_lh.invoices(record_id,invoice_number) VALUES($1,$2)",
        [row.id, input.invoiceNumber],
      );
    if (type === "tracking") {
      const p = await recordById(data.opportunityId, actor, db, true);
      if (p.outcome !== "open" || p.archived_at)
        throw new AppError(
          422,
          "OPPORTUNITY_CLOSED",
          "Potential sudah ditutup.",
        );
      const configuredStages = await setting<string[]>("pipeline.stages", db);
      if (
        input.stageUpdate &&
        configuredStages.indexOf(input.stageUpdate) <
          configuredStages.indexOf(p.status) &&
        String(input.notes || "").trim().length < 5
      )
        throw new AppError(
          422,
          "REASON_REQUIRED",
          "Isi catatan alasan sebelum kembali ke tahap sebelumnya.",
        );
      if (input.stageUpdate && !configuredStages.includes(input.stageUpdate))
        throw new AppError(
          422,
          "STAGE_INVALID",
          "Tahap Potential tidak tersedia.",
        );
      const occurredOn =
        input.occurredOn ||
        new Intl.DateTimeFormat("en-CA", {
          timeZone: await setting<string>("workspace.timezone", db),
        }).format(new Date());
      if (
        occurredOn >
        new Intl.DateTimeFormat("en-CA", {
          timeZone: await setting<string>("workspace.timezone", db),
        }).format(new Date())
      )
        throw new AppError(
          422,
          "ACTIVITY_FUTURE",
          "Aktivitas selesai tidak dapat bertanggal di masa depan. Gunakan tanggal tindak lanjut untuk rencana berikutnya.",
        );
      const last: Record<string, unknown> = {
        ...p.data,
        temperature: input.stageUpdate
          ? stageTemperature(
              input.stageUpdate,
              String(p.data.temperature || "Cold"),
            )
          : p.data.temperature || "Cold",
        nextAction: input.nextAction || p.data.nextAction,
        lastMeaningfulActivityAt: new Date().toISOString(),
      };
      if (["Warm", "Hot"].includes(String(last.temperature)))
        assertBant({ amount: p.amount, data: last });
      await actorContext(
        db,
        actor,
        "tracking.activity",
        input.notes || input.title,
      );
      await db.query(
        "UPDATE crm_lh.records SET data=$1,due_on=coalesce($2,due_on),status=$3,version=version+1,updated_at=now() WHERE id=$4",
        [
          JSON.stringify(last),
          input.dueOn || null,
          input.stageUpdate || p.status,
          p.id,
        ],
      );
      await event(db, actor, p.id, "activity", input.title, p.version + 1);
    }
    return row;
  });
}
export async function updateRecord(id: string, raw: unknown, actor: Actor) {
  return tx(async (db) => {
    const r = await recordById(id, actor, db, true);
    if (r.archived_at)
      throw new AppError(
        422,
        "RECORD_ARCHIVED",
        "Pulihkan data sebelum melanjutkan proses.",
      );
    canWrite(actor, r.type);
    if (["deals", "deal-admin", "receivables"].includes(r.type))
      throw new AppError(
        422,
        "COMMAND_REQUIRED",
        "Gunakan tindakan khusus untuk mengubah data ini.",
      );
    if (r.type === "potential" && r.outcome !== "open")
      throw new AppError(
        422,
        "OPPORTUNITY_CLOSED",
        "Potential sudah ditutup. Histori tetap tersedia.",
      );
    const input = validateInput(r.type, raw, true);
    if (r.type === "potential" && input.status && input.status !== r.status)
      throw new AppError(
        422,
        "STAGE_COMMAND_REQUIRED",
        "Perpindahan tahap dilakukan melalui Leads Tracking agar alasan dan riwayat lengkap.",
      );
    if (r.archived_at)
      throw new AppError(
        422,
        "RECORD_ARCHIVED",
        "Pulihkan data sebelum mengedit.",
      );
    if (
      actor.user.accountType === "intern" &&
      input.ownerId &&
      input.ownerId !== actor.user.id
    )
      throw new AppError(
        403,
        "INTERN_SCOPE",
        "Magang tidak dapat melakukan handover.",
      );
    await validateMasters(db, r.type, input, r.data);
    await actorContext(db, actor, "record.edit");
    if (
      input.ownerId &&
      !(
        await db.query(
          "SELECT 1 FROM crm_lh.users WHERE id=$1 AND active AND (access_expires_at IS NULL OR access_expires_at>now())",
          [input.ownerId],
        )
      ).rowCount
    )
      throw new AppError(
        422,
        "OWNER_INVALID",
        "PIC tidak aktif atau tidak ditemukan.",
      );
    if (input.version !== r.version)
      throw new AppError(
        409,
        "VERSION_CONFLICT",
        "Data diperbarui oleh anggota tim lain. Muat ulang sebelum menyimpan.",
      );
    for (const field of ["leadId", "opportunityId", "dealId"])
      if (
        input[field] &&
        input[field] !==
          (
            {
              leadId: r.lead_id,
              opportunityId: r.opportunity_id,
              dealId: r.deal_id,
            } as any
          )[field]
      )
        throw new AppError(
          422,
          "RELATION_IMMUTABLE",
          "Hubungan data tidak dapat dipindahkan lewat edit biasa.",
        );
    const allowed =
      r.type === "potential"
        ? await setting<string[]>("pipeline.stages", db)
        : getModule(r.type)!.statuses;
    if (
      input.status &&
      input.status !== r.status &&
      !allowed.includes(input.status)
    )
      throw new AppError(422, "STATUS_INVALID", "Status tidak valid.");
    if (r.type === "documents" && (input.status === "Completed" || input.sentOn)) {
      if (input.sentOn && !input.status) input.status = "Completed";
      if (input.status === "Completed" && !input.sentOn && !r.data.sentOn) {
        input.sentOn = new Intl.DateTimeFormat("en-CA", {
          timeZone: await setting<string>("workspace.timezone", db),
        }).format(new Date());
      }
      const files = await db.query(
        "SELECT 1 FROM crm_lh.files WHERE record_id=$1",
        [r.id],
      );
      if (!files.rowCount && !input.sentOn && !r.data.sentOn)
        throw new AppError(
          422,
          "DOCUMENT_OUTPUT_REQUIRED",
          "Isi Tanggal Dikirim Admin atau unggah hasil dokumen ke Google Drive sebelum menyelesaikan request.",
        );
    }
    const data = { ...r.data };
    for (const [k, v] of Object.entries(input))
      if (!["version", "status", "ownerId"].includes(k) && v !== undefined)
        data[k] = v;
    if (r.type === "documents") {
      const docType = String(data.documentType || "Dokumen");
      const reqType = String(data.requestType || "");
      if (input.requestedOn && !input.dueOn) {
        const slaDays = getDocumentSlaDays(docType, reqType);
        input.dueOn = addWorkingDays(String(input.requestedOn), slaDays);
        data.dueOn = input.dueOn;
      }
      input.title = `${r.company || "Lead"} ${docType.toUpperCase()}`.trim();
    }
    if (r.type === "receivables" && input.dueOn && !input.paymentMonth) {
      const m = monthNameFromDate(String(input.dueOn));
      if (m) data.paymentMonth = m;
    }
    if (r.type === "potential" && input.status && input.status !== r.status)
      data.temperature = stageTemperature(
        input.status,
        String(data.temperature || "Cold"),
      );
    if (r.type === "leads") {
      delete data.confirmDuplicate;
      delete data.clearDuplicateReview;
      if (input.clearDuplicateReview && canAdmin(actor.user.role) && data.duplicateReview) {
        data.duplicateReview = {
          ...data.duplicateReview,
          status: "checked",
          checkedAt: new Date().toISOString(),
          checkedBy: actor.user.name,
        };
      }
    }
    if (r.type === "potential") {
      syncPotentialWeeklyNextAction(data, {
        enteredAt: r.entered_at,
        outcome: r.outcome,
        archivedAt: r.archived_at,
        status: input.status || r.status,
        closedAt: r.closed_at,
        lostAt: r.lost_at,
        rejectedAt: r.rejected_at,
        updatedAt: r.updated_at,
      });
    }
    if (
      r.type === "potential" &&
      ["Warm", "Hot"].includes(String(data.temperature))
    )
      assertBant({
        amount: Object.hasOwn(input, "amount") ? input.amount : r.amount,
        data,
      });
    const updated = await db.query(
      `UPDATE crm_lh.records SET title=$1,company=$2,status=$3,amount=$4,owner_id=$5,due_on=$6,data=$7,version=version+1,updated_at=now() WHERE id=$8 RETURNING *`,
      [
        input.title ||
          (["leads", "outbound"].includes(r.type)
            ? input.company
            : undefined) ||
          r.title,
        input.company || r.company,
        input.status || r.status,
        Object.hasOwn(input, "amount") ? input.amount : r.amount,
        input.ownerId || r.owner_id,
        Object.hasOwn(input, "dueOn") ? input.dueOn : r.due_on,
        JSON.stringify(data),
        r.id,
      ],
    );
    if (
      r.type === "documents" &&
      (input.status === "Completed" || input.sentOn) &&
      r.status !== "Completed" &&
      r.owner_id !== actor.user.id
    ) {
      await notify(
        db,
        r.owner_id,
        "Document Ready",
        `${r.title} has been sent by Admin.`,
        r.id,
      );
    }
    if (
      input.ownerId &&
      input.ownerId !== r.owner_id &&
      input.ownerId !== actor.user.id
    ) {
      await notify(
        db,
        input.ownerId,
        "Record Assigned",
        `${r.code} · ${r.company} assigned to you.`,
        r.id,
      );
    }
    if (r.type === "leads") {
      const companyChanged = input.company && input.company !== r.company;
      const contactKeys = ["contact", "jobTitle", "phone", "email"] as const;
      const contactChanged = contactKeys.some(
        (k) =>
          Object.hasOwn(input, k) &&
          String(data[k] ?? "") !== String(r.data?.[k] ?? ""),
      );
      if (companyChanged || contactChanged) {
        const contactPatch = JSON.stringify({
          contact: data.contact ?? null,
          jobTitle: data.jobTitle ?? null,
          phone: data.phone ?? null,
          email: data.email ?? null,
        });
        const propagated = await db.query(
          "UPDATE crm_lh.records SET company=$1,data=data||$3::jsonb,version=version+1,updated_at=now() WHERE lead_id=$2 AND type NOT IN ('deals','deal-admin','receivables') RETURNING id,version",
          [input.company || r.company, r.id, contactPatch],
        );
        for (const child of propagated.rows)
          await event(
            db,
            actor,
            child.id,
            "master.updated",
            "Company & contact synced from All Leads",
            child.version,
          );
        await audit(
          {
            requestId: actor.requestId,
            actor: actor.user,
            action: "lead.master.propagate",
            module: "leads",
            target: r.id,
            detail: { affected: propagated.rowCount },
          },
          db,
        );
      }
    }
    await event(
      db,
      actor,
      r.id,
      "updated",
      input.status && input.status !== r.status
        ? `Status: ${r.status} → ${input.status}`
        : "Informasi diperbarui",
      r.version + 1,
    );
    await audit(
      {
        requestId: actor.requestId,
        actor: actor.user,
        action: "record.update",
        module: r.type,
        target: r.id,
        detail: {
          before: safeAuditData(r.data),
          after: safeAuditData(data),
          statusBefore: r.status,
          statusAfter: input.status || r.status,
        },
      },
      db,
    );
    if (input.ownerId && input.ownerId !== r.owner_id)
      await notify(db, input.ownerId, "Assignment diperbarui", r.title, r.id);
    if (r.type === "documents" && input.status === "Completed")
      await notify(
        db,
        r.created_by as unknown as string,
        "Dokumen selesai",
        r.title,
        r.id,
      );
    return updated.rows[0];
  });
}
export async function idempotent<T>(
  actor: Actor,
  scope: string,
  key: string,
  body: unknown,
  fn: (db: DB) => Promise<T>,
): Promise<T> {
  if (!z.uuid().safeParse(key).success)
    throw new AppError(
      422,
      "IDEMPOTENCY_REQUIRED",
      "Kunci aksi tidak valid. Muat ulang dan coba lagi.",
    );
  const hash = hashToken(JSON.stringify(body));
  return tx(async (db) => {
    await db.query(
      "INSERT INTO crm_lh.command_keys(actor_id,key,scope,payload_hash) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING",
      [actor.user.id, key, scope, hash],
    );
    const { rows } = await db.query(
      "SELECT * FROM crm_lh.command_keys WHERE actor_id=$1 AND key=$2 AND scope=$3 FOR UPDATE",
      [actor.user.id, key, scope],
    );
    if (rows[0].payload_hash !== hash)
      throw new AppError(
        409,
        "KEY_PAYLOAD_MISMATCH",
        "Kunci aksi sudah dipakai untuk data berbeda.",
      );
    if (rows[0].result) return rows[0].result as T;
    const result = await fn(db);
    await db.query(
      "UPDATE crm_lh.command_keys SET result=$1 WHERE actor_id=$2 AND key=$3 AND scope=$4",
      [JSON.stringify(result), actor.user.id, key, scope],
    );
    return result;
  });
}
export async function promoteRecord(
  id: string,
  target: ModuleKey,
  title: string,
  actor: Actor,
  key: string,
) {
  return idempotent(
    actor,
    `promote:${id}`,
    key,
    { target, title },
    async (db) => {
      const r = await recordById(id, actor, db, true);
      if (r.archived_at)
        throw new AppError(
          422,
          "RECORD_ARCHIVED",
          "Pulihkan data sebelum melanjutkan proses.",
        );
      canWrite(actor, r.type);
      canWrite(actor, target);
      const valid =
        (r.type === "outbound" && target === "leads") ||
        (r.type === "leads" &&
          ["potential", "ideation", "bd"].includes(target)) ||
        (["ideation", "bd"].includes(r.type) && target === "potential");
      if (!valid)
        throw new AppError(
          422,
          "TRANSITION_INVALID",
          "Perpindahan ini tidak diperbolehkan.",
        );
      if (r.type === "outbound" && r.lead_id)
        return recordById(r.lead_id, actor, db);
      if (["ideation", "bd"].includes(r.type) && r.opportunity_id)
        return recordById(r.opportunity_id, actor, db);
      const leadId = r.type === "leads" ? r.id : r.lead_id;
      const stages =
        target === "potential"
          ? await setting<string[]>("pipeline.stages", db)
          : getModule(target)!.statuses;
      const created = await insertRecord(db, actor, target, {
        amount: r.amount,
        company: r.company,
        title:
          target === "leads"
            ? r.company
            : title || `${r.company} / ${getModule(target)!.label}`,
        status: stages[0],
        leadId,
        dueOn: r.due_on
          ? String(r.due_on).slice(0, 10)
          : r.data?.dueOn
            ? String(r.data.dueOn).slice(0, 10)
            : undefined,
        data: {
          ...r.data,
          ...(r.type === "outbound" && target === "leads"
            ? {
                source: String(r.data.source || "Outbound"),
                direction: "Outbound",
                channel: String(
                  r.data.channel || (r.data.linkedin ? "LinkedIn" : "Outbound"),
                ),
                ...(r.data.linkedin && !r.data.website
                  ? { website: r.data.linkedin }
                  : {}),
              }
            : {}),
          originRecordId: r.id,
        },
        ownerId: r.owner_id,
      });
      if (r.type === "outbound")
        await db.query(
          "UPDATE crm_lh.records SET lead_id=$1,version=version+1,updated_at=now() WHERE id=$2",
          [created.id, r.id],
        );
      if (["ideation", "bd"].includes(r.type))
        await db.query(
          "UPDATE crm_lh.records SET opportunity_id=$1,version=version+1,updated_at=now() WHERE id=$2",
          [created.id, r.id],
        );
      await event(
        db,
        actor,
        r.id,
        "promoted",
        `Terhubung ke ${created.code}`,
        r.version + 1,
      );
      return created;
    },
  );
}
export async function bulkOutbound(raw: unknown, actor: Actor) {
  const body = z
    .object({
      ids: z.array(z.uuid()).min(1).max(200),
      action: z.enum(["promote", "update"]),
      status: z.string().trim().optional(),
      contactStatus: z.string().trim().optional(),
    })
    .parse(raw);
  canWrite(actor, "outbound");
  if (body.action === "promote") canWrite(actor, "leads");
  if (body.action === "update") {
    if (!body.status && !body.contactStatus)
      throw new AppError(
        400,
        "INVALID_BULK_UPDATE",
        "Pilih Stage/Status atau Status Kontak yang ingin diubah.",
      );
    if (body.status && !OUTBOUND_STAGES.includes(body.status))
      throw new AppError(400, "INVALID_STAGE", "Stage outbound tidak valid.");
    if (body.contactStatus && !CONTACT_STATUSES.includes(body.contactStatus))
      throw new AppError(
        400,
        "INVALID_CONTACT_STATUS",
        "Status kontak tidak valid.",
      );
  }
  return tx(async (db) => {
    const rows = (
      await db.query(
        "SELECT * FROM crm_lh.records WHERE id = ANY($1::uuid[]) AND type='outbound' FOR UPDATE",
        [body.ids],
      )
    ).rows as RecordItem[];
    let processed = 0,
      skipped = 0;
    const leadStage = getModule("leads")!.statuses[0];
    for (const r of rows) {
      if (r.archived_at) {
        skipped++;
        continue;
      }
      if (body.action === "promote") {
        if (r.lead_id) {
          skipped++;
          continue;
        }
        const created = await insertRecord(db, actor, "leads", {
          amount: r.amount,
          company: r.company,
          title: r.company,
          status: leadStage,
          dueOn: r.due_on
            ? String(r.due_on).slice(0, 10)
            : r.data?.dueOn
              ? String(r.data.dueOn).slice(0, 10)
              : undefined,
          data: {
            ...r.data,
            source: String(r.data.source || "Outbound"),
            direction: "Outbound",
            channel: String(
              r.data.channel || (r.data.linkedin ? "LinkedIn" : "Outbound"),
            ),
            ...(r.data.linkedin && !r.data.website
              ? { website: r.data.linkedin }
              : {}),
            originRecordId: r.id,
          },
          ownerId: r.owner_id,
        });
        await db.query(
          "UPDATE crm_lh.records SET lead_id=$1,version=version+1,updated_at=now() WHERE id=$2",
          [created.id, r.id],
        );
        await event(
          db,
          actor,
          r.id,
          "promoted",
          `Dipindahkan massal ke ${created.code}`,
          r.version + 1,
        );
        processed++;
      } else {
        const nextStatus = body.status || r.status;
        const nextData = {
          ...r.data,
          ...(body.contactStatus ? { contactStatus: body.contactStatus } : {}),
        };
        await db.query(
          "UPDATE crm_lh.records SET status=$1,data=$2,version=version+1,updated_at=now() WHERE id=$3",
          [nextStatus, JSON.stringify(nextData), r.id],
        );
        const notes = [
          body.status ? `Stage → ${body.status}` : "",
          body.contactStatus ? `Status kontak → ${body.contactStatus}` : "",
        ]
          .filter(Boolean)
          .join(", ");
        await event(
          db,
          actor,
          r.id,
          "updated",
          `Pembaruan massal: ${notes}`,
          r.version + 1,
        );
        processed++;
      }
    }
    await audit(
      {
        requestId: actor.requestId,
        actor: actor.user,
        action:
          body.action === "promote"
            ? "outbound.bulk.promote"
            : "outbound.bulk.update",
        module: "outbound",
        detail: {
          requested: body.ids.length,
          processed,
          skipped,
          status: body.status,
          contactStatus: body.contactStatus,
        },
      },
      db,
    );
    return { ok: true, processed, skipped };
  });
}
export async function won(id: string, raw: unknown, actor: Actor, key: string) {
  if (!["Lead", "Manager"].includes(actor.user.role))
    throw new AppError(
      403,
      "WON_FORBIDDEN",
      "Hanya Lead atau Manager yang dapat menyetujui deal.",
    );
  const body = z
    .object({
      version: z.number().int(),
      amount: positiveAmount,
      proof: z.string().trim().max(2000).optional().default(""),
      dealOn: z.iso.date(),
      scope: z.string().trim().min(5).max(10000),
      plantingOn: z.iso.date().optional(),
    })
    .parse(raw);
  if (toMinor(body.amount) <= 0n)
    throw new AppError(
      422,
      "AMOUNT_INVALID",
      "Nilai deal harus lebih dari nol.",
    );
  return idempotent(actor, `won:${id}`, key, body, async (db) => {
    const r = await recordById(id, actor, db, true);
    if (r.archived_at)
      throw new AppError(
        422,
        "RECORD_ARCHIVED",
        "Pulihkan data sebelum melanjutkan proses.",
      );
    if (r.type !== "potential")
      throw new AppError(422, "POTENTIAL_REQUIRED", "Pilih Potential.");
    const existing = await db.query(
      "SELECT * FROM crm_lh.records WHERE opportunity_id=$1 AND type='deals'",
      [id],
    );
    if (existing.rowCount) return existing.rows[0];
    if (r.version !== body.version)
      throw new AppError(
        409,
        "VERSION_CONFLICT",
        "Potential sudah berubah. Tinjau data terbaru.",
      );
    if (r.outcome !== "open")
      throw new AppError(422, "OPPORTUNITY_CLOSED", "Potential sudah ditutup.");
    if (!Array.isArray(r.data.products) || !r.data.products.length)
      throw new AppError(
        422,
        "PRODUCT_REQUIRED",
        "Lengkapi produk pada Potential terlebih dahulu.",
      );
    assertBant(r);
    await actorContext(db, actor, "tracking.deal", "Deal disetujui");
    const deal = await insertRecord(db, actor, "deals", {
      title: r.title,
      company: r.company,
      status: "Active",
      amount: body.amount,
      leadId: r.lead_id,
      opportunityId: r.id,
      ownerId: r.owner_id,
      data: {
        ...r.data,
        ...body,
        billingPlan: { status: "Draft", terms: [] },
        commercialSnapshot: {
          company: r.company,
          products: r.data.products,
          amount: body.amount,
        },
      },
    });
    const required = await setting<string[]>("documents.requiredChecklist", db);
    await insertRecord(db, actor, "deal-admin", {
      title: r.title,
      company: r.company,
      status: "Belum Lengkap",
      leadId: r.lead_id,
      opportunityId: r.id,
      dealId: deal.id,
      data: {
        checklist: required.map((label) => ({
          label,
          required: true,
          status: "pending",
          reason: "",
        })),
      },
    });
    await actorContext(db, actor, "tracking.deal", "Deal disetujui");
    await db.query(
      "UPDATE crm_lh.records SET outcome='won',data=$2,version=version+1,updated_at=now() WHERE id=$1",
      [
        r.id,
        JSON.stringify({
          ...r.data,
          temperature: "Hot",
          previousOpenStage: r.status,
        }),
      ],
    );
    await event(
      db,
      actor,
      r.id,
      "won",
      `Deal ${deal.code} disetujui`,
      r.version + 1,
    );
    await audit(
      {
        requestId: actor.requestId,
        actor: actor.user,
        action: "opportunity.won",
        module: "potential",
        target: id,
        detail: { dealId: deal.id, amount: body.amount },
      },
      db,
    );
    const recipients = await db.query(
      "SELECT id FROM crm_lh.users WHERE active AND role IN ('Lead','Admin','Analyst','Manager')",
    );
    for (const u of recipients.rows)
      await notify(
        db,
        u.id,
        "Deal baru siap ditangani",
        `${deal.code} · ${r.company}`,
        deal.id,
      );
    return deal;
  });
}
export async function closePotential(id: string, raw: unknown, actor: Actor) {
  const b = z
    .object({
      version: z.number().int(),
      outcome: z.enum(["lost", "rejected", "transferred", "open"]),
      reason: z.string().trim().min(5).max(1000),
      category: z.string().trim().max(120).optional(),
    })
    .parse(raw);
  return tx(async (db) => {
    const r = await recordById(id, actor, db, true);
    if (r.archived_at)
      throw new AppError(
        422,
        "RECORD_ARCHIVED",
        "Pulihkan data sebelum melanjutkan proses.",
      );
    canWrite(actor, r.type);
    if (r.type !== "potential" || r.outcome === "won")
      throw new AppError(
        422,
        "TRANSITION_INVALID",
        "Status ini tidak dapat diubah lewat tindakan tersebut.",
      );
    if (b.outcome === "open" && !["Lead", "Manager"].includes(actor.user.role))
      throw new AppError(
        403,
        "REOPEN_FORBIDDEN",
        "Reopen memerlukan Lead atau Manager.",
      );
    if (r.version !== b.version)
      throw new AppError(409, "VERSION_CONFLICT", "Data sudah berubah.");
    if (
      b.category &&
      !(await setting<string[]>("master.lossReasons", db)).includes(b.category)
    )
      throw new AppError(
        422,
        "MASTER_INVALID",
        "Pilih kategori penutupan dari Configuration.",
      );
    const data: Record<string, unknown> = {
      ...r.data,
      closureReason: b.reason,
      closureCategory: b.category || "Lainnya",
      ...(r.outcome === "open" ? { previousOpenStage: r.status } : {}),
    };
    if (["lost", "rejected"].includes(b.outcome) && !b.category)
      throw new AppError(
        422,
        "CATEGORY_REQUIRED",
        "Pilih kategori Lost / Rejected dari Configuration.",
      );
    if (b.outcome === "open") {
      data.previousOpenStage = "Pre-Meeting";
      data.temperature = "Cold";
    }
    await actorContext(db, actor, "tracking.outcome", b.reason);
    const updated = await db.query(
      "UPDATE crm_lh.records SET outcome=$1,data=$2,version=version+1,updated_at=now() WHERE id=$3 RETURNING *",
      [b.outcome, JSON.stringify(data), id],
    );
    await event(
      db,
      actor,
      id,
      "outcome",
      `Outcome: ${b.outcome}`,
      r.version + 1,
    );
    await audit(
      {
        requestId: actor.requestId,
        actor: actor.user,
        action: "opportunity.close",
        module: "potential",
        target: id,
        detail: { outcome: b.outcome },
      },
      db,
    );
    return updated.rows[0];
  });
}
export async function updateChecklist(id: string, raw: unknown, actor: Actor) {
  const b = z
    .object({
      version: z.number().int(),
      checklist: z
        .array(
          z.object({
            label: z.string().min(1).max(200),
            required: z.boolean(),
            status: z.enum(["pending", "completed", "not_applicable"]),
            reason: z.string().max(2000),
          }),
        )
        .max(100),
    })
    .parse(raw);
  if (!canWriteModule(actor.user.role, "deal-admin"))
    throw new AppError(
      403,
      "WRITE_FORBIDDEN",
      "Tidak memiliki izin mengubah checklist.",
    );
  if (
    b.checklist.some(
      (i) => i.status === "not_applicable" && i.reason.trim().length < 3,
    )
  )
    throw new AppError(
      422,
      "NA_REASON_REQUIRED",
      "Isi alasan untuk dokumen yang tidak berlaku.",
    );
  return tx(async (db) => {
    const r = await recordById(id, actor, db, true);
    if (r.archived_at)
      throw new AppError(
        422,
        "RECORD_ARCHIVED",
        "Pulihkan data sebelum melanjutkan proses.",
      );
    if (r.type !== "deal-admin")
      throw new AppError(
        422,
        "ADMIN_CASE_REQUIRED",
        "Bukan kasus administrasi.",
      );
    if (r.version !== b.version)
      throw new AppError(409, "VERSION_CONFLICT", "Checklist sudah berubah.");
    const req = b.checklist.filter(
        (i) => i.required && i.status !== "not_applicable",
      ),
      done = req.filter((i) => i.status === "completed").length;
    const status =
      req.length > 0 && done === req.length
        ? "Lengkap"
        : done > 0
          ? "Dalam Proses"
          : "Belum Lengkap";
    const updated = await db.query(
      "UPDATE crm_lh.records SET data=$1,status=$2,version=version+1,updated_at=now() WHERE id=$3 RETURNING *",
      [JSON.stringify({ ...r.data, checklist: b.checklist }), status, id],
    );
    await event(
      db,
      actor,
      id,
      "checklist",
      "Checklist dokumen diperbarui",
      r.version + 1,
    );
    await audit(
      {
        requestId: actor.requestId,
        actor: actor.user,
        action: "admin.checklist",
        module: "deal-admin",
        target: id,
        detail: { required: req.length, completed: done },
      },
      db,
    );
    return updated.rows[0];
  });
}
export async function balance(db: DB, id: string) {
  const r = await db.query(
    "SELECT coalesce(sum(amount),0)::text AS settled FROM crm_lh.allocations WHERE invoice_id=$1",
    [id],
  );
  return r.rows[0].settled as string;
}
export async function issueInvoice(id: string, actor: Actor, key: string) {
  canWrite(actor, "receivables");
  return idempotent(actor, `issue:${id}`, key, {}, async (db) => {
    const r = await recordById(id, actor, db, true);
    if (r.archived_at)
      throw new AppError(
        422,
        "RECORD_ARCHIVED",
        "Pulihkan data sebelum melanjutkan proses.",
      );
    if (
      r.type !== "receivables" ||
      r.status !== "Draft" ||
      !r.due_on ||
      !r.amount ||
      toMinor(r.amount) <= 0n
    )
      throw new AppError(
        422,
        "INVOICE_INVALID",
        "Tagihan tidak dapat diterbitkan. Periksa status, nilai, dan jatuh tempo.",
      );
    const deal = await recordById(r.deal_id!, actor, db, true);
    const current = await db.query(
      "SELECT coalesce(sum(amount),0)::text AS n FROM crm_lh.records WHERE deal_id=$1 AND type='receivables' AND status NOT IN ('Draft','Void')",
      [deal.id],
    );
    if (toMinor(current.rows[0].n) + toMinor(r.amount) > toMinor(deal.amount!))
      throw new AppError(
        422,
        "TERMS_EXCEED_DEAL",
        "Total tagihan melebihi nilai kesepakatan.",
      );
    const issuedOn = new Intl.DateTimeFormat("en-CA", {
      timeZone: await setting<string>("workspace.timezone", db),
    }).format(new Date());
    await db.query(
      "UPDATE crm_lh.invoices SET issued_on=$1 WHERE record_id=$2",
      [issuedOn, id],
    );
    const updated = await db.query(
      "UPDATE crm_lh.records SET status='Issued',version=version+1,updated_at=now() WHERE id=$1 RETURNING *",
      [id],
    );
    await event(
      db,
      actor,
      id,
      "invoice.issued",
      "Tagihan diterbitkan",
      r.version + 1,
    );
    await audit(
      {
        requestId: actor.requestId,
        actor: actor.user,
        action: "invoice.issue",
        module: "receivables",
        target: id,
      },
      db,
    );
    return updated.rows[0];
  });
}
export async function receivePayment(
  id: string,
  raw: unknown,
  actor: Actor,
  key: string,
) {
  canWrite(actor, "receivables");
  const b = z
    .object({
      amount: positiveAmount,
      reference: z.string().trim().min(3).max(200),
      receivedOn: z.iso.date(),
      evidenceFileId: z.uuid().optional(),
    })
    .parse(raw);
  if (toMinor(b.amount) <= 0n)
    throw new AppError(
      422,
      "AMOUNT_INVALID",
      "Pembayaran harus lebih dari nol.",
    );
  return idempotent(actor, `payment:${id}`, key, b, async (db) => {
    const r = await recordById(id, actor, db, true);
    if (r.archived_at)
      throw new AppError(
        422,
        "RECORD_ARCHIVED",
        "Pulihkan data sebelum melanjutkan proses.",
      );
    if (
      r.type !== "receivables" ||
      !["Issued", "Partially Paid"].includes(r.status)
    )
      throw new AppError(
        422,
        "INVOICE_NOT_OPEN",
        "Tagihan belum terbit atau sudah ditutup.",
      );
    const outstanding = toMinor(r.amount!) - toMinor(await balance(db, id));
    if (toMinor(b.amount) > outstanding)
      throw new AppError(
        422,
        "OVERPAYMENT",
        "Pembayaran melebihi sisa tagihan.",
      );
    if (b.evidenceFileId) {
      const file = await db.query(
        "SELECT 1 FROM crm_lh.files WHERE id=$1 AND record_id IN ($2,$3)",
        [b.evidenceFileId, id, r.deal_id],
      );
      if (!file.rowCount)
        throw new AppError(
          422,
          "EVIDENCE_INVALID",
          "Bukti pembayaran tidak terhubung ke tagihan/deal ini.",
        );
    }
    const paymentId = randomUUID();
    await db.query(
      "INSERT INTO crm_lh.payments(id,reference,amount,received_on,evidence_file_id,actor_id) VALUES($1,$2,$3,$4,$5,$6)",
      [
        paymentId,
        b.reference,
        b.amount,
        b.receivedOn,
        b.evidenceFileId || null,
        actor.user.id,
      ],
    );
    await db.query(
      "INSERT INTO crm_lh.allocations(id,payment_id,invoice_id,amount,actor_id) VALUES($1,$2,$3,$4,$5)",
      [randomUUID(), paymentId, id, b.amount, actor.user.id],
    );
    const status =
      toMinor(b.amount) === outstanding ? "Paid" : "Partially Paid";
    const nextData = { ...r.data };
    if (status === "Paid") {
      const dueStr = r.due_on
        ? new Date(r.due_on).toISOString().slice(0, 10)
        : "";
      nextData.paidOn = b.receivedOn;
      nextData.agingActionQuality = "Done, solved";
      nextData.lagStatus =
        dueStr && b.receivedOn > dueStr ? "Telat" : "On-Time";
      if (!nextData.paymentMonth)
        nextData.paymentMonth = monthNameFromDate(b.receivedOn);
    }
    await db.query(
      "UPDATE crm_lh.records SET status=$1,data=$2,version=version+1,updated_at=now() WHERE id=$3",
      [status, JSON.stringify(nextData), id],
    );
    await event(
      db,
      actor,
      id,
      "payment.verified",
      `Pembayaran terverifikasi: Rp${b.amount}`,
      r.version + 1,
    );
    if (r.owner_id !== actor.user.id) {
      await notify(
        db,
        r.owner_id,
        "Payment Verified",
        `${r.company} (${r.code}) marked ${status}.`,
        id,
      );
    }
    await audit(
      {
        requestId: actor.requestId,
        actor: actor.user,
        action: "payment.verify",
        module: "receivables",
        target: id,
        detail: { paymentId, amount: b.amount },
      },
      db,
    );
    return { paymentId, status };
  });
}
export async function reverseAllocation(
  id: string,
  raw: unknown,
  actor: Actor,
  key: string,
) {
  canWrite(actor, "receivables");
  const b = z.object({ reason: z.string().trim().min(5).max(1000) }).parse(raw);
  return idempotent(actor, `reverse:${id}`, key, b, async (db) => {
    const found = await db.query(
      "SELECT * FROM crm_lh.allocations WHERE id=$1",
      [id],
    );
    const a = found.rows[0];
    if (!a || a.reversal_of)
      throw new AppError(
        404,
        "ALLOCATION_NOT_FOUND",
        "Alokasi tidak ditemukan.",
      );
    await db.query("SELECT id FROM crm_lh.payments WHERE id=$1 FOR UPDATE", [
      a.payment_id,
    ]);
    const invoice = await recordById(a.invoice_id, actor, db, true);
    if (
      (
        await db.query(
          "SELECT 1 FROM crm_lh.allocations WHERE reversal_of=$1",
          [id],
        )
      ).rowCount
    )
      throw new AppError(409, "ALREADY_REVERSED", "Pembayaran sudah dibalik.");
    await db.query(
      "INSERT INTO crm_lh.allocations(id,payment_id,invoice_id,amount,reversal_of,reason,actor_id) VALUES($1,$2,$3,$4,$5,$6,$7)",
      [
        randomUUID(),
        a.payment_id,
        a.invoice_id,
        fromMinor(-toMinor(a.amount)),
        id,
        b.reason,
        actor.user.id,
      ],
    );
    const settled = toMinor(await balance(db, a.invoice_id));
    await db.query(
      "UPDATE crm_lh.records SET status=$1,version=version+1,updated_at=now() WHERE id=$2",
      [settled === 0n ? "Issued" : "Partially Paid", a.invoice_id],
    );
    await event(
      db,
      actor,
      invoice.id,
      "payment.reversed",
      "Koreksi pembayaran tercatat",
      invoice.version + 1,
    );
    await audit(
      {
        requestId: actor.requestId,
        actor: actor.user,
        action: "payment.reverse",
        module: "receivables",
        target: invoice.id,
        detail: { allocationId: id },
      },
      db,
    );
    return { ok: true };
  });
}
export async function quickWhatsappActivity(
  id: string,
  raw: unknown,
  actor: Actor,
) {
  const b = z
    .object({
      note: z.string().trim().max(500).optional(),
    })
    .strict()
    .parse(raw || {});
  return tx(async (db) => {
    const r = await recordById(id, actor, db, true);
    if (r.archived_at)
      throw new AppError(
        422,
        "RECORD_ARCHIVED",
        "Pulihkan data sebelum mencatat aktivitas.",
      );
    canWrite(actor, r.type);
    const contact = String(r.data.contact || r.company || "PIC Client");
    const phone = String(r.data.phone || "");
    const summary =
      b.note ||
      `Follow-up WhatsApp ke ${contact}${phone ? ` (${phone})` : ""}`;
    await actorContext(db, actor, "whatsapp.quick_log", summary);
    const nextData: Record<string, unknown> = {
      ...r.data,
      lastMeaningfulActivityAt: new Date().toISOString(),
    };
    if (
      r.type === "outbound" &&
      String(r.data.contactStatus || "Not contacted yet") ===
        "Not contacted yet"
    ) {
      nextData.contactStatus = "Contacted";
    }
    const updated = await db.query(
      "UPDATE crm_lh.records SET data=$1,version=version+1,updated_at=now() WHERE id=$2 RETURNING *",
      [JSON.stringify(nextData), r.id],
    );
    await event(db, actor, r.id, "activity", summary, r.version + 1);
    await audit(
      {
        requestId: actor.requestId,
        actor: actor.user,
        action: "whatsapp.followup",
        module: r.type,
        target: r.id,
        detail: { phone, contact },
      },
      db,
    );
    return updated.rows[0];
  });
}
