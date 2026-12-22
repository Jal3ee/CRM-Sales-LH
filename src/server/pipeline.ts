import {
  normalizePhone,
  validPhone,
  sourceDirection,
} from "../shared/crm-fields";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { pool, tx, type DB } from "./db";
import { AppError } from "./context";
import { recordById, event, notify, type Actor } from "./records";
import { canWriteModule } from "../shared/permissions";
import {
  missingBant,
  TEMPERATURES,
  stageTemperature,
} from "../shared/pipeline";
import { setting } from "./settings";
import { audit } from "./audit";
export async function actorContext(
  db: DB,
  actor: Actor,
  source: string,
  reason = "",
) {
  await db.query(
    "SELECT set_config('crm.actor_id',$1,true),set_config('crm.source',$2,true),set_config('crm.reason',$3,true)",
    [actor.user.id, source, reason],
  );
}
export function assertBant(record: {
  amount?: string | null;
  data: Record<string, unknown>;
}) {
  const missing = missingBant(record);
  if (missing.length)
    throw new AppError(
      422,
      "BANT_REQUIRED",
      `Lengkapi BANT sebelum Warm/Hot atau Deal: ${missing.join(", ")}.`,
    );
}
export async function validateMasters(
  db: DB,
  type: string,
  input: Record<string, any>,
  current?: Record<string, unknown>,
) {
  const fields: Record<string, string> = {
    source: "master.sources",
    channel: "master.channels",
    industry: "master.industries",
    city: "master.cities",
  };
  if (type === "leads")
    for (const [field, key] of Object.entries(fields))
      if (
        input[field] &&
        input[field] !== current?.[field] &&
        !(await setting<string[]>(key, db)).includes(input[field])
      )
        throw new AppError(
          422,
          "MASTER_INVALID",
          `Pilihan ${field} tidak ada di Configuration.`,
        );
  if (input.phone) {
    input.phone = normalizePhone(input.phone);
    if (!validPhone(input.phone))
      throw new AppError(
        422,
        "PHONE_FORMAT",
        "Gunakan nomor internasional, contoh +628123456789. Awalan 08 otomatis dinormalisasi ke +62.",
      );
  }
  if (
    input.linkedin &&
    !/^https:\/\/(www\.)?linkedin\.com\//i.test(input.linkedin)
  )
    throw new AppError(
      422,
      "LINKEDIN_INVALID",
      "Gunakan URL LinkedIn https://www.linkedin.com/...",
    );
  if (
    type === "potential" &&
    input.funnel &&
    !(await setting<string[]>("master.funnels", db)).includes(input.funnel) &&
    input.funnel !== current?.funnel
  )
    throw new AppError(
      422,
      "FUNNEL_INVALID",
      "Pilih Funnel dari Configuration.",
    );
  if (type === "leads" && input.source) {
    const direction = sourceDirection(
      input.source,
      await setting<string[]>("master.sourceDirections", db),
    );
    if (!direction)
      throw new AppError(
        422,
        "SOURCE_MAPPING_REQUIRED",
        "Source belum dipetakan ke In/Out di Configuration.",
      );
    input.direction = direction;
  }
  if (
    type === "potential" &&
    input.products &&
    input.products.some(
      (p: string) => !((current?.products as string[]) || []).includes(p),
    )
  ) {
    const products = await setting<string[]>("master.products", db);
    if (input.products.some((p: string) => !products.includes(p)))
      throw new AppError(
        422,
        "PRODUCT_INVALID",
        "Pilih produk dari Configuration.",
      );
  }
}
export async function transitionPotential(
  id: string,
  raw: unknown,
  actor: Actor,
) {
  const b = z
    .object({
      version: z.number().int().positive(),
      stage: z.string().min(1).max(120),
      temperature: z.enum(TEMPERATURES),
      reason: z.string().trim().max(2000).default(""),
      bant: z
        .object({
          amount: z
            .string()
            .refine(
              (s) => s === "" || /^\d{1,16}(\.\d{1,2})?$/.test(s),
              "Budget harus angka rupiah.",
            ),
          authority: z.string().trim().max(500),
          jobLevel: z.string().trim().max(120).optional(),
          budgetStatus: z.string().trim().max(80).optional(),
          needs: z.union([
            z.string().trim().max(10000),
            z.array(z.string().trim().max(160)).max(30),
          ]),
          needsNotes: z.string().trim().max(10000).optional(),
          timeline: z.string().trim().max(500),
          targetLocation: z.array(z.string().trim().max(160)).max(30).optional(),
        })
        .strict()
        .optional(),
    })
    .strict()
    .parse(raw);
  if (!canWriteModule(actor.user.role, "tracking"))
    throw new AppError(
      403,
      "WRITE_FORBIDDEN",
      "Akses perpindahan tahap tidak diizinkan.",
    );
  return tx(async (db) => {
    const r = await recordById(id, actor, db, true);
    if (r.type !== "potential" || r.archived_at || r.outcome !== "open")
      throw new AppError(
        422,
        "OPPORTUNITY_CLOSED",
        "Potential ditutup / diarsipkan. Gunakan reopen jika diperlukan.",
      );
    if (r.version !== b.version)
      throw new AppError(
        409,
        "VERSION_CONFLICT",
        "Kartu berubah. Muat ulang sebelum memindahkannya.",
      );
    const stages = await setting<string[]>("pipeline.stages", db);
    if (!stages.includes(b.stage))
      throw new AppError(
        422,
        "STAGE_INVALID",
        "Gunakan tindakan Deal / Lost Deal / Rejected untuk tahap terminal.",
      );
    if (
      stages.indexOf(b.stage) < stages.indexOf(r.status) &&
      b.reason.length < 5
    )
      throw new AppError(
        422,
        "REASON_REQUIRED",
        "Jelaskan alasan kembali ke tahap sebelumnya (minimal 5 karakter).",
      );
    const { amount: budget, ...bant } = b.bant || {};
    const amount = b.bant ? budget || null : r.amount;
    const data = {
      ...r.data,
      ...bant,
      temperature:
        b.temperature ||
        (b.stage !== r.status
          ? stageTemperature(b.stage, String(r.data.temperature || "Cold"))
          : r.data.temperature || "Cold"),
    };
    if (["Warm", "Hot"].includes(String(data.temperature)))
      assertBant({ amount, data });
    if (
      b.stage === r.status &&
      data.temperature === r.data.temperature &&
      !b.bant
    )
      return r;
    await actorContext(db, actor, "tracking.kanban", b.reason);
    const result = await db.query(
      "UPDATE crm_lh.records SET status=$1,data=$2,amount=$4,version=version+1,updated_at=now() WHERE id=$3 RETURNING *",
      [b.stage, JSON.stringify(data), id, amount],
    );
    await event(
      db,
      actor,
      id,
      "stage.changed",
      `${r.status} → ${b.stage} · ${data.temperature}`,
      r.version + 1,
    );
    await audit(
      {
        requestId: actor.requestId,
        actor: actor.user,
        action: "pipeline.move",
        module: "tracking",
        target: id,
        detail: { from: r.status, to: b.stage, temperature: data.temperature },
      },
      db,
    );
    return result.rows[0];
  });
}
export async function handover(id: string, raw: unknown, actor: Actor) {
  const b = z
    .object({
      version: z.number().int().positive(),
      ownerId: z.uuid(),
      reason: z.string().trim().min(5).max(2000),
    })
    .strict()
    .parse(raw);
  return (await import("./project-workspace")).projectHandover(
    id,
    {
      version: b.version,
      status: "Full",
      closerId: b.ownerId,
      reason: b.reason,
    },
    actor,
  );
}
export async function archiveRecord(
  id: string,
  raw: unknown,
  actor: Actor,
  restore = false,
) {
  const b = z
    .object({
      version: z.number().int().positive(),
      reason: z.string().trim().min(5).max(2000),
    })
    .strict()
    .parse(raw);
  return tx(async (db) => {
    const r = await recordById(id, actor, db, true);
    if (
      !canWriteModule(actor.user.role, r.type) ||
      actor.user.accountType === "intern"
    )
      throw new AppError(
        403,
        "WRITE_FORBIDDEN",
        "Akses arsip tidak diizinkan.",
      );
    if (r.version !== b.version)
      throw new AppError(409, "VERSION_CONFLICT", "Data berubah. Muat ulang.");
    if (restore && !["Lead", "Manager"].includes(actor.user.role))
      throw new AppError(
        403,
        "RESTORE_FORBIDDEN",
        "Pemulihan memerlukan Lead / Manager.",
      );
    if ((restore && !r.archived_at) || (!restore && r.archived_at)) return r;
    if (!restore) {
      if (r.type === "deals" && !["Lead", "Manager"].includes(actor.user.role))
        throw new AppError(
          403,
          "ARCHIVE_FORBIDDEN",
          "Arsip deal memerlukan Lead / Manager.",
        );
      if (r.type === "potential" && r.outcome === "open")
        throw new AppError(
          422,
          "CLOSE_BEFORE_ARCHIVE",
          "Tutup Potential sebagai Lost / Rejected atau Deal sebelum mengarsipkan.",
        );
      if (r.type === "receivables" && !["Draft", "Void"].includes(r.status))
        throw new AppError(
          422,
          "FINANCE_IMMUTABLE",
          "Piutang terbit / saldo awal tetap disimpan untuk audit. Gunakan void bila belum ada pembayaran.",
        );
      const linked = await db.query(
        "SELECT 1 FROM crm_lh.records WHERE archived_at IS NULL AND id<>$1 AND (lead_id=$1 OR opportunity_id=$1 OR deal_id=$1) LIMIT 1",
        [id],
      );
      if (linked.rowCount)
        throw new AppError(
          422,
          "HAS_DEPENDENCIES",
          "Arsipkan / selesaikan data turunan terlebih dahulu. Relasi dan riwayat harus tetap utuh.",
        );
    }
    await actorContext(
      db,
      actor,
      restore ? "record.restore" : "record.archive",
      b.reason,
    );
    if (restore) {
      const parents = [r.lead_id, r.opportunity_id, r.deal_id].filter(Boolean);
      if (
        (
          await db.query(
            "SELECT 1 FROM crm_lh.records WHERE id=ANY($1::uuid[]) AND archived_at IS NOT NULL LIMIT 1",
            [parents],
          )
        ).rowCount
      )
        throw new AppError(
          422,
          "RESTORE_PARENT",
          "Pulihkan record induk terlebih dahulu.",
        );
    }
    const result = await db.query(
      "UPDATE crm_lh.records SET archived_at=$1,archived_by=$2,archive_reason=$3,version=version+1,updated_at=now() WHERE id=$4 RETURNING *",
      [
        restore ? null : new Date(),
        restore ? null : actor.user.id,
        restore ? null : b.reason,
        id,
      ],
    );
    await event(
      db,
      actor,
      id,
      restore ? "restored" : "archived",
      b.reason,
      r.version + 1,
    );
    await audit(
      {
        requestId: actor.requestId,
        actor: actor.user,
        action: restore ? "record.restore" : "record.archive",
        module: r.type,
        target: id,
      },
      db,
    );
    return result.rows[0];
  });
}
