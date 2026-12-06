import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, post } from "./api";
import { Input, Select } from "./controls";
import { Button, Modal, FormError, useToast } from "./ui";
import { useAuth } from "./auth";
import type { RecordItem } from "../shared/modules";
export function RecordOperation({
  record: r,
  operation,
  onClose,
  onDone,
}: {
  record: RecordItem;
  operation: "edit" | "handover" | "archive" | "restore" | "void";
  onClose: () => void;
  onDone: () => void;
}) {
  const { user } = useAuth(),
    toast = useToast(),
    catalog = useQuery({
      queryKey: ["catalog"],
      queryFn: () => api("/api/v1/catalog"),
    });
  const [values, setValues] = useState({
      title: r.title,
      notes: String(r.data.notes || ""),
      ownerId: r.owner_id,
      dueOn: r.due_on?.slice(0, 10) || "",
      amount: r.amount || "",
      invoiceNumber: String(r.data.invoiceNumber || ""),
      scope: String(r.data.scope || ""),
      reason: "",
    }),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<unknown>();
  const labels = {
    edit: r.type === "deals" ? "Amend Deal" : "Edit Details",
    handover: "Handover Potential",
    archive: "Archive Record",
    restore: "Restore Record",
    void: "Void Invoice",
  };
  const editAmount =
    operation === "edit" &&
    ((r.type === "deals" && ["Lead", "Manager"].includes(user!.role)) ||
      (r.type === "receivables" && r.status === "Draft"));
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      let body: any = { version: r.version, reason: values.reason };
      if (operation === "handover") body.ownerId = values.ownerId;
      if (operation === "edit")
        body = {
          ...body,
          title: values.title,
          notes: values.notes,
          ownerId: values.ownerId,
          ...(r.type !== "receivables" || r.status === "Draft"
            ? { dueOn: values.dueOn || null }
            : {}),
          ...(editAmount ? { amount: values.amount } : {}),
          ...(r.type === "receivables" && r.status === "Draft"
            ? { invoiceNumber: values.invoiceNumber }
            : {}),
          ...(r.type === "deals" ? { scope: values.scope } : {}),
        };
      await post(
        `/api/v1/record/${r.id}/${operation === "edit" ? "financial-details" : operation}`,
        body,
      );
      toast("Changes saved.");
      onDone();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  function field(key: keyof typeof values, label: string, type = "text") {
    return (
      <label>
        {label}
        <Input
          aria-label={label}
          inputMode={key === "amount" ? "decimal" : undefined}
          type={type}
          value={values[key]}
          onChange={(e) => setValues((v) => ({ ...v, [key]: e.target.value }))}
        />
      </label>
    );
  }
  return (
    <Modal
      title={labels[operation]}
      description={`${r.code} · ${r.company}`}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <form noValidate className="action-form" onSubmit={submit}>
        <FormError error={error} />
        {["edit", "handover"].includes(operation) && (
          <>
            {operation === "edit" && field("title", "Project / Subject")}
            <label>
              Owner / Salesperson
              <Select
                aria-label="New owner"
                value={values.ownerId}
                onChange={(e) =>
                  setValues((v) => ({ ...v, ownerId: e.target.value }))
                }
              >
                {(catalog.data?.users || [])
                  .filter(
                    (u: any) =>
                      operation === "handover" || u.account_type !== "intern",
                  )
                  .map((u: any) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
              </Select>
            </label>
          </>
        )}
        {operation === "edit" && (
          <>
            {editAmount && field("amount", "Amount (Rp)")}
            {(r.type !== "receivables" || r.status === "Draft") &&
              field("dueOn", "Due / Target Date", "date")}
            {r.type === "receivables" &&
              r.status === "Draft" &&
              field("invoiceNumber", "Invoice Number")}
            {r.type === "deals" && (
              <label>
                Scope
                <textarea
                  value={values.scope}
                  onChange={(e) =>
                    setValues((v) => ({ ...v, scope: e.target.value }))
                  }
                />
              </label>
            )}
            <label>
              Notes
              <textarea
                value={values.notes}
                onChange={(e) =>
                  setValues((v) => ({ ...v, notes: e.target.value }))
                }
              />
            </label>
          </>
        )}
        <label>
          Reason
          <textarea
            aria-label="Reason"
            value={values.reason}
            onChange={(e) =>
              setValues((v) => ({ ...v, reason: e.target.value }))
            }
            placeholder="Min. 5 characters"
          />
        </label>
        <div className="dialog-footer">
          <Button
            type="button"
            variant="secondary"
            disabled={busy}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            variant={
              operation === "archive" || operation === "void" ? "danger" : ""
            }
            busy={busy}
          >
            {labels[operation]}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
