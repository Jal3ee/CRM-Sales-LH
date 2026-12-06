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
        <option value="">All</option>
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
          Filters {count > 0 && <Badge>{count}</Badge>}
        </Button>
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
              select("health", "Health", [
                { value: "stagnant", label: "Stagnant" },
                { value: "rotten", label: "Rotten" },
                { value: "either", label: "Stagnant or Rotten" },
                { value: "healthy", label: "Healthy" },
              ])}
            {reports &&
              select(
                "module",
                "Module",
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
              "Owner / Salesperson",
              (q.data?.salespeople || q.data?.users || []).map((u: any) => ({
                value: u.id,
                label: u.name + (u.active === false ? " · inactive" : ""),
              })),
            )}
            {(!module || ["potential", "tracking"].includes(module)) &&
              list("temperature", "Intensity", ["Cold", "Warm", "Hot"])}
            {(!module || ["potential", "tracking"].includes(module)) &&
              select("outcome", "Outcome", [
                { value: "open", label: "Open" },
                { value: "won", label: "Deal" },
                { value: "lost", label: "Lost Deal" },
                { value: "rejected", label: "Rejected" },
                { value: "transferred", label: "Transferred" },
              ])}
            {(!module ||
              ["leads", "potential", "deals", "tracking"].includes(module)) &&
              list("source", "Lead Source", q.data?.sources || [])}
            {(!module ||
              ["potential", "tracking", "ideation", "deals"].includes(
                module,
              )) &&
              list("product", "Product", q.data?.products || [])}
            {select("dateField", "Date Field", [
              { value: "entered", label: "Created / Entered" },
              { value: "closed", label: "Closed Date" },
              { value: "handover", label: "Handover Date" },
              { value: "updated", label: "Last Updated" },
            ])}
            <label>
              From
              <Input
                aria-label="Filter from"
                type="date"
                value={draft.from || ""}
                onChange={(e) => set("from", e.target.value)}
              />
            </label>
            <label>
              To
              <Input
                aria-label="Filter to"
                type="date"
                value={draft.to || ""}
                onChange={(e) => set("to", e.target.value)}
              />
            </label>
            {(!module || ["potential", "tracking"].includes(module)) &&
              select("sla", "Stage SLA", [
                { value: "overdue", label: "Overdue" },
                { value: "ontrack", label: "On Track" },
                { value: "none", label: "Inactive" },
              ])}
            {select("archive", "Archive", [
              { value: "active", label: "Active Only" },
              { value: "archived", label: "Archived Only" },
              { value: "all", label: "Active & Archived" },
            ])}
            {(!module ||
              ["potential", "tracking", "deals", "receivables"].includes(
                module,
              )) && (
              <>
                <label>
                  Min Amount (Rp)
                  <Input
                    aria-label="Minimum amount"
                    inputMode="decimal"
                    value={draft.amountMin || ""}
                    onChange={(e) => set("amountMin", e.target.value)}
                  />
                </label>
                <label>
                  Max Amount (Rp)
                  <Input
                    aria-label="Maximum amount"
                    inputMode="decimal"
                    value={draft.amountMax || ""}
                    onChange={(e) => set("amountMax", e.target.value)}
                  />
                </label>
              </>
            )}
            {!reports && (
              <>
                {select("sort", "Sort By", [
                  { value: "stagnant", label: "Stagnant Days" },
                  { value: "rotten", label: "Rotten Days" },
                  { value: "updated", label: "Last Updated" },
                  { value: "entered", label: "Entered Date" },
                  { value: "company", label: "Company" },
                  { value: "title", label: "Project / Subject" },
                  { value: "status", label: "Status / Stage" },
                  { value: "amount", label: "Amount" },
                  { value: "owner", label: "Owner" },
                  { value: "due", label: "Due Date" },
                  { value: "sla", label: "SLA Due" },
                ])}
                {select("direction", "Order", [
                  { value: "asc", label: "Ascending" },
                  { value: "desc", label: "Descending" },
                ])}
                {select(
                  "limit",
                  "Rows per Page",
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
              Reset
            </Button>
            <Button type="submit">
              <Filter size={14} />
              Apply
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
