import { z } from "zod";
import type { AuthUser } from "./context";
import { AppError } from "./context";
import { MODULES } from "../shared/modules";
import { canAccessModule, type ModuleKey } from "../shared/permissions";
import { setting } from "./settings";
import { toMinor } from "./security";
const blank = (schema: z.ZodType) =>
  z.preprocess(
    (v) => (v === "" || v === undefined ? undefined : v),
    schema.optional(),
  );
export const filterSchema = z
  .object({
    q: blank(z.string().max(200)),
    status: blank(z.string().max(120)),
    owner: blank(z.uuid()),
    temperature: blank(z.enum(["Cold", "Warm", "Hot"])),
    outcome: blank(z.enum(["open", "won", "lost", "rejected", "transferred"])),
    source: blank(z.string().max(120)),
    product: blank(z.string().max(120)),
    from: blank(z.iso.date()),
    to: blank(z.iso.date()),
    dateField: z
      .enum(["entered", "closed", "handover", "updated"])
      .default("entered"),
    archive: z.enum(["active", "archived", "all"]).default("active"),
    sla: blank(z.enum(["overdue", "ontrack", "none"])),
    documentType: blank(z.string().max(120)),
    docSla: blank(z.enum(["Hijau", "Merah", "Normal"])),
    contactStatus: blank(z.string().max(120)),
    lagStatus: blank(z.enum(["On-going", "On-Time", "Telat"])),
    paymentMonth: blank(z.string().max(30)),
    health: blank(z.enum(["stagnant", "rotten", "either", "healthy"])),
    amountMin: blank(z.string().regex(/^\d{1,16}(\.\d{1,2})?$/)),
    amountMax: blank(z.string().regex(/^\d{1,16}(\.\d{1,2})?$/)),
    mine: z.enum(["true", "false", ""]).optional(),
    sort: z
      .enum([
        "updated",
        "entered",
        "company",
        "title",
        "status",
        "amount",
        "owner",
        "due",
        "sla",
        "temperature",
        "stagnant",
        "rotten",
      ])
      .default("updated"),
    direction: z.enum(["asc", "desc"]).default("desc"),
    page: z.coerce.number().int().min(1).max(100000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    module: blank(z.string().max(30)),
  })
  .strip();
export async function recordFilter(
  raw: Record<string, unknown>,
  user: AuthUser,
  type?: string,
) {
  const f = filterSchema.parse(raw) as {
    q?: string;
    status?: string;
    owner?: string;
    temperature?: string;
    outcome?: string;
    source?: string;
    product?: string;
    from?: string;
    to?: string;
    dateField: string;
    archive: string;
    sla?: string;
    documentType?: string;
    docSla?: string;
    contactStatus?: string;
    lagStatus?: string;
    paymentMonth?: string;
    health?: string;
    amountMin?: string;
    amountMax?: string;
    mine?: string;
    sort: string;
    direction: string;
    page: number;
    limit: number;
    module?: string;
  };
  if (f.from && f.to && f.from > f.to)
    throw new AppError(
      422,
      "DATE_RANGE",
      "Tanggal mulai harus sebelum tanggal akhir.",
    );
  if (f.amountMin && f.amountMax && toMinor(f.amountMin) > toMinor(f.amountMax))
    throw new AppError(
      422,
      "AMOUNT_RANGE",
      "Nilai minimum harus di bawah maksimum.",
    );
  const modules = MODULES.filter(
    (m) =>
      canAccessModule(user.role, m.key) &&
      !(
        user.accountType === "intern" &&
        ["deals", "deal-admin", "receivables"].includes(m.key)
      ),
  ).map((m) => m.key);
  const requested = type || f.module;
  if (
    requested &&
    requested !== "all" &&
    !modules.includes(requested as ModuleKey)
  )
    throw new AppError(
      403,
      "MODULE_FORBIDDEN",
      "Modul ini tidak dapat diakses.",
    );
  const params: any[] = [];
  const clauses: string[] = [];
  const add = (value: unknown, sql: (n: number) => string) => {
    params.push(value);
    clauses.push(sql(params.length));
  };
  if (requested && requested !== "all") add(requested, (n) => `r.type=$${n}`);
  else add(modules, (n) => `r.type=ANY($${n}::text[])`);
  if (f.archive === "active") clauses.push("r.archived_at IS NULL");
  else if (f.archive === "archived") clauses.push("r.archived_at IS NOT NULL");
  if (user.accountType === "intern")
    add(user.id, (n) => `(r.owner_id=$${n} OR r.created_by=$${n})`);
  if (f.q)
    add(
      `%${f.q.replace(/[%_\\]/g, "\\$&")}%`,
      (n) =>
        `(r.title ILIKE $${n} OR r.company ILIKE $${n} OR r.code ILIKE $${n} OR r.data->>'contact' ILIKE $${n})`,
    );
  for (const [key, column] of [
    ["status", "r.status"],
    ["owner", "r.owner_id"],
    ["temperature", "r.data->>'temperature'"],
    ["outcome", "r.outcome"],
    ["source", "r.data->>'source'"],
  ] as const)
    if (f[key]) add(f[key], (n) => `${column}=$${n}`);
  if (f.mine === "true") add(user.id, (n) => `r.owner_id=$${n}`);
  if (f.product) add(f.product, (n) => `r.data->'products' ? $${n}`);
  const dateColumn = {
    entered: "r.entered_at",
    closed: "r.closed_at",
    handover: "r.handover_at",
    updated: "r.updated_at",
  }[f.dateField as "entered"];
  const zone = await setting<string>("workspace.timezone");
  if (f.from) {
    params.push(zone);
    const zIndex = params.length;
    add(
      f.from,
      (n) => `${dateColumn}>=($${n}::date::timestamp AT TIME ZONE $${zIndex})`,
    );
  }
  if (f.to) {
    params.push(zone);
    const zIndex = params.length;
    add(
      f.to,
      (n) =>
        `${dateColumn}<((($${n}::date+1)::timestamp) AT TIME ZONE $${zIndex})`,
    );
  }
  if (f.amountMin) add(f.amountMin, (n) => `r.amount>=$${n}::numeric`);
  if (f.amountMax) add(f.amountMax, (n) => `r.amount<=$${n}::numeric`);
  if (f.sla === "overdue")
    clauses.push("r.outcome='open' AND r.sla_due_at<now()");
  if (f.sla === "ontrack")
    clauses.push("r.outcome='open' AND r.sla_due_at>=now()");
  if (f.sla === "none") clauses.push("r.sla_due_at IS NULL");
  if (f.documentType)
    add(f.documentType, (n) => `r.data->>'documentType'=$${n}`);
  if (f.contactStatus)
    add(f.contactStatus, (n) => `r.data->>'contactStatus'=$${n}`);
  if (f.docSla === "Hijau")
    clauses.push(
      "(r.status='Completed' OR coalesce(r.data->>'sentOn','')<>'')",
    );
  if (f.docSla === "Merah")
    clauses.push(
      "(r.status<>'Completed' AND coalesce(r.data->>'sentOn','')='' AND r.due_on IS NOT NULL AND r.due_on < (now() AT TIME ZONE 'Asia/Makassar')::date)",
    );
  if (f.docSla === "Normal")
    clauses.push(
      "(r.status<>'Completed' AND coalesce(r.data->>'sentOn','')='' AND (r.due_on IS NULL OR r.due_on >= (now() AT TIME ZONE 'Asia/Makassar')::date))",
    );
  if (f.lagStatus) {
    if (f.lagStatus === "Telat") {
      clauses.push(
        "(r.data->>'lagStatus'='Telat' OR (r.status NOT IN ('Paid','Void') AND r.due_on IS NOT NULL AND r.due_on < (now() AT TIME ZONE 'Asia/Makassar')::date))",
      );
    } else if (f.lagStatus === "On-Time") {
      clauses.push("r.data->>'lagStatus'='On-Time'");
    } else {
      clauses.push(
        "(coalesce(r.data->>'lagStatus','') IN ('','On-going') AND NOT (r.status NOT IN ('Paid','Void') AND r.due_on IS NOT NULL AND r.due_on < (now() AT TIME ZONE 'Asia/Makassar')::date))",
      );
    }
  }
  if (f.paymentMonth)
    add(f.paymentMonth, (n) => `r.data->>'paymentMonth'=$${n}`);
  if (f.health) {
    const condition = {
      stagnant: "h.stagnant",
      rotten: "h.rotten",
      either: "(h.stagnant OR h.rotten)",
      healthy: "(NOT h.stagnant AND NOT h.rotten)",
    }[f.health];
    clauses.push(
      `EXISTS(SELECT 1 FROM crm_lh.opportunity_health h WHERE h.id=r.id AND ${condition})`,
    );
  }
  const column = {
    updated: "r.updated_at",
    entered: "r.entered_at",
    company: "r.company",
    title: "r.title",
    status: "r.status",
    amount: "r.amount",
    owner: "u.name",
    due: "r.due_on",
    sla: "r.sla_due_at",
    temperature: "r.data->>'temperature'",
    stagnant:
      "(SELECT h.stagnant_days FROM crm_lh.opportunity_health h WHERE h.id=r.id)",
    rotten:
      "(SELECT h.rotten_days FROM crm_lh.opportunity_health h WHERE h.id=r.id)",
  }[f.sort as "updated"];
  return {
    f,
    params,
    where: clauses.join(" AND "),
    order: `${column} ${f.direction} NULLS LAST,r.id ${f.direction}`,
    modules,
  };
}
