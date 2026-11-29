import { Hono } from "hono";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { pool, tx, type DB } from "./db";
import { AppError, type AppEnv } from "./context";
import { requireAdmin } from "./auth";
import { canWriteModule, type ModuleKey } from "../shared/permissions";
import { getModule } from "../shared/modules";
import {
  parseImport,
  importProfiles,
  norm,
  type ImportRow,
} from "./import-parser";
import { type Actor } from "./records";
import { audit } from "./audit";
import { uploadDrive } from "./drive";
import { setting } from "./settings";
import { actorContext } from "./pipeline";
export const importRoutes = new Hono<AppEnv>();
// Configuration has the exact same role + fresh MFA gate as other admin settings.
importRoutes.use("*", async (c, next) => {
  if (c.get("user").accountType === "intern")
    throw new AppError(
      403,
      "INTERN_SCOPE",
      "Impor massal memerlukan akun tetap.",
    );
  const module = c.req.query("module");
  if (!module || !importProfiles[module])
    throw new AppError(
      422,
      "FORMAT_UNAVAILABLE",
      "Format sumber belum tersedia untuk modul ini.",
    );
  if (module === "configuration") return requireAdmin(c, next);
  if (!canWriteModule(c.get("user").role, module as ModuleKey))
    throw new AppError(
      403,
      "IMPORT_FORBIDDEN",
      "Role kamu tidak boleh mengimpor ke modul ini.",
    );
  await next();
});
importRoutes.get("/history", async (c) => {
  const rows = await pool.query(
    "SELECT id,filename,sheet,status,summary,archive_file_id,report_file_id,created_at FROM crm_lh.import_batches WHERE module=$1 AND actor_id=$2 ORDER BY created_at DESC LIMIT 30",
    [c.req.query("module"), c.get("user").id],
  );
  return c.json({ items: rows.rows });
});
importRoutes.get("/catalog", async (c) => {
  if (c.req.query("module") !== "configuration")
    throw new AppError(
      403,
      "IMPORT_FORBIDDEN",
      "Katalog hanya tersedia di Configuration.",
    );
  return c.json({
    items: (
      await pool.query(
        "SELECT category,label FROM crm_lh.legacy_catalog ORDER BY category,label",
      )
    ).rows,
  });
});
async function fileBody(c: any) {
  const body = await c.req.parseBody();
  const file = body.file;
  if (!(file instanceof File) || !file.name.toLowerCase().endsWith(".xlsx"))
    throw new AppError(
      422,
      "FILE_REQUIRED",
      "Pilih file Excel .xlsx sesuai format sumber.",
    );
  const limit =
    Math.min(10, await setting<number>("files.maxUploadMB")) * 1024 * 1024;
  if (!file.size || file.size > limit)
    throw new AppError(
      422,
      "FILE_SIZE",
      `Batas file impor ${limit / 1024 / 1024} MB.`,
    );
  return { body, file, bytes: Buffer.from(await file.arrayBuffer()) };
}
importRoutes.post("/preview", async (c) => {
  const module = c.req.query("module")!,
    { file, bytes } = await fileBody(c),
    parsed = await parseImport(module, bytes);
  const id = randomUUID();
  const keys = await pool.query(
    "SELECT source_row FROM crm_lh.import_keys WHERE module=$1 AND file_hash=$2 AND sheet=$3",
    [module, parsed.sha256, parsed.sheet],
  );
  const done = new Set(keys.rows.map((r) => r.source_row));
  const linkType = parsed.rows.find((r) => r.linkType)?.linkType;
  const candidates = linkType
    ? (
        await pool.query(
          "SELECT id,code,title,company FROM crm_lh.records WHERE type=$1 ORDER BY code",
          [linkType],
        )
      ).rows
    : [];
  const existing =
    module === "leads"
      ? (
          await pool.query(
            "SELECT company FROM crm_lh.records WHERE type='leads'",
          )
        ).rows
      : [];
  for (const row of parsed.rows) {
    row.duplicate = done.has(row.row);
    if (row.linkType) {
      row.candidates = candidates
        .filter(
          (r) =>
            norm(r.company) === norm(row.company) ||
            norm(r.title) === norm(row.company),
        )
        .slice(0, 30);
      if (!row.candidates.length)
        row.issues.push(
          "Relasi belum ditemukan. Pilih secara manual atau impor sumber induk terlebih dahulu.",
        );
    }
    if (existing.some((r) => norm(r.company) === norm(row.company)))
      row.issues.push(
        "Perusahaan sudah ada di All Leads. Lewati bila merupakan data yang sama.",
      );
    if (row.owner)
      row.issues.push(
        `PIC lama: ${row.owner}. Pilih akun pemilik sebelum menyimpan.`,
      );
  }
  const users = (
    await pool.query(
      "SELECT id,name,username FROM crm_lh.users WHERE active ORDER BY name",
    )
  ).rows;
  const summary = {
    rows: parsed.rows.length,
    skipped: parsed.skipped,
    errors: parsed.rows.filter((r) => r.errors.length).length,
    duplicates: done.size,
  };
  const batchSize = await setting<number>("imports.batchSize");
  await tx(async (db) => {
    await db.query(
      "INSERT INTO crm_lh.import_batches(id,module,actor_id,filename,sha256,sheet,summary) VALUES($1,$2,$3,$4,$5,$6,$7)",
      [
        id,
        module,
        c.get("user").id,
        file.name.slice(0, 240),
        parsed.sha256,
        parsed.sheet,
        JSON.stringify(summary),
      ],
    );
    // Rows are JSON metadata, never workbook binaries. The browser retains the source until commit.
    for (let i = 0; i < parsed.rows.length; i += batchSize) {
      const chunk = parsed.rows.slice(i, i + batchSize);
      await db.query(
        "INSERT INTO crm_lh.import_rows(batch_id,source_row,payload,decision) SELECT $1,(x->>'row')::int,x,'pending' FROM jsonb_array_elements($2::jsonb) x",
        [id, JSON.stringify(chunk)],
      );
    }
    await audit(
      {
        requestId: c.get("requestId"),
        actor: c.get("user"),
        action: "import.preview",
        module,
        target: id,
        detail: summary,
      },
      db,
    );
  });
  return c.json({ id, ...parsed, summary, users });
});
const decisions = z
  .array(
    z
      .object({
        row: z.number().int().positive(),
        linkId: z.uuid().optional(),
        ownerId: z.uuid(),
      })
      .strict(),
  )
  .min(1)
  .max(5000);
export type ArchiveImport = typeof uploadDrive;
// Storage injection is for isolated tests; production always uses the Google Drive adapter.
export async function commitImport(
  id: string,
  module: string,
  bytes: Buffer,
  selected: z.infer<typeof decisions>,
  actor: Actor,
  archive: ArchiveImport = uploadDrive,
) {
  if (
    !importProfiles[module] ||
    (module === "configuration"
      ? !["Lead", "Analyst", "Manager"].includes(actor.user.role) ||
        !actor.user.mfaEnabled ||
        !actor.user.elevated
      : !canWriteModule(actor.user.role, module as ModuleKey))
  )
    throw new AppError(403, "IMPORT_FORBIDDEN", "Akses impor tidak diizinkan.");
  selected = decisions.parse(selected);
  if (new Set(selected.map((r) => r.row)).size !== selected.length)
    throw new AppError(
      422,
      "DUPLICATE_DECISION",
      "Nomor baris tidak boleh dipilih dua kali.",
    );
  const leaseOwner = randomUUID();
  let locked = false;
  try {
    const batch = (
      await pool.query(
        "SELECT * FROM crm_lh.import_batches WHERE id=$1 AND module=$2 AND actor_id=$3",
        [id, module, actor.user.id],
      )
    ).rows[0];
    if (!batch)
      throw new AppError(
        404,
        "IMPORT_NOT_FOUND",
        "Preview impor tidak ditemukan.",
      );
    const lock = await pool.query(
      "INSERT INTO crm_lh.import_leases(module,file_hash,owner,expires_at) VALUES($1,$2,$3,now()+interval '10 minutes') ON CONFLICT(module,file_hash) DO UPDATE SET owner=excluded.owner,expires_at=excluded.expires_at WHERE crm_lh.import_leases.expires_at<now() RETURNING owner",
      [module, batch.sha256, leaseOwner],
    );
    if (!lock.rowCount)
      throw new AppError(
        409,
        "IMPORT_BUSY",
        "File ini sedang diimpor. Tunggu lalu coba kembali.",
      );
    locked = true;
    const current = (
      await pool.query("SELECT * FROM crm_lh.import_batches WHERE id=$1", [id])
    ).rows[0];
    if (current.status === "committed")
      return {
        id,
        summary: current.summary,
        archiveFileId: current.archive_file_id,
        reportFileId: current.report_file_id,
      };
    const parsed = await parseImport(module, bytes);
    if (parsed.sha256 !== batch.sha256)
      throw new AppError(
        409,
        "SOURCE_CHANGED",
        "File berubah sejak preview. Buat preview baru.",
      );
    const sourceRows = new Map(parsed.rows.map((r) => [r.row, r]));
    // Validate all choices before creating any Drive files, and again inside the atomic write.
    async function validate(db: DB) {
      const userIds = [...new Set(selected.map((r) => r.ownerId))];
      const active = new Set(
        (
          await db.query(
            "SELECT id FROM crm_lh.users WHERE id=ANY($1::uuid[]) AND active",
            [userIds],
          )
        ).rows.map((r) => r.id),
      );
      const linkIds = [
        ...new Set(selected.map((r) => r.linkId).filter(Boolean)),
      ];
      const links = new Map(
        (
          await db.query(
            "SELECT * FROM crm_lh.records WHERE id=ANY($1::uuid[]) FOR KEY SHARE",
            [linkIds],
          )
        ).rows.map((r) => [r.id, r]),
      );
      for (const choice of selected) {
        const r = sourceRows.get(choice.row);
        if (!r || r.errors.length)
          throw new AppError(
            422,
            "ROW_INVALID",
            `Baris ${choice.row} belum valid.`,
          );
        if (!active.has(choice.ownerId))
          throw new AppError(
            422,
            "OWNER_INVALID",
            `Pemilik baris ${choice.row} tidak aktif.`,
          );
        if (r.linkType) {
          if (!choice.linkId)
            throw new AppError(
              422,
              "LINK_REQUIRED",
              `Pilih relasi baris ${choice.row}.`,
            );
          const linked = links.get(choice.linkId);
          if (!linked || linked.type !== r.linkType)
            throw new AppError(
              422,
              "LINK_INVALID",
              `Jenis relasi baris ${choice.row} tidak sesuai.`,
            );
        }
      }
      return links;
    }
    await validate(pool);
    let archiveFileId = current.archive_file_id,
      reportFileId = current.report_file_id;
    if (!archiveFileId) {
      const file = await archive(
        bytes,
        batch.filename,
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        `import:${module}`,
        null,
        actor.user,
        actor.requestId,
      );
      archiveFileId = file.id;
      await pool.query(
        "UPDATE crm_lh.import_batches SET archive_file_id=$1 WHERE id=$2",
        [archiveFileId, id],
      );
    }
    // A JSON decision report accompanies the original and is archived before business writes.
    const report = await archive(
      Buffer.from(
        JSON.stringify(
          {
            batch: id,
            module,
            sha256: parsed.sha256,
            sheet: parsed.sheet,
            selected: selected.map((x) => ({
              ...x,
              issues: sourceRows.get(x.row)?.issues,
            })),
            notSelected: parsed.rows
              .filter((x) => !selected.some((s) => s.row === x.row))
              .map((x) => ({ row: x.row, errors: x.errors, issues: x.issues })),
            formulaPolicy: "cached-only; never evaluated",
          },
          null,
          2,
        ),
      ),
      `import-${module}-${id}-review.json`,
      "application/json",
      `import:${module}`,
      null,
      actor.user,
      actor.requestId,
    );
    reportFileId = report.id;
    await pool.query(
      "UPDATE crm_lh.import_batches SET report_file_id=$1 WHERE id=$2",
      [reportFileId, id],
    );
    const result = await tx(async (db) => {
      await actorContext(db, actor, "excel.import");
      // Lock the durable lease for the entire transaction; an expired worker cannot commit.
      if (
        !(
          await db.query(
            "SELECT owner FROM crm_lh.import_leases WHERE module=$1 AND owner=$2 AND expires_at>now() FOR UPDATE",
            [module, leaseOwner],
          )
        ).rowCount
      )
        throw new AppError(
          409,
          "IMPORT_EXPIRED",
          "Sesi impor berakhir. Coba lagi.",
        );
      await db.query(
        "SELECT id FROM crm_lh.import_batches WHERE id=$1 FOR UPDATE",
        [id],
      );
      const links = await validate(db);
      const claimed = (
        await db.query(
          "INSERT INTO crm_lh.import_keys(module,file_hash,sheet,source_row,batch_id) SELECT $1,$2,$3,n,$4 FROM unnest($5::int[]) n ON CONFLICT DO NOTHING RETURNING source_row",
          [module, parsed.sha256, parsed.sheet, id, selected.map((r) => r.row)],
        )
      ).rows;
      const accepted = new Set(claimed.map((r) => r.source_row));
      const imported = accepted.size,
        duplicates = selected.length - imported;
      const records: any[] = [];
      for (const choice of selected) {
        const row = sourceRows.get(choice.row)!;
        if (!accepted.has(row.row)) continue;
        if (module === "configuration") {
          records.push({
            sourceRow: row.row,
            category: row.company,
            label: row.title,
          });
        } else {
          const type = module as ModuleKey,
            def = getModule(type)!;
          const legacy = {
            batchId: id,
            sheet: parsed.sheet,
            sourceRow: row.row,
            sourceHash: parsed.sha256,
            legacyId: row.legacyId,
            owner: row.owner,
            raw: row.raw,
            warnings: row.issues,
          };
          let status = def.statuses.includes(String(row.data.legacyStatus))
            ? String(row.data.legacyStatus)
            : "Legacy Review";
          if (type === "receivables") status = "Legacy Opening";
          if (type === "deals") status = "Legacy Deal";
          if (type === "deal-admin") status = "Legacy Review";
          const data: Record<string, any> = {
            ...row.data,
            legacy,
            legacyReview: true,
          };
          if (data.products) {
            data.legacyProducts = data.products;
            data.products = String(data.products)
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean);
          }
          const input: Record<string, any> = {
            id: randomUUID(),
            sourceRow: row.row,
            title: row.title,
            company: row.company,
            status,
            amount: row.amount,
            ownerId: choice.ownerId,
            data,
          };
          const link = links.get(choice.linkId!);
          if (row.linkType === "leads") {
            input.leadId = choice.linkId;
            input.company = link.company;
          }
          if (row.linkType === "potential") {
            input.opportunityId = choice.linkId;
            input.leadId = link.lead_id;
            input.company = link.company;
          }
          if (row.linkType === "deals") {
            input.dealId = choice.linkId;
            input.leadId = link.lead_id;
            input.opportunityId = link.opportunity_id;
            input.company = link.company;
          }
          records.push(input);
        }
      }
      const payload = JSON.stringify(records);
      if (module === "configuration")
        await db.query(
          "INSERT INTO crm_lh.legacy_catalog(category,label,batch_id) SELECT x->>'category',x->>'label',$1 FROM jsonb_array_elements($2::jsonb) x ON CONFLICT DO NOTHING",
          [id, payload],
        );
      else {
        const prefixes: Record<string, string> = {
          leads: "LD",
          potential: "OPP",
          ideation: "IDE",
          bd: "BD",
          documents: "DOC",
          deals: "DL",
          "deal-admin": "ADM",
          receivables: "LEG",
        };
        await db.query(
          `INSERT INTO crm_lh.records(id,code,type,title,company,status,amount,owner_id,lead_id,opportunity_id,deal_id,data,created_by)
     SELECT (x->>'id')::uuid,$1||'-'||nextval('crm_lh.record_codes')::text,$2,x->>'title',x->>'company',x->>'status',(x->>'amount')::numeric,(x->>'ownerId')::uuid,(x->>'leadId')::uuid,(x->>'opportunityId')::uuid,(x->>'dealId')::uuid,x->'data',$3 FROM jsonb_array_elements($4::jsonb) x`,
          [prefixes[module], module, actor.user.id, payload],
        );
        await db.query(
          "INSERT INTO crm_lh.record_events(id,record_id,actor_id,action,summary,version) SELECT gen_random_uuid(),(x->>'id')::uuid,$1,'imported','Diimpor dari Excel; data legacy perlu review',1 FROM jsonb_array_elements($2::jsonb) x",
          [actor.user.id, payload],
        );
        await db.query(
          "INSERT INTO crm_lh.action_logs(id,request_id,actor_id,actor_role,action,module,target_id,result,source,detail) SELECT gen_random_uuid(),$1,$2,$3,'import.row',$4,(x->>'id')::uuid,'success','server',jsonb_build_object('batch',$5::text,'sourceRow',x->'sourceRow') FROM jsonb_array_elements($6::jsonb) x",
          [
            actor.requestId,
            actor.user.id,
            actor.user.role,
            module,
            id,
            payload,
          ],
        );
        await db.query(
          "UPDATE crm_lh.import_keys k SET record_id=(x->>'id')::uuid FROM jsonb_array_elements($1::jsonb) x WHERE k.batch_id=$2 AND k.source_row=(x->>'sourceRow')::int",
          [payload, id],
        );
        if (await setting<boolean>("notifications.enabled", db))
          await db.query(
            "INSERT INTO crm_lh.notifications(id,user_id,title,body) SELECT gen_random_uuid(),(x->>'ownerId')::uuid,'Data impor ditugaskan',count(*)::text||' data baru dari impor Excel menunggu review.' FROM jsonb_array_elements($1::jsonb) x WHERE (x->>'ownerId')::uuid<>$2 GROUP BY x->>'ownerId'",
            [payload, actor.user.id],
          );
      }
      await db.query(
        "UPDATE crm_lh.import_rows r SET decision='imported',record_id=k.record_id FROM crm_lh.import_keys k WHERE r.batch_id=$1 AND k.batch_id=r.batch_id AND k.source_row=r.source_row",
        [id],
      );
      await db.query(
        "UPDATE crm_lh.import_rows SET decision='duplicate' WHERE batch_id=$1 AND source_row=ANY($2::int[]) AND decision='pending'",
        [id, selected.map((r) => r.row)],
      );
      await db.query(
        "UPDATE crm_lh.import_rows SET decision='skipped' WHERE batch_id=$1 AND decision='pending'",
        [id],
      );
      const summary = {
        imported,
        duplicates,
        notSelected: parsed.rows.length - selected.length,
        templateSkipped: parsed.skipped,
      };
      await db.query(
        "UPDATE crm_lh.import_batches SET status='committed',summary=$1,committed_at=now(),report_file_id=$2 WHERE id=$3",
        [JSON.stringify(summary), reportFileId, id],
      );
      await audit(
        {
          requestId: actor.requestId,
          actor: actor.user,
          action: "import.commit",
          module,
          target: id,
          detail: summary,
        },
        db,
      );
      return { id, summary, archiveFileId, reportFileId };
    });
    return result;
  } finally {
    if (locked)
      await pool.query("DELETE FROM crm_lh.import_leases WHERE owner=$1", [
        leaseOwner,
      ]);
  }
}
importRoutes.post("/:id/commit", async (c) => {
  const { body, bytes } = await fileBody(c);
  let raw: unknown;
  try {
    raw = JSON.parse(String(body.decisions));
  } catch {
    throw new AppError(
      422,
      "DECISIONS_INVALID",
      "Keputusan baris tidak valid.",
    );
  }
  if (body.acknowledge !== "true")
    throw new AppError(
      422,
      "REVIEW_REQUIRED",
      "Tinjau baris, pemilik, relasi, dan data legacy sebelum melanjutkan.",
    );
  return c.json(
    await commitImport(
      z.uuid().parse(c.req.param("id")),
      c.req.query("module")!,
      bytes,
      decisions.parse(raw),
      { user: c.get("user"), requestId: c.get("requestId") },
    ),
  );
});
