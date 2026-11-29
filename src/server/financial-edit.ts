import { z } from "zod";
import { randomUUID } from "node:crypto";
import { tx } from "./db";
import { AppError } from "./context";
import { recordById, event, balance, type Actor } from "./records";
import { canWriteModule } from "../shared/permissions";
import { actorContext } from "./pipeline";
import { audit } from "./audit";
import { toMinor } from "./security";
export async function editFinancial(id: string, raw: unknown, actor: Actor) {
  const b = z
    .object({
      version: z.number().int().positive(),
      title: z.string().trim().min(1).max(500),
      notes: z.string().max(10000).default(""),
      ownerId: z.uuid(),
      dueOn: z.iso.date().nullable().optional(),
      amount: z
        .string()
        .regex(/^\d{1,16}(\.\d{1,2})?$/)
        .optional(),
      invoiceNumber: z.string().trim().min(1).max(200).optional(),
      scope: z.string().max(10000).optional(),
      reason: z.string().trim().min(5).max(2000),
    })
    .strict()
    .parse(raw);
  return tx(async (db) => {
    const r = await recordById(id, actor, db, true);
    if (
      !["deals", "deal-admin", "receivables"].includes(r.type) ||
      !canWriteModule(actor.user.role, r.type) ||
      r.archived_at
    )
      throw new AppError(
        403,
        "WRITE_FORBIDDEN",
        "Data ini tidak dapat diubah.",
      );
    if (r.version !== b.version)
      throw new AppError(
        409,
        "VERSION_CONFLICT",
        "Data berubah. Muat ulang sebelum mengedit.",
      );
    if (
      !(
        await db.query(
          "SELECT 1 FROM crm_lh.users WHERE id=$1 AND active AND account_type='permanent' AND (access_expires_at IS NULL OR access_expires_at>now())",
          [b.ownerId],
        )
      ).rowCount
    )
      throw new AppError(422, "OWNER_INVALID", "Pemilik harus aktif.");
    const amountChanged =
      b.amount !== undefined &&
      b.amount !== r.amount &&
      toMinor(b.amount) !== toMinor(r.amount || "0");
    if (
      (r.type === "deal-admin" && b.amount !== undefined) ||
      (r.type !== "deals" && b.scope !== undefined)
    )
      throw new AppError(
        422,
        "FIELD_NOT_APPLICABLE",
        "Field ini tidak berlaku untuk jenis data tersebut.",
      );
    if (
      r.type === "deals" &&
      b.scope !== undefined &&
      b.scope !== r.data.scope &&
      !["Lead", "Manager"].includes(actor.user.role)
    )
      throw new AppError(
        403,
        "AMENDMENT_FORBIDDEN",
        "Perubahan scope deal memerlukan Lead / Manager.",
      );
    if (
      r.type === "receivables" &&
      r.status !== "Draft" &&
      (amountChanged ||
        (b.invoiceNumber && b.invoiceNumber !== r.data.invoiceNumber) ||
        (b.dueOn !== undefined && b.dueOn !== r.due_on?.slice(0, 10)))
    )
      throw new AppError(
        422,
        "INVOICE_IMMUTABLE",
        "Nominal, nomor, dan jatuh tempo invoice terbit / saldo awal tidak diubah langsung. Gunakan void dan buat invoice baru setelah rekonsiliasi.",
      );
    if (
      amountChanged &&
      !["Lead", "Manager"].includes(actor.user.role) &&
      r.type === "deals"
    )
      throw new AppError(
        403,
        "AMENDMENT_FORBIDDEN",
        "Amendemen nilai deal memerlukan Lead / Manager.",
      );
    if (b.amount !== undefined && toMinor(b.amount) <= 0n)
      throw new AppError(
        422,
        "AMOUNT_INVALID",
        "Nominal harus lebih dari nol.",
      );
    if (r.type === "deals" && amountChanged) {
      const issued = (
        await db.query(
          "SELECT coalesce(sum(amount),0)::text AS amount FROM crm_lh.records WHERE deal_id=$1 AND type='receivables' AND status NOT IN ('Draft','Void')",
          [id],
        )
      ).rows[0].amount;
      if (toMinor(b.amount!) < toMinor(issued))
        throw new AppError(
          422,
          "ISSUED_EXCEEDS_DEAL",
          "Nilai deal tidak boleh lebih kecil dari total tagihan terbit / saldo awal.",
        );
    }
    const data = {
      ...r.data,
      notes: b.notes,
      ...(b.scope !== undefined ? { scope: b.scope } : {}),
      ...(b.invoiceNumber ? { invoiceNumber: b.invoiceNumber } : {}),
    };
    if (r.type === "deals") {
      await db.query(
        "INSERT INTO crm_lh.deal_amendments(id,deal_id,actor_id,previous_value,new_value,reason) VALUES($1,$2,$3,$4,$5,$6)",
        [
          randomUUID(),
          id,
          actor.user.id,
          JSON.stringify({
            title: r.title,
            amount: r.amount,
            ownerId: r.owner_id,
            data: r.data,
          }),
          JSON.stringify({ ...b, data }),
          b.reason,
        ],
      );
    }
    if (r.type === "receivables" && r.status === "Draft" && b.invoiceNumber)
      await db.query(
        "UPDATE crm_lh.invoices SET invoice_number=$1 WHERE record_id=$2",
        [b.invoiceNumber, id],
      );
    await actorContext(db, actor, "financial.edit", b.reason);
    const result = await db.query(
      "UPDATE crm_lh.records SET title=$1,owner_id=$2,due_on=$3,amount=$4,data=$5,version=version+1,updated_at=now() WHERE id=$6 RETURNING *",
      [
        b.title,
        b.ownerId,
        b.dueOn === undefined ? r.due_on : b.dueOn,
        b.amount ?? r.amount,
        JSON.stringify(data),
        id,
      ],
    );
    await event(
      db,
      actor,
      id,
      r.type === "deals" ? "deal.amended" : "details.updated",
      b.reason,
      r.version + 1,
    );
    await audit(
      {
        requestId: actor.requestId,
        actor: actor.user,
        action: "financial.edit",
        module: r.type,
        target: id,
        detail: { amountChanged },
      },
      db,
    );
    return result.rows[0];
  });
}
export async function voidInvoice(id: string, raw: unknown, actor: Actor) {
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
      r.type !== "receivables" ||
      !canWriteModule(actor.user.role, "receivables")
    )
      throw new AppError(403, "WRITE_FORBIDDEN", "Void tidak diizinkan.");
    if (r.version !== b.version)
      throw new AppError(409, "VERSION_CONFLICT", "Invoice berubah.");
    if (r.status === "Legacy Opening")
      throw new AppError(
        422,
        "LEGACY_RECONCILIATION",
        "Saldo awal memerlukan rekonsiliasi, bukan void invoice.",
      );
    if (r.status === "Void") return r;
    if (toMinor(await balance(db, id)) !== 0n)
      throw new AppError(
        422,
        "PAYMENT_EXISTS",
        "Pembayaran masih teralokasi. Lakukan reversal yang sah terlebih dahulu.",
      );
    await db.query(
      "UPDATE crm_lh.invoices SET voided_at=CASE WHEN issued_on IS NOT NULL THEN now() ELSE NULL END WHERE record_id=$1",
      [id],
    );
    const result = await db.query(
      "UPDATE crm_lh.records SET status='Void',data=jsonb_set(data,'{voidReason}',to_jsonb($1::text)),version=version+1,updated_at=now() WHERE id=$2 RETURNING *",
      [b.reason, id],
    );
    await event(db, actor, id, "invoice.void", b.reason, r.version + 1);
    await audit(
      {
        requestId: actor.requestId,
        actor: actor.user,
        action: "invoice.void",
        module: "receivables",
        target: id,
      },
      db,
    );
    return result.rows[0];
  });
}
