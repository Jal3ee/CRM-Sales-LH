import { useEffect, useState } from "react";
import { Filter, RotateCcw, SlidersHorizontal } from "lucide-react";
import { Input, Select } from "./controls";
import { Button, Badge } from "./ui";
import { MODULES } from "../shared/modules";
import { useQuery } from "@tanstack/react-query";
import { api } from "./api";
import { useAuth } from "./auth";
import { canAccessModule } from "../shared/permissions";
export const FILTER_KEYS = [
  "owner",
  "temperature",
  "outcome",
  "source",
  "product",
  "from",
  "to",
  "dateField",
  "archive",
  "sla",
  "health",
  "amountMin",
  "amountMax",
  "sort",
  "direction",
  "limit",
  "module",
] as const;
export function AdvancedFilters({
  values,
  onApply,
  module,
  reports = false,
}: {
  values: URLSearchParams;
  onApply: (patch: Record<string, string>) => void;
  module?: string;
  reports?: boolean;
}) {
  const { user } = useAuth();
  const q = useQuery({
    queryKey: ["catalog"],
    queryFn: () => api("/api/v1/catalog"),
  });
  const [open, setOpen] = useState(false),
    [draft, setDraft] = useState<Record<string, string>>({});
  const key = FILTER_KEYS.map((k) => `${k}=${values.get(k) || ""}`).join("&");
  useEffect(
    () =>
      setDraft(
        Object.fromEntries(FILTER_KEYS.map((k) => [k, values.get(k) || ""])),
      ),
    [key],
  );
  const count = FILTER_KEYS.filter(
    (k) => values.get(k) && !["sort", "direction", "limit"].includes(k),
  ).length;
  function set(k: string, v: string) {
    setDraft((d) => ({ ...d, [k]: v }));
  }
  const select = (
    k: string,
    label: string,
    options: { value: string; label: string }[],
  ) => (
    <label key={k}>
      {label}
      <Select
        aria-label={label}
        value={draft[k] || ""}
        onChange={(e) => set(k, e.target.value)}
      >
        <option value="">Semua / default</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </Select>
    </label>
  );
  const list = (k: string, label: string, items: string[]) =>
    select(
      k,
      label,
      items.map((value) => ({ value, label: value })),
    );
  return (
    <div className="advanced-filters">
      <div className="filter-heading">
        <Button
          variant="secondary"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <SlidersHorizontal size={15} />
          Filter lanjutan {count > 0 && <Badge>{count}</Badge>}
        </Button>
        <span className="muted small">
          Filter, urutan, dan jumlah baris tersimpan pada URL.
        </span>
      </div>
      {open && (
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            onApply(draft);
          }}
          className="advanced-panel"
        >
          <div className="advanced-grid">
            {(!module || ["potential", "tracking"].includes(module)) &&
              select("health", "Kesehatan peluang", [
                { value: "stagnant", label: "Stagnant — lama di stage" },
                { value: "rotten", label: "Rotten — tanpa aktivitas" },
                { value: "either", label: "Stagnant atau rotten" },
                { value: "healthy", label: "Belum melewati ambang" },
              ])}
            {reports &&
              select(
                "module",
                "Modul laporan",
                MODULES.filter(
                  (m) =>
                    user &&
                    canAccessModule(user.role, m.key) &&
                    !(
                      user.accountType === "intern" &&
                      ["deals", "deal-admin", "receivables"].includes(m.key)
                    ),
                ).map((m) => ({ value: m.key, label: m.label })),
              )}
            {select(
              "owner",
              "Salesperson / pemilik",
              (q.data?.salespeople || q.data?.users || []).map((u: any) => ({
                value: u.id,
                label: u.name + (u.active === false ? " · nonaktif" : ""),
              })),
            )}
            {(!module || ["potential", "tracking"].includes(module)) &&
              list("temperature", "Kualifikasi", ["Cold", "Warm", "Hot"])}
            {(!module || ["potential", "tracking"].includes(module)) &&
              select("outcome", "Hasil peluang", [
                { value: "open", label: "Terbuka" },
                { value: "won", label: "Deal" },
                { value: "lost", label: "Lost Deal" },
                { value: "rejected", label: "Rejected" },
                { value: "transferred", label: "Transferred" },
              ])}
            {(!module ||
              ["leads", "potential", "deals", "tracking"].includes(module)) &&
              list("source", "Source awal", q.data?.sources || [])}
            {(!module ||
              ["potential", "tracking", "ideation", "deals"].includes(
                module,
              )) &&
              list("product", "Produk", q.data?.products || [])}
            {select("dateField", "Tanggal yang difilter", [
              { value: "entered", label: "Tanggal masuk sistem" },
              { value: "closed", label: "Tanggal closed" },
              { value: "handover", label: "Tanggal handover" },
              { value: "updated", label: "Terakhir diperbarui" },
            ])}
            <label>
              Mulai
              <Input
                aria-label="Filter mulai"
                type="date"
                value={draft.from || ""}
                onChange={(e) => set("from", e.target.value)}
              />
            </label>
            <label>
              Sampai
              <Input
                aria-label="Filter sampai"
                type="date"
                value={draft.to || ""}
                onChange={(e) => set("to", e.target.value)}
              />
            </label>
            {(!module || ["potential", "tracking"].includes(module)) &&
              select("sla", "SLA tahap", [
                { value: "overdue", label: "Melewati SLA" },
                { value: "ontrack", label: "Dalam SLA" },
                { value: "none", label: "Tidak berjalan" },
              ])}
            {select("archive", "Visibilitas arsip", [
              { value: "active", label: "Data aktif" },
              { value: "archived", label: "Arsip saja" },
              { value: "all", label: "Aktif dan arsip" },
            ])}
            {(!module ||
              ["potential", "tracking", "deals", "receivables"].includes(
                module,
              )) && (
              <>
                <label>
                  Nilai minimum (Rp)
                  <Input
                    aria-label="Nilai minimum"
                    inputMode="decimal"
                    value={draft.amountMin || ""}
                    onChange={(e) => set("amountMin", e.target.value)}
                    placeholder="Contoh: 1000000"
                  />
                </label>
                <label>
                  Nilai maksimum (Rp)
                  <Input
                    aria-label="Nilai maksimum"
                    inputMode="decimal"
                    value={draft.amountMax || ""}
                    onChange={(e) => set("amountMax", e.target.value)}
                    placeholder="Contoh: 50000000"
                  />
                </label>
              </>
            )}
            {!reports && (
              <>
                {select("sort", "Urut berdasarkan", [
                  { value: "stagnant", label: "Stagnant days" },
                  { value: "rotten", label: "Rotten days" },
                  { value: "updated", label: "Terakhir diperbarui" },
                  { value: "entered", label: "Tanggal masuk" },
                  { value: "company", label: "Perusahaan" },
                  { value: "title", label: "Nama proyek" },
                  { value: "status", label: "Tahap / status" },
                  { value: "amount", label: "Nilai" },
                  { value: "owner", label: "Pemilik" },
                  { value: "due", label: "Jatuh tempo / target" },
                  { value: "sla", label: "Batas SLA" },
                ])}
                {select("direction", "Arah urutan", [
                  { value: "asc", label: "Naik / paling awal" },
                  { value: "desc", label: "Turun / terbaru" },
                ])}
                {select(
                  "limit",
                  "Baris per halaman",
                  [25, 50, 100].map((n) => ({
                    value: String(n),
                    label: String(n),
                  })),
                )}
              </>
            )}
          </div>
          <div className="filter-actions">
            <Button
              variant="secondary"
              type="button"
              onClick={() => {
                const reset = Object.fromEntries(
                  FILTER_KEYS.map((k) => [k, ""]),
                );
                setDraft(reset);
                onApply(reset);
              }}
            >
              <RotateCcw size={14} />
              Reset filter
            </Button>
            <Button type="submit">
              <Filter size={14} />
              Terapkan filter
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
