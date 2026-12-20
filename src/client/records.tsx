import { StageHistory } from "./stage-history";
import { OpportunityHealth } from "./opportunity-health";
import {
  EntryStamp,
  MeetingPanel,
  ProposalPanel,
  HandoverPanel,
} from "./project-panels";
import {
  normalizePhone,
  formatIndonesianPhone,
  sourceDirection,
  potentialMandatoryChecklist,
  buildPotentialNextActionWeeks,
  DOCUMENT_TYPES,
  getDocumentRequestOptions,
  getDocumentSlaDays,
  addWorkingDays,
  evaluateDocumentSla,
  CONTACT_STATUSES,
  OUTBOUND_STAGES,
  RECEIVABLE_LAG_STATUSES,
  RECEIVABLE_MONTHS,
  monthNameFromDate,
  evaluateReceivableMetrics,
} from "../shared/crm-fields";
import { Input, Select } from "./controls";
import { useState, useEffect, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ImportButton } from "./imports";
import { AdvancedFilters } from "./filters";
import { PipelineBoard, SlaBadge } from "./pipeline";
import { missingBant } from "../shared/pipeline";
import { RecordOperation } from "./record-operations";
import {
  Plus,
  AlertTriangle,
  Search,
  SlidersHorizontal,
  ArrowUpRight,
  ArrowRight,
  Download,
  MoreHorizontal,
  Clock,
  LayoutList,
  Kanban,
  ChevronLeft,
  ChevronRight,
  Check,
  Upload,
  File,
  ExternalLink,
  Pencil,
  Users,
  Link2,
  MessageCircle,
  Mail,
  Globe,
} from "lucide-react";
import {
  MODULES,
  getModule,
  type ModuleDefinition,
  type RecordItem,
  type Field,
} from "../shared/modules";
import {
  canAccessModule,
  canWriteModule,
  canAdmin,
  type ModuleKey,
} from "../shared/permissions";
import {
  api,
  post,
  command,
  upload,
  downloadBlob,
  money,
  date,
  today,
  ApiError,
} from "./api";
import { useAuth } from "./auth";
import {
  Button,
  Badge,
  StatusBadge,
  Avatar,
  Modal,
  ErrorPanel,
  FormError,
  EmptyState,
  Skeleton,
  useToast,
  useDebounce,
  useConfirm,
  WhatsAppIcon,
  LinkedInIcon,
} from "./ui";
export function useCatalog() {
  return useQuery({
    queryKey: ["catalog"],
    queryFn: () => api("/api/v1/catalog"),
    staleTime: 60_000,
  });
}
export function useRefresh() {
  const q = useQueryClient();
  return () =>
    Promise.all(
      [
        "records",
        "record",
        "dashboard",
        "notifications",
        "pipeline",
        "reports",
      ].map((key) => q.invalidateQueries({ queryKey: [key] })),
    );
}
function RecordSelect({
  field,
  value,
  onChange,
}: {
  field: Field;
  value: string;
  onChange: (value: string, record?: RecordItem) => void;
}) {
  const [search, setSearch] = useState("");
  const debounced = useDebounce(search);
  const type =
    field.type === "lead"
      ? "leads"
      : field.type === "potential"
        ? "potential"
        : "deals";
  const records = useQuery({
    queryKey: ["records", type, "select", debounced],
    queryFn: () =>
      api(
        `/api/v1/records/${type}?limit=100&q=${encodeURIComponent(debounced)}`,
      ),
    staleTime: 15000,
  });
  const selected = useQuery({
    queryKey: ["record", value, "picker"],
    queryFn: () => api(`/api/v1/record/${value}`),
    enabled:
      !!value && !records.data?.items?.some((r: RecordItem) => r.id === value),
    staleTime: 15000,
  });
  const choices: RecordItem[] = [...(records.data?.items || [])];
  if (selected.data?.record && !choices.some((r) => r.id === value))
    choices.unshift(selected.data.record);
  const queryNorm = search.trim().toLowerCase();
  const scoredMatches =
    field.type === "lead"
      ? [...(records.data?.items || [])]
          .map((r: RecordItem) => {
            const comp = (r.company || "").toLowerCase(),
              code = (r.code || "").toLowerCase(),
              city = String(r.data?.city || "").toLowerCase(),
              ind = String(r.data?.industry || "").toLowerCase();
            let score = 0;
            if (!queryNorm) score = 1;
            else if (comp === queryNorm || code === queryNorm) score = 100;
            else if (comp.startsWith(queryNorm) || code.startsWith(queryNorm))
              score = 80;
            else if (comp.includes(queryNorm) || code.includes(queryNorm))
              score = 60;
            else if (city.includes(queryNorm) || ind.includes(queryNorm))
              score = 40;
            else {
              const tokens = queryNorm.split(/\s+/).filter(Boolean);
              const hits = tokens.filter(
                (t) =>
                  comp.includes(t) || code.includes(t) || city.includes(t),
              ).length;
              score = hits * 15;
            }
            return { r, score };
          })
          .filter((x) => x.score > 0)
          .sort((a, b) => b.score - a.score)
          .slice(0, 4)
          .map((x) => x.r)
      : [];
  const activeRecord =
    choices.find((r) => r.id === value) || selected.data?.record;
  return (
    <div className="record-select-box">
      <div className="search-field">
        <Search size={14} />
        <Input
          aria-label={`Search ${field.label}`}
          placeholder="Search company, code, or city…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      {field.type === "lead" && scoredMatches.length > 0 && (
        <div
          className="lead-match-preview"
          role="region"
          aria-label="Matching leads"
        >
          <div className="lead-match-header">
            <span>
              {queryNorm
                ? `Closest matches for "${search.trim()}"`
                : "Recent leads"}
            </span>
            <small>{records.data?.total || choices.length} available</small>
          </div>
          <div className="lead-match-grid">
            {scoredMatches.map((item, idx) => {
              const isSelected = item.id === value;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`lead-match-card ${isSelected ? "selected" : ""}`}
                  onClick={() => onChange(item.id, item)}
                >
                  <div className="lead-match-top">
                    <strong>{item.company}</strong>
                    <Badge tone={isSelected ? "success" : idx === 0 && queryNorm ? "warning" : ""}>
                      {isSelected
                        ? "✓ Selected"
                        : idx === 0 && queryNorm
                          ? "Best match"
                          : item.code}
                    </Badge>
                  </div>
                  <div className="lead-match-meta">
                    <span>{item.code}</span>
                    {item.data?.industry ? (
                      <span>· {String(item.data.industry)}</span>
                    ) : null}
                    {item.data?.city ? (
                      <span>· {String(item.data.city)}</span>
                    ) : null}
                    {item.data?.source ? (
                      <span>· {String(item.data.source)}</span>
                    ) : null}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
      {field.type === "lead" && activeRecord && (
        <div className="lead-selected-preview">
          <div>
            <span className="eyebrow">SELECTED LEAD</span>
            <strong>
              {activeRecord.company} ({activeRecord.code})
            </strong>
            <small>
              {[
                activeRecord.data?.industry,
                activeRecord.data?.scale,
                activeRecord.data?.city,
                activeRecord.data?.source
                  ? `Source: ${activeRecord.data.source}`
                  : null,
              ]
                .filter(Boolean)
                .join(" · ") || "Company linked"}
            </small>
          </div>
          <Badge tone="success">{activeRecord.status}</Badge>
        </div>
      )}
      <Select
        id={`field-${field.key}`}
        required={field.required}
        value={value || ""}
        onChange={(e) =>
          onChange(
            e.target.value,
            choices.find((r: RecordItem) => r.id === e.target.value),
          )
        }
      >
        <option value="">
          {records.isPending
            ? "Loading…"
            : "Select " +
              (field.type === "lead"
                ? "lead"
                : field.type === "potential"
                  ? "Potential"
                  : "Sales Deal")}
        </option>
        {choices.map((r: RecordItem) => (
          <option key={r.id} value={r.id}>
            {r.code} · {r.company} · {r.title}
          </option>
        ))}
      </Select>
      {records.error && (
        <span className="field-error" role="alert">
          Failed to load options.{" "}
          <button
            className="text-button"
            type="button"
            onClick={() => records.refetch()}
          >
            Retry
          </button>
        </span>
      )}
      {records.data?.total > 100 && (
        <small className="muted">
          Top 100 shown. Search by name or code for more.
        </small>
      )}
    </div>
  );
}
function QuickLead({
  done,
  cancel,
}: {
  done: (id: string) => void;
  cancel: () => void;
}) {
  const [company, setCompany] = useState(""),
    [source, setSource] = useState(""),
    [contact, setContact] = useState(""),
    [phone, setPhone] = useState(""),
    [email, setEmail] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<unknown>();
  const refresh = useRefresh();
  const catalog = useCatalog();
  const confirm = useConfirm();
  async function create() {
    setBusy(true);
    setError(undefined);
    const payload = {
      company: company.trim(),
      source,
      ...(contact.trim() ? { contact: contact.trim() } : {}),
      ...(phone.trim() ? { phone: normalizePhone(phone.trim()) } : {}),
      ...(email.trim() ? { email: email.trim() } : {}),
    };
    try {
      let r: any;
      try {
        r = await post("/api/v1/records/leads", payload);
      } catch (err) {
        if ((err as ApiError).code === "DUPLICATE_CONFIRM_REQUIRED") {
          const ok = await confirm({
            title: "Possible Duplicate Lead",
            message: `${(err as Error).message} Are you sure you want to add this lead anyway?`,
            confirmLabel: "Yes, Add Lead",
          });
          if (!ok) {
            setBusy(false);
            return;
          }
          r = await post("/api/v1/records/leads", {
            ...payload,
            confirmDuplicate: true,
          });
        } else {
          throw err;
        }
      }
      refresh();
      done(r.id);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="inline-create">
      <h4>New Lead</h4>
      <FormError error={error} />
      <div className="form-grid" style={{ gap: 10 }}>
        <label>
          Company *
          <Input value={company} onChange={(e) => setCompany(e.target.value)} />
        </label>
        <label>
          Lead Source *
          <Select
            aria-label="New lead source"
            value={source}
            onChange={(e) => setSource(e.target.value)}
          >
            <option value="">Select source</option>
            {(catalog.data?.sources || []).map((s: string) => (
              <option key={s}>{s}</option>
            ))}
          </Select>
        </label>
        <label>
          Client PIC
          <Input
            value={contact}
            placeholder="e.g. Budi Santoso"
            onChange={(e) => setContact(e.target.value)}
          />
        </label>
        <label>
          WhatsApp
          <div className="phone-input-group">
            <span className="phone-prefix" aria-hidden="true">
              +62
            </span>
            <Input
              type="text"
              inputMode="numeric"
              value={formatIndonesianPhone(phone)}
              placeholder="812-3456-7890"
              onChange={(e) => {
                const digits = e.target.value
                  .replace(/\D/g, "")
                  .replace(/^(62|0)/, "")
                  .slice(0, 13);
                setPhone(digits ? `+62${digits}` : "");
              }}
            />
          </div>
        </label>
        <label>
          Client Email
          <Input
            type="email"
            value={email}
            placeholder="pic@company.com"
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
      </div>
      <div className="inline-actions">
        <Button
          type="button"
          busy={busy}
          disabled={!company.trim() || !source.trim()}
          onClick={create}
        >
          Create & Select
        </Button>
        <Button type="button" variant="ghost" onClick={cancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
const POTENTIAL_FORM_TABS = [
  {
    key: "identity",
    label: "1. Identity",
    fields: ["leadId", "title", "funnel", "products"],
  },
  {
    key: "bant",
    label: "2. BANT",
    fields: ["amount", "authority", "needs", "timeline"],
  },
  {
    key: "pipeline",
    label: "3. Pipeline & Notes",
    fields: ["temperature", "nextAction", "dueOn", "notes"],
  },
];
function buildPotentialDefaults(
  source: RecordItem,
  current: Record<string, any> = {},
): Record<string, any> {
  const d = source.data || {};
  const leadId =
    source.type === "leads" ? source.id : source.lead_id || current.leadId || "";
  const due =
    (source.due_on ? String(source.due_on).slice(0, 10) : "") ||
    (d.dueOn ? String(d.dueOn).slice(0, 10) : "");
  const products =
    Array.isArray(d.products) && d.products.length > 0
      ? d.products
      : current.products;
  const pick = (val: any, fallback: any) =>
    val !== undefined && val !== null && String(val).trim() !== ""
      ? val
      : fallback;
  const funnel = pick(d.funnel, current.funnel);
  const temperature = pick(d.temperature, current.temperature);
  return {
    ...current,
    leadId,
    company: pick(source.company, current.company || ""),
    title:
      current.title ||
      (source.title && source.title !== source.company
        ? source.title
        : source.company) ||
      "",
    ownerId: current.ownerId || source.owner_id || "",
    amount: current.amount || (source.amount ? String(source.amount) : ""),
    dueOn: current.dueOn || due || "",
    ...(funnel ? { funnel } : {}),
    ...(products ? { products } : {}),
    ...(temperature ? { temperature } : {}),
    authority: pick(d.authority, current.authority || ""),
    needs: pick(d.needs, current.needs || ""),
    timeline: pick(d.timeline, current.timeline || ""),
    nextAction: pick(d.nextAction, current.nextAction || ""),
    notes: pick(d.notes, current.notes || ""),
    contact: pick(d.contact, ""),
    jobTitle: pick(d.jobTitle, ""),
    phone: pick(d.phone, ""),
    email: pick(d.email, ""),
    industry: pick(d.industry, ""),
    scale: pick(d.scale, ""),
    city: pick(d.city, ""),
    source: pick(d.source, ""),
    channel: pick(d.channel, ""),
    website: pick(d.website, ""),
    linkedin: pick(d.linkedin, ""),
    address: pick(d.address, ""),
  };
}
export function RecordForm({
  module,
  onClose,
  record,
  defaults = {},
  initialTab = "identity",
}: {
  module: ModuleDefinition;
  onClose: () => void;
  record?: RecordItem;
  defaults?: Record<string, any>;
  initialTab?: string;
}) {
  const catalog = useCatalog(),
    refresh = useRefresh(),
    toast = useToast(),
    { user } = useAuth();
  const confirm = useConfirm();
  const [formTab, setFormTab] = useState(initialTab);
  const [values, setValues] = useState<Record<string, any>>(() => ({
    ...(module.key === "potential"
      ? {
          funnel: catalog.data?.funnels?.[0] || "Prospect",
          temperature: "Cold",
          status: catalog.data?.stages?.[0] || "Pre-Meeting",
        }
      : module.key === "outbound"
        ? { contactStatus: "Not contacted yet", status: "Awareness" }
        : {}),
    ...record?.data,
    ...(record
      ? {
          title: record.title,
          company: record.company,
          amount: record.amount || "",
          ownerId: record.owner_id,
          status: record.status,
          dueOn: record.due_on?.slice(0, 10) || "",
          leadId: record.lead_id || "",
          opportunityId: record.opportunity_id || "",
          dealId: record.deal_id || "",
        }
      : module.key === "receivables"
        ? (() => {
            const defaultDue = new Date(
              new Date(today() + "T12:00:00Z").getTime() +
                (catalog.data?.defaultTermDays ?? 30) * 86400000,
            )
              .toISOString()
              .slice(0, 10);
            return {
              invoiceNumber: `${catalog.data?.invoicePrefix || "INV-LH"}-${today().replaceAll("-", "")}-${crypto.randomUUID().slice(0, 5).toUpperCase()}`,
              dueOn: defaultDue,
              paymentTerm: "One Time Payment",
              paymentMonth: monthNameFromDate(defaultDue),
              lagStatus: "On-going",
              agingActionQuality: "Ongoing Next Action",
            };
          })()
        : module.key === "documents"
          ? {
              documentType: "Invoice",
              requestType: getDocumentRequestOptions("Invoice")[0]?.label || "",
              requestedOn: today(),
              dueOn: addWorkingDays(
                today(),
                getDocumentSlaDays(
                  "Invoice",
                  getDocumentRequestOptions("Invoice")[0]?.label,
                ),
              ),
              status: "Requested",
            }
          : {}),
    ...defaults,
  }));
  const selectedLead = useQuery({
    queryKey: ["record", values.leadId],
    queryFn: () => api(`/api/v1/record/${values.leadId}`),
    enabled: module.key === "potential" && !!values.leadId,
  });
  useEffect(() => {
    if (
      module.key !== "potential" ||
      record ||
      !selectedLead.data?.record ||
      selectedLead.data.record.id !== values.leadId
    )
      return;
    setValues((old) => buildPotentialDefaults(selectedLead.data.record, old));
  }, [module.key, record, selectedLead.data?.record, values.leadId]);
  const dupCompany = useDebounce(String(values.company || "").trim(), 350);
  const dupEmail = useDebounce(String(values.email || "").trim(), 350);
  const dupPhone = useDebounce(String(values.phone || "").trim(), 350);
  const duplicates = useQuery({
    queryKey: [
      "duplicates",
      module.key,
      dupCompany,
      dupEmail,
      dupPhone,
      record?.id || "",
    ],
    queryFn: () =>
      api(
        `/api/v1/records-duplicates?${new URLSearchParams({
          types: module.key === "leads" ? "leads" : "outbound",
          company: dupCompany,
          email: dupEmail,
          phone: dupPhone,
          ...(record?.id ? { excludeId: record.id } : {}),
        }).toString()}`,
      ),
    enabled:
      ["leads", "outbound"].includes(module.key) &&
      (dupCompany.length >= 3 ||
        dupEmail.includes("@") ||
        dupPhone.replace(/\D/g, "").length >= 8),
  });
  const [busy, setBusy] = useState(false),
    [error, setError] = useState<unknown>(),
    [quick, setQuick] = useState(false),
    [dirty, setDirty] = useState(false),
    [inlineContact, setInlineContact] = useState(false),
    [leadFormTab, setLeadFormTab] = useState<
      "identity" | "acquisition" | "qualification"
    >("identity");
  const weeklyPlan =
    module.key === "potential"
      ? buildPotentialNextActionWeeks({
          enteredAt: record?.entered_at,
          outcome: record?.outcome || "open",
          archivedAt: record?.archived_at,
          status: values.status || record?.status,
          closedAt: record?.closed_at,
          lostAt: record?.lost_at,
          rejectedAt: record?.rejected_at,
          updatedAt: record?.updated_at,
          existingWeekly: values.nextActionWeekly,
          fallbackNextAction: values.nextAction,
        })
      : null;
  async function close() {
    if (busy) return;
    if (
      !dirty ||
      (await confirm({
        title: "Discard changes?",
        message: "You have unsaved changes.",
        confirmLabel: "Discard",
        danger: true,
      }))
    ) {
      post("/api/v1/client-actions", {
        action: "form.cancel",
        module: module.key,
      }).catch(() => {});
      onClose();
    }
  }
  function set(key: string, value: any) {
    setDirty(true);
    setValues((v) => {
      const next = { ...v, [key]: value };
      if (module.key === "documents") {
        if (key === "documentType") {
          const firstReq = getDocumentRequestOptions(value)[0]?.label || "";
          next.requestType = firstReq;
          const sla = getDocumentSlaDays(value, firstReq);
          next.dueOn = addWorkingDays(next.requestedOn || today(), sla);
        } else if (key === "requestType" || key === "requestedOn") {
          const sla = getDocumentSlaDays(next.documentType, next.requestType);
          next.dueOn = addWorkingDays(next.requestedOn || today(), sla);
        }
      }
      if (module.key === "receivables" && key === "dueOn") {
        const m = monthNameFromDate(value);
        if (m) next.paymentMonth = m;
      }
      return next;
    });
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    if (module.key === "potential") {
      if (!String(values.leadId || "").trim()) {
        setError({ message: "Please select or create a Lead first." });
        setFormTab("identity");
        return;
      }
      if (!String(values.title || "").trim()) {
        setError({ message: "Project / Subject is required." });
        setFormTab("identity");
        return;
      }
      if (["Warm", "Hot"].includes(String(values.temperature || ""))) {
        const missing = missingBant({ amount: values.amount, data: values });
        if (missing.length > 0) {
          setError({
            message: `Complete ${missing.join(", ")} before setting Intensity to ${values.temperature}.`,
          });
          setFormTab("bant");
          return;
        }
      }
      if (weeklyPlan?.isActive && weeklyPlan.requiredWeeks.length > 0) {
        const missingSlots = weeklyPlan.slots.filter(
          (s) => s.isRequired && !String(s.value || "").trim(),
        );
        if (missingSlots.length > 0) {
          setError({
            message: `Next Action for the next 2 weeks (${missingSlots.map((s) => s.week).join(", ")}) is required.`,
          });
          setFormTab("pipeline");
          return;
        }
      }
    }
    let confirmDuplicate = false;
    if (
      module.key === "leads" &&
      !record &&
      (duplicates.data?.items?.length || 0) > 0
    ) {
      const list = duplicates.data.items
        .map((m: any) => `${m.code} (${m.company})`)
        .join(", ");
      const ok = await confirm({
        title: "Possible Duplicate Lead",
        message: `A lead with a matching company or contact already exists in All Leads: ${list}. Are you sure you want to add this lead anyway?`,
        confirmLabel: "Yes, Add Lead",
      });
      if (!ok) return;
      confirmDuplicate = true;
    }
    setBusy(true);
    setError(undefined);
    try {
      const allowed = [
        ...module.fields.map((f) => f.key),
        "ownerId",
        ...(module.key === "potential"
          ? ["nextActionWeekly", "contact", "jobTitle", "phone", "email"]
          : []),
        ...(module.key === "documents" && values.opportunityId
          ? ["opportunityId"]
          : []),
        ...(record || ["potential", "outbound", "leads"].includes(module.key)
          ? ["status"]
          : []),
      ];
      const body = Object.fromEntries(
        allowed
          .filter((k) => values[k] !== undefined && values[k] !== null)
          .map((k) => [k, values[k]]),
      );
      if (confirmDuplicate) body.confirmDuplicate = true;
      if (record) body.version = record.version;
      let result: any;
      try {
        result = await api(
          record
            ? `/api/v1/record/${record.id}`
            : `/api/v1/records/${module.key}`,
          { method: record ? "PATCH" : "POST", body: JSON.stringify(body) },
        );
      } catch (err) {
        if (
          module.key === "leads" &&
          !record &&
          (err as ApiError).code === "DUPLICATE_CONFIRM_REQUIRED"
        ) {
          const ok = await confirm({
            title: "Possible Duplicate Lead",
            message: `${(err as Error).message} Are you sure you want to add this lead anyway?`,
            confirmLabel: "Yes, Add Lead",
          });
          if (!ok) {
            setBusy(false);
            return;
          }
          body.confirmDuplicate = true;
          result = await api(`/api/v1/records/${module.key}`, {
            method: "POST",
            body: JSON.stringify(body),
          });
        } else {
          throw err;
        }
      }
      await refresh();
      toast(
        record
          ? "Changes saved."
          : `${module.singular[0].toUpperCase() + module.singular.slice(1)} created.`,
      );
      onClose();
      return result;
    } catch (e) {
      setError(e);
      const field = Object.keys((e as ApiError).fields || {})[0];
      const step = POTENTIAL_FORM_TABS.find((t) => t.fields.includes(field));
      if (step) setFormTab(step.key);
      if ((e as ApiError).code === "BANT_REQUIRED") setFormTab("bant");
      if ((e as ApiError).code === "NEXT_ACTION_REQUIRED") setFormTab("pipeline");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={record ? `Edit ${module.singular}` : module.primary}
      description={record ? record.code : undefined}
      onClose={close}
      wide
    >
      <form noValidate onSubmit={save} className="record-form">
        <div className="record-form-body">
          <FormError error={error} />
          {["leads", "potential", "outbound"].includes(module.key) && (
            <EntryStamp record={record} kind={module.key} />
          )}
          {module.key === "leads" && (
            <div
              className="form-step-tabs"
              role="tablist"
              aria-label="All Leads form sections"
            >
              {(
                [
                  ["identity", "1. Identity & Contact"],
                  ["acquisition", "2. Acquisition & Need"],
                  ["qualification", "3. Qualification & Routing"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={leadFormTab === key}
                  className={leadFormTab === key ? "active" : ""}
                  onClick={() => setLeadFormTab(key)}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          {module.key === "potential" && (() => {
            const checklist = potentialMandatoryChecklist({
              amount: values.amount,
              dueOn: values.dueOn,
              entered_at: record?.entered_at,
              outcome: record?.outcome || "open",
              status: values.status || record?.status,
              data: { ...selectedLead.data?.record?.data, ...values },
            });
            const missing = checklist.items.filter((i) => !i.ok);
            return (
              <div
                className="callout"
                style={{
                  margin: "0 0 14px",
                  padding: "10px 14px",
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 10,
                    flexWrap: "wrap",
                  }}
                >
                  <strong style={{ fontSize: 12 }}>
                    Required Fields: {checklist.completed}/{checklist.total} (
                    {checklist.pct}%)
                  </strong>
                  <Badge tone={missing.length === 0 ? "success" : "warning"}>
                    {missing.length === 0
                      ? "✓ Complete"
                      : `${missing.length} required left`}
                  </Badge>
                </div>
                <div
                  style={{
                    height: 6,
                    borderRadius: 999,
                    background: "var(--inset)",
                    overflow: "hidden",
                  }}
                >
                  <div
                    style={{
                      width: `${checklist.pct}%`,
                      height: "100%",
                      background:
                        missing.length === 0
                          ? "var(--success, #2fb370)"
                          : "var(--warning, #e5a00d)",
                      transition: "width 0.2s ease",
                    }}
                  />
                </div>
                {missing.length > 0 && (
                  <div
                    className="inline-actions"
                    style={{ flexWrap: "wrap", gap: 6 }}
                  >
                    <small className="muted">Jump to:</small>
                    {missing.map((m) => (
                      <button
                        key={m.key}
                        type="button"
                        className="text-button"
                        style={{ fontSize: 11 }}
                        onClick={() => setFormTab(m.tab)}
                      >
                        + {m.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}
          {module.key === "leads" && (
            <div
              className="form-step-tabs"
              role="tablist"
              aria-label="All Leads form sections"
            >
              {(
                [
                  ["identity", "1. Identity & Contact"],
                  ["acquisition", "2. Acquisition & Need"],
                  ["qualification", "3. Qualification & Routing"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={leadFormTab === key}
                  className={leadFormTab === key ? "active" : ""}
                  onClick={() => setLeadFormTab(key)}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          {module.key === "potential" && (() => {
            const checklist = potentialMandatoryChecklist({
              amount: values.amount,
              dueOn: values.dueOn,
              entered_at: record?.entered_at,
              outcome: record?.outcome || "open",
              status: values.status || record?.status,
              data: { ...selectedLead.data?.record?.data, ...values },
            });
            return (
              <div
                className="form-step-tabs"
                role="tablist"
                aria-label="Potential form sections"
              >
                {POTENTIAL_FORM_TABS.map((t) => {
                  const tabItems = checklist.items.filter(
                    (i) => i.tab === t.key,
                  );
                  const doneCount = tabItems.filter((i) => i.ok).length;
                  return (
                    <button
                      type="button"
                      role="tab"
                      aria-selected={formTab === t.key}
                      key={t.key}
                      className={formTab === t.key ? "active" : ""}
                      onClick={(event) => {
                        setFormTab(t.key);
                        event.currentTarget.scrollIntoView({
                          block: "nearest",
                          inline: "nearest",
                          behavior: "smooth",
                        });
                      }}
                    >
                      {t.label}{" "}
                      <small style={{ opacity: 0.75, marginLeft: 4 }}>
                        {doneCount === tabItems.length
                          ? "✓"
                          : `(${doneCount}/${tabItems.length})`}
                      </small>
                    </button>
                  );
                })}
              </div>
            );
          })()}
          {module.key === "leads" && (
            <div
              className="form-step-tabs"
              role="tablist"
              aria-label="All Leads form sections"
            >
              {(
                [
                  ["identity", "1. Identity & Contact"],
                  ["acquisition", "2. Acquisition & Need"],
                  ["qualification", "3. Qualification & Routing"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={leadFormTab === key}
                  className={leadFormTab === key ? "active" : ""}
                  onClick={() => setLeadFormTab(key)}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          {module.key === "potential" &&
            formTab === "identity" &&
            selectedLead.data?.record &&
            (() => {
              const ld = selectedLead.data.record;
              const pic = values.contact || ld.data?.contact || "";
              const role = values.jobTitle || ld.data?.jobTitle || "";
              const wa = values.phone || ld.data?.phone || "";
              const em = values.email || ld.data?.email || "";
              return (
                <div
                  className="automatic-strip"
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 10,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 12,
                    }}
                  >
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 16 }}>
                      <span>
                        Company{" "}
                        <strong>
                          {ld.company} ({ld.code})
                        </strong>
                      </span>
                      <span>
                        PIC{" "}
                        <strong>
                          {pic
                            ? `${pic}${role ? ` · ${role}` : ""}`
                            : "Not set"}
                        </strong>
                      </span>
                      <span>
                        Contact{" "}
                        <strong>
                          {[wa, em].filter(Boolean).join(" · ") ||
                            "No WA / Email"}
                        </strong>
                      </span>
                    </div>
                    <div className="inline-actions" style={{ gap: 10 }}>
                      <button
                        type="button"
                        className="text-button"
                        onClick={() => setInlineContact((v) => !v)}
                      >
                        {inlineContact ? "Done Editing" : "Edit Contact"}
                      </button>
                      <a
                        className="text-button"
                        href={`/leads?record=${ld.id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Open Lead ↗
                      </a>
                    </div>
                  </div>
                  {inlineContact && (
                    <div className="form-grid" style={{ gap: 10 }}>
                      <label>
                        Client PIC
                        <Input
                          value={values.contact || ""}
                          placeholder="e.g. Budi Santoso"
                          onChange={(e) => set("contact", e.target.value)}
                        />
                      </label>
                      <label>
                        WhatsApp
                        <div className="phone-input-group">
                          <span className="phone-prefix" aria-hidden="true">
                            +62
                          </span>
                          <Input
                            type="text"
                            inputMode="numeric"
                            value={formatIndonesianPhone(values.phone || "")}
                            placeholder="812-3456-7890"
                            onChange={(e) => {
                              const digits = e.target.value
                                .replace(/\D/g, "")
                                .replace(/^(62|0)/, "")
                                .slice(0, 13);
                              set("phone", digits ? `+62${digits}` : "");
                            }}
                          />
                        </div>
                      </label>
                      <label>
                        Client Email
                        <Input
                          type="email"
                          value={values.email || ""}
                          placeholder="pic@company.com"
                          onChange={(e) => set("email", e.target.value)}
                        />
                      </label>
                    </div>
                  )}
                </div>
              );
            })()}

          {module.key === "leads" && (
            <div
              className="form-step-tabs"
              role="tablist"
              aria-label="All Leads form sections"
            >
              {(
                [
                  ["identity", "1. Identity & Contact"],
                  ["acquisition", "2. Acquisition & Need"],
                  ["qualification", "3. Qualification & Routing"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={leadFormTab === key}
                  className={leadFormTab === key ? "active" : ""}
                  onClick={() => setLeadFormTab(key)}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          {module.key === "potential" && formTab === "bant" && (
            <div className="bant-panel">
              <strong>BANT</strong>
              <p>Required for Warm and Hot stages.</p>
              <div className="bant-checks">
                {["Budget", "Authority", "Needs", "Timeline"].map((label) => (
                  <Badge
                    key={label}
                    tone={
                      missingBant({
                        amount: values.amount,
                        data: values,
                      }).includes(label)
                        ? "warning"
                        : "success"
                    }
                  >
                    {missingBant({
                      amount: values.amount,
                      data: values,
                    }).includes(label)
                      ? "○"
                      : "✓"}{" "}
                    {label}
                  </Badge>
                ))}
              </div>
            </div>
          )}
          {["leads", "outbound"].includes(module.key) &&
            (duplicates.data?.items?.length || 0) > 0 && (
              <div
                className="callout warning"
                style={{
                  marginBottom: 12,
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                }}
              >
                <div
                  style={{ display: "flex", alignItems: "center", gap: 6 }}
                >
                  <AlertTriangle size={16} />
                  <strong>
                    Possible duplicate found ({duplicates.data.items.length})
                  </strong>
                </div>
                {duplicates.data.items.map((m: any) => (
                  <div
                    key={m.id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 8,
                      fontSize: 12,
                    }}
                  >
                    <span>
                      <strong>{m.code}</strong> · {m.company} ({m.status}) ·{" "}
                      {m.owner_name} ·{" "}
                      <em>Matched: {(m.matchBy || []).join(", ")}</em>
                    </span>
                    <Link
                      className="text-button"
                      to={`/${m.type}?record=${m.id}`}
                      onClick={onClose}
                    >
                      Open
                    </Link>
                  </div>
                ))}
              </div>
            )}
          {module.key === "documents" && (
            <div
              className="sla-box"
              style={{
                marginBottom: 12,
                padding: "10px 14px",
                borderRadius: 10,
                background: "var(--surface-2, rgba(255,255,255,0.03))",
                border: "1px solid var(--border)",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 12,
                flexWrap: "wrap",
              }}
            >
              <div>
                <small className="muted">Document Title</small>
                <div style={{ fontWeight: 600 }}>
                  {values.company
                    ? `${String(values.company).trim()} ${String(values.documentType || "Invoice").toUpperCase()}`
                    : `Select Lead / Company · ${String(values.documentType || "Invoice").toUpperCase()}`}
                </div>
              </div>
              <Badge tone="info">
                SLA:{" "}
                {getDocumentSlaDays(values.documentType, values.requestType)}{" "}
                business days
              </Badge>
            </div>
          )}
          {module.key === "receivables" &&
            (() => {
              const amt = Math.max(0, Number(values.amount || 0) || 0);
              const tax = Math.max(0, Number(values.taxAmount || 0) || 0);
              const net = Math.max(0, amt - tax);
              return (
                <div
                  className="sla-box"
                  style={{
                    marginBottom: 12,
                    padding: "10px 14px",
                    borderRadius: 10,
                    background: "var(--surface-2, rgba(255,255,255,0.03))",
                    border: "1px solid var(--border)",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 12,
                    flexWrap: "wrap",
                  }}
                >
                  <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
                    <div>
                      <small className="muted">Project Value</small>
                      <div style={{ fontWeight: 600 }}>{money(amt)}</div>
                    </div>
                    <div>
                      <small className="muted">Tax (PPh 23)</small>
                      <div style={{ fontWeight: 600 }}>{money(tax)}</div>
                    </div>
                    <div>
                      <small className="muted">Net Payable</small>
                      <div style={{ fontWeight: 700 }}>{money(net)}</div>
                    </div>
                  </div>
                  <div className="inline-actions" style={{ gap: 6 }}>
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={amt <= 0}
                      onClick={() =>
                        set("taxAmount", String(Math.round(amt * 0.02)))
                      }
                    >
                      Set 2% PPh
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => set("taxAmount", "0")}
                    >
                      0%
                    </Button>
                  </div>
                </div>
              );
            })()}
          {(() => {
            const activeTab =
              POTENTIAL_FORM_TABS.find((t) => t.key === formTab) ||
              POTENTIAL_FORM_TABS[0];
            const visible = module.fields.filter(
              (f) =>
                module.key !== "potential" ||
                activeTab.fields.includes(f.key),
            );
            const renderField = (f: Field) => (
              <div
                data-field={f.key}
                className={`field ${f.type === "textarea" || f.type === "products" || (module.key === "potential" && f.key === "nextAction") ? "full" : ""}`}
                key={f.key}
              >
                <label htmlFor={`field-${f.key}`}>
                  {f.label}
                  {(f.required || (module.key === "potential" && f.key === "nextAction" && weeklyPlan?.isActive)) && (
                    <span className="required"> *</span>
                  )}
                </label>
                {module.key === "leads" && (
            <div
              className="form-step-tabs"
              role="tablist"
              aria-label="All Leads form sections"
            >
              {(
                [
                  ["identity", "1. Identity & Contact"],
                  ["acquisition", "2. Acquisition & Need"],
                  ["qualification", "3. Qualification & Routing"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={leadFormTab === key}
                  className={leadFormTab === key ? "active" : ""}
                  onClick={() => setLeadFormTab(key)}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          {module.key === "potential" &&
                f.key === "nextAction" &&
                weeklyPlan ? (
                  <div className="weekly-next-action-list">
                    {weeklyPlan.slots.map((slot) => (
                      <div
                        key={slot.week}
                        className={`weekly-next-action-row ${slot.isRequired ? "is-required" : ""}`}
                      >
                        <div className="weekly-next-action-meta">
                          <strong>
                            {slot.week} ({slot.stepLabel})
                          </strong>
                          <span className="muted">{slot.dateRange}</span>
                          {slot.isRequired && (
                            <Badge tone="warning">
                              {slot.isNextWeek
                                ? "Next Week · Required"
                                : "Week +2 · Required"}
                            </Badge>
                          )}
                          {weeklyPlan.isActive && !slot.isRequired && (
                            <Badge>Optional (Max 1 Month)</Badge>
                          )}
                          {!weeklyPlan.isActive && (
                            <Badge>Stopped ({record?.outcome})</Badge>
                          )}
                        </div>
                        <Input
                          id={
                            slot.week === weeklyPlan.requiredWeek
                              ? `field-${f.key}`
                              : undefined
                          }
                          required={slot.isRequired}
                          readOnly={!weeklyPlan.isActive}
                          type="text"
                          value={slot.value}
                          placeholder={
                            slot.isRequired
                              ? `Required: action plan for ${slot.week}…`
                              : `Optional (up to 1 month): action plan for ${slot.week}…`
                          }
                          onChange={(e) => {
                            const val = e.target.value;
                            const nextMap = {
                              ...Object.fromEntries(
                                weeklyPlan.slots.map((s) => [s.week, s.value]),
                              ),
                              [slot.week]: val,
                            };
                            setDirty(true);
                            setValues((v) => ({
                              ...v,
                              nextActionWeekly: nextMap,
                              nextAction:
                                (weeklyPlan.requiredWeek &&
                                  nextMap[weeklyPlan.requiredWeek]) ||
                                [...weeklyPlan.slots]
                                  .reverse()
                                  .map((s) => nextMap[s.week])
                                  .find((x) => String(x || "").trim()) ||
                                "",
                            }));
                          }}
                        />
                      </div>
                    ))}
                  </div>
                ) : ["lead", "potential", "deal"].includes(f.type || "") ? (
                  <>
                    <RecordSelect
                      field={f}
                      value={values[f.key]}
                      onChange={(v, source) => {
                        set(f.key, v);
                        if (f.type === "lead" && source)
                          setValues((old) =>
                            module.key === "potential"
                              ? buildPotentialDefaults(source, { ...old, leadId: v })
                              : {
                                  ...old,
                                  leadId: v,
                                  company: source.company || old.company || "",
                                  contact: source.data.contact || "",
                                  email: source.data.email || "",
                                  phone: source.data.phone || "",
                                },
                          );
                        if (f.type === "potential" && source)
                          setValues((old) => ({
                            ...old,
                            opportunityId: v,
                            company: source.company || old.company || "",
                            title: old.title || source.title || "",
                            nextAction:
                              old.nextAction ||
                              String(source.data?.nextAction || ""),
                            dueOn:
                              old.dueOn ||
                              (source.due_on
                                ? String(source.due_on).slice(0, 10)
                                : ""),
                            ownerId: old.ownerId || source.owner_id || "",
                          }));
                        if (f.type === "deal" && source)
                          setValues((old) => ({
                            ...old,
                            dealId: v,
                            company: source.company || old.company || "",
                            title: old.title || source.title || "",
                            amount:
                              old.amount ||
                              (source.amount ? String(source.amount) : ""),
                            plantingDate:
                              old.plantingDate ||
                              (source.data?.plantingOn
                                ? String(source.data.plantingOn).slice(0, 10)
                                : ""),
                          }));
                      }}
                    />
                    {f.type === "lead" && !record && (
                      <button
                        type="button"
                        className="text-button"
                        onClick={() => setQuick(!quick)}
                      >
                        <Plus size={13} /> Create new lead
                      </button>
                    )}
                    {f.type === "lead" && quick && (
                      <QuickLead
                        cancel={() => setQuick(false)}
                        done={(id) => {
                          set("leadId", id);
                          setQuick(false);
                        }}
                      />
                    )}
                  </>
                ) : f.type === "products" ? (
                  <div className="product-options">
                    {(catalog.data?.products || []).map((p: string) => (
                      <label className="checkbox-label" key={p}>
                        <Input
                          type="checkbox"
                          checked={(values[f.key] || []).includes(p)}
                          onChange={(e) =>
                            set(
                              f.key,
                              e.target.checked
                                ? [...(values[f.key] || []), p]
                                : (values[f.key] || []).filter(
                                    (v: string) => v !== p,
                                  ),
                            )
                          }
                        />
                        {p}
                      </label>
                    ))}
                  </div>
                ) : f.type === "textarea" ? (
                  <textarea
                    id={`field-${f.key}`}
                    required={f.required}
                    rows={3}
                    value={values[f.key] || ""}
                    onChange={(e) => set(f.key, e.target.value)}
                  />
                ) : f.key === "requestType" && module.key === "documents" ? (
                  <Select
                    id={`field-${f.key}`}
                    aria-label={f.label}
                    required={f.required}
                    value={values[f.key] || ""}
                    onChange={(e) => set(f.key, e.target.value)}
                  >
                    <option value="">Select request type…</option>
                    {getDocumentRequestOptions(values.documentType).map((o) => (
                      <option key={o.label} value={o.label}>
                        {o.label} ({o.slaDays}d SLA)
                      </option>
                    ))}
                  </Select>
                ) : f.type === "select" || f.key === "stageUpdate" ? (
                  <Select
                    id={`field-${f.key}`}
                    aria-label={f.label}
                    required={f.required}
                    value={values[f.key] || ""}
                    onChange={(e) => set(f.key, e.target.value)}
                  >
                    <option value="">Select…</option>
                    {(f.key === "stageUpdate"
                      ? catalog.data?.stages
                      : f.key === "source"
                        ? catalog.data?.sources
                        : f.key === "channel"
                          ? catalog.data?.channels
                          : f.key === "industry"
                            ? catalog.data?.industries
                            : f.key === "city"
                              ? catalog.data?.cities
                              : f.key === "funnel"
                                ? catalog.data?.funnels
                                : f.options
                    )?.map((o: string) => (
                      <option key={o}>{o}</option>
                    ))}
                  </Select>
                ) : f.key === "phone" ? (
                  <div className="phone-input-group">
                    <span className="phone-prefix" aria-hidden="true">
                      +62
                    </span>
                    <Input
                      id={`field-${f.key}`}
                      required={f.required}
                      type="text"
                      inputMode="numeric"
                      value={formatIndonesianPhone(values[f.key] || "")}
                      placeholder="812-3456-7890"
                      onChange={(e) => {
                        const raw = e.target.value;
                        let digits = raw.replace(/\D/g, "");
                        if (digits.startsWith("62")) digits = digits.slice(2);
                        if (digits.startsWith("0")) digits = digits.slice(1);
                        digits = digits.slice(0, 13);
                        set(f.key, digits ? `+62${digits}` : "");
                      }}
                      onBlur={() => {
                        const normalized = normalizePhone(values[f.key] || "");
                        if (normalized !== (values[f.key] || ""))
                          set(f.key, normalized);
                      }}
                    />
                  </div>
                ) : (
                  <Input
                    id={`field-${f.key}`}
                    required={f.required}
                    type={
                      f.type === "number"
                        ? "text"
                        : f.type === "email"
                          ? "email"
                          : f.type === "date"
                            ? "date"
                            : "text"
                    }
                    inputMode={f.type === "number" ? "decimal" : undefined}
                    value={values[f.key] || ""}
                    placeholder={f.placeholder}
                    onChange={(e) => set(f.key, e.target.value)}
                  />
                )}{" "}
                {f.key === "source" &&
                  sourceDirection(
                    values.source || "",
                    catalog.data?.sourceDirections || [],
                  ) && (
                    <small className="muted">
                      {sourceDirection(
                        values.source || "",
                        catalog.data?.sourceDirections || [],
                      )}
                    </small>
                  )}
                {(error as ApiError)?.fields?.[f.key] && (
                  <span className="field-error">
                    {(error as ApiError).fields[f.key]}
                  </span>
                )}
              </div>
            );
            const ownerField = (
              <div className="field" data-field="owner">
                <label htmlFor="owner">Owner</label>
                <Select
                  id="owner"
                  value={values.ownerId || user?.id || ""}
                  onChange={(e) => set("ownerId", e.target.value)}
                >
                  {catalog.data?.users?.map((u: any) => (
                    <option value={u.id} key={u.id}>
                      {u.name} {"\u00b7"} {u.role}
                    </option>
                  ))}
                </Select>
              </div>
            );
            const statusField = (
              <div className="field" data-field="status">
                <label htmlFor="status">
                  {module.key === "potential" ? "Stage" : "Stage / Status"}
                  {module.key === "leads" && (
            <div
              className="form-step-tabs"
              role="tablist"
              aria-label="All Leads form sections"
            >
              {(
                [
                  ["identity", "1. Identity & Contact"],
                  ["acquisition", "2. Acquisition & Need"],
                  ["qualification", "3. Qualification & Routing"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={leadFormTab === key}
                  className={leadFormTab === key ? "active" : ""}
                  onClick={() => setLeadFormTab(key)}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          {module.key === "potential" && (
                    <span className="required"> *</span>
                  )}
                </label>
                <Select
                  id="status"
                  required={module.key === "potential"}
                  disabled={module.key === "potential" && !!record}
                  value={values.status || record?.status || module.statuses[0]}
                  onChange={(e) => set("status", e.target.value)}
                >
                  {[
                    ...new Set([
                      record?.status || module.statuses[0],
                      ...(module.key === "potential"
                        ? catalog.data?.stages || module.statuses
                        : module.statuses),
                    ]),
                  ].map((stage) => (
                    <option key={stage}>{stage}</option>
                  ))}
                </Select>
              </div>
            );
            const order =
              module.key === "potential"
                ? formTab === "identity"
                  ? ["leadId", "title", "owner", "funnel", "products"]
                  : formTab === "bant"
                    ? ["amount", "authority", "needs", "timeline"]
                    : ["pipeline", "nextAction", "dueOn", "notes"]
                : module.key === "leads"
                  ? leadFormTab === "identity"
                    ? [
                        "company",
                        "leadType",
                        "segment",
                        "owner",
                        "industry",
                        "scale",
                        "city",
                        "contact",
                        "jobTitle",
                        "decisionMakerStatus",
                        "decisionMakerName",
                        "phone",
                        "email",
                        "website",
                        "socialProfile",
                        "address",
                      ]
                    : leadFormTab === "acquisition"
                      ? [
                          "sourceType",
                          "source",
                          "channel",
                          "campaignName",
                          "landingAsset",
                          "primaryNeed",
                          "programInterest",
                          "problemObjective",
                          "targetLocation",
                          "previousCsrExperience",
                          "plannedCollaboration",
                        ]
                      : [
                          "lifecycleStage",
                          "mqlStatus",
                          "mqlDate",
                          "mqlReason",
                          "disqualificationReason",
                          "leadPriority",
                          "budgetStatus",
                          "budgetRange",
                          "budgetNotes",
                          "timeline",
                          "expectedStartDate",
                          "urgency",
                          "routingDestination",
                          "status",
                          "followUpNotes",
                          "notes",
                        ]
                  : module.key === "outbound"
                    ? [
                        "company",
                        "owner",
                        "industry",
                        "scale",
                        "city",
                        "contact",
                        "jobTitle",
                        "phone",
                        "email",
                        "linkedin",
                        "campaign",
                        "contactStatus",
                        "status",
                        "nextAction",
                        "dueOn",
                        "notes",
                      ]
                  : [
                      "company",
                      "owner",
                      "title",
                      "leadId",
                      "opportunityId",
                      "dealId",
                      "industry",
                      "scale",
                      "address",
                      "city",
                      "source",
                      "channel",
                      "discovery",
                      "contact",
                      "linkedin",
                      "phone",
                      "email",
                      "contactStatus",
                      "status",
                      "nextAction",
                      "dueOn",
                      "notes",
                    ];
            const extra = visible.filter(
              (f) =>
                !order.includes(f.key) &&
                !(module.key === "potential" && f.key === "temperature"),
            );
            return (
              <div
                className={`record-input-grid record-input-grid--${module.key}`}
                data-form-tab={formTab}
              >
                {[...order, ...extra.map((f) => f.key)].map((key) => {
                  if (key === "owner")
                    return (
                      <div className="field-slot" data-field="owner" key={key}>
                        {ownerField}
                      </div>
                    );
                  if (key === "status")
                    return record ||
                      ["outbound", "leads"].includes(module.key) ? (
                      <div className="field-slot" data-field="status" key={key}>
                        {statusField}
                      </div>
                    ) : null;
                  if (key === "pipeline")
                    return (
                      <div className="stage-intensity-grid" key={key}>
                        {statusField}
                        {renderField(
                          module.fields.find((f) => f.key === "temperature")!,
                        )}
                      </div>
                    );
                  const field = visible.find((f) => f.key === key);
                  return field ? renderField(field) : null;
                })}
              </div>
            );
          })()}
        </div>
        <div className="dialog-footer">
          <span className="muted small">* Required</span>
          <Button type="button" variant="secondary" onClick={close}>
            Cancel
          </Button>
          {module.key === "leads" && (
            <div
              className="form-step-tabs"
              role="tablist"
              aria-label="All Leads form sections"
            >
              {(
                [
                  ["identity", "1. Identity & Contact"],
                  ["acquisition", "2. Acquisition & Need"],
                  ["qualification", "3. Qualification & Routing"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={leadFormTab === key}
                  className={leadFormTab === key ? "active" : ""}
                  onClick={() => setLeadFormTab(key)}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          {module.key === "potential" && formTab !== "identity" && (
            <Button
              type="button"
              variant="secondary"
              onClick={() =>
                setFormTab(formTab === "pipeline" ? "bant" : "identity")
              }
            >
              <ChevronLeft size={15} /> Back
            </Button>
          )}
          {module.key === "leads" && (
            <div
              className="form-step-tabs"
              role="tablist"
              aria-label="All Leads form sections"
            >
              {(
                [
                  ["identity", "1. Identity & Contact"],
                  ["acquisition", "2. Acquisition & Need"],
                  ["qualification", "3. Qualification & Routing"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={leadFormTab === key}
                  className={leadFormTab === key ? "active" : ""}
                  onClick={() => setLeadFormTab(key)}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          {module.key === "potential" && formTab !== "pipeline" && (
            <Button
              type="button"
              variant="secondary"
              onClick={() =>
                setFormTab(formTab === "identity" ? "bant" : "pipeline")
              }
            >
              Next: {formTab === "identity" ? "BANT" : "Pipeline"}{" "}
              <ChevronRight size={15} />
            </Button>
          )}
          <Button busy={busy} type="submit">
            <Check size={16} />{" "}
            {record ? "Save changes" : `Save ${module.singular}`}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
export function ModulePage({ module }: { module: ModuleDefinition }) {
  const { user } = useAuth(),
    [params, setParams] = useSearchParams(),
    navigate = useNavigate(),
    toast = useToast();
  const [search, setSearch] = useState(params.get("q") || ""),
    debounced = useDebounce(search),
    [form, setForm] = useState(false),
    [board, setBoard] = useState(false),
    [exporting, setExporting] = useState(false),
    [selectedIds, setSelectedIds] = useState<string[]>([]),
    [bulkStage, setBulkStage] = useState(""),
    [bulkContactStatus, setBulkContactStatus] = useState(""),
    [bulkBusy, setBulkBusy] = useState(false),
    [quickPotentialLead, setQuickPotentialLead] = useState<RecordItem | null>(
      null,
    ),
    [saveViewOpen, setSaveViewOpen] = useState(false),
    [viewName, setViewName] = useState(""),
    [viewDefault, setViewDefault] = useState(false),
    [viewBusy, setViewBusy] = useState(false);
  const qc = useQueryClient();
  const savedViews = useQuery({
    queryKey: ["saved-views", module.key],
    queryFn: () => api(`/api/v1/saved-views?module=${module.key}`),
  });
  const defaultAppliedRef = useState<Record<string, boolean>>({})[0];
  useEffect(() => {
    setSelectedIds([]);
    setBulkStage("");
    setBulkContactStatus("");
    setSaveViewOpen(false);
    setViewName("");
    setViewDefault(false);
  }, [module.key]);
  useEffect(() => {
    const list: any[] = savedViews.data?.items || [];
    const def = list.find((v) => v.is_default);
    if (!def || defaultAppliedRef[module.key]) return;
    const activeKeys = [...params.keys()].filter(
      (k) => !["record", "page"].includes(k),
    );
    defaultAppliedRef[module.key] = true;
    if (activeKeys.length === 0 && def.filters) {
      setParams(
        (p) => {
          for (const [k, val] of Object.entries(
            def.filters as Record<string, string>,
          ))
            if (val) p.set(k, val);
          return p;
        },
        { replace: true },
      );
    }
  }, [module.key, savedViews.data]);
  const page = Number(params.get("page") || 1),
    status = params.get("status") || "",
    mine = params.get("mine") || "";
  useEffect(() => {
    if (debounced !== (params.get("q") || "")) {
      setParams(
        (p) => {
          if (debounced) p.set("q", debounced);
          else p.delete("q");
          p.delete("page");
          return p;
        },
        { replace: true },
      );
    }
  }, [debounced]);
  const query = useQuery({
    queryKey: [
      "records",
      module.key,
      new URLSearchParams(
        [...params.entries()].filter(([key]) => key !== "record"),
      ).toString(),
      debounced,
    ],
    queryFn: () =>
      api(
        `/api/v1/records/${module.key}?${(() => {
          const query = new URLSearchParams(params);
          query.set("q", debounced);
          query.delete("record");
          return query.toString();
        })()}`,
      ),
    placeholderData: (previous) => previous,
    refetchInterval: module.key === "potential" ? 60_000 : false,
  });
  const catalog = useCatalog();
  if (
    !user ||
    !canAccessModule(user.role, module.key) ||
    (user.accountType === "intern" &&
      ["deals", "deal-admin", "receivables"].includes(module.key))
  )
    return (
      <div className="page">
        <ErrorPanel
          error={
            new ApiError(
              "FORBIDDEN",
              "You do not have permission to view this page.",
              403,
            )
          }
        />
      </div>
    );
  const writable = canWriteModule(user.role, module.key),
    items: RecordItem[] = query.data?.items || [],
    total = query.data?.total || 0;
  function open(r: RecordItem) {
    setParams((p) => {
      p.set("record", r.id);
      return p;
    });
  }
  function primary() {
    if (module.key === "deals") navigate("/potential");
    else if (module.key === "deal-admin") navigate("/deals");
    else setForm(true);
  }
  async function exportRecords() {
    setExporting(true);
    try {
      await downloadBlob(
        `/api/v1/records/${module.key}/export-xlsx`,
        Object.fromEntries(
          [...params.entries()].filter(([k]) => k !== "record"),
        ),
        `${module.key}-${today()}.xlsx`,
      );
      toast("Excel (.xlsx) downloaded.");
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setExporting(false);
    }
  }
  function filter(key: string, value: string) {
    setParams((p) => {
      value ? p.set(key, value) : p.delete(key);
      if (key !== "page") p.delete("page");
      return p;
    });
    post("/api/v1/client-actions", {
      action: "filter.apply",
      module: module.key,
    }).catch(() => {});
  }
  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">{module.eyebrow}</span>
          <h1>
            {module.label} <span className="count-pill">{total}</span>
          </h1>
        </div>
        {writable && (
          <Button onClick={primary}>
            <Plus size={17} />
            {module.primary}
          </Button>
        )}
      </div>
      <div className="workspace-tabs">
        <button
          className={!mine ? "active" : ""}
          onClick={() => filter("mine", "")}
        >
          All records
        </button>
        <button
          className={mine ? "active" : ""}
          onClick={() => filter("mine", "true")}
        >
          Assigned to me
        </button>
        {(() => {
          const presets: Record<
            string,
            Array<{ label: string; patch: Record<string, string> }>
          > = {
            leads: [
              { label: "New (Baru)", patch: { status: "Baru" } },
              { label: "Approach", patch: { status: "Approach" } },
              { label: "Discussion", patch: { status: "Diskusi" } },
            ],
            outbound: [
              {
                label: "Not Contacted",
                patch: { contactStatus: "Not contacted yet" },
              },
              { label: "Responded", patch: { contactStatus: "Response" } },
              { label: "Interest", patch: { status: "Interest" } },
            ],
            potential: [
              {
                label: "My Hot",
                patch: { mine: "true", temperature: "Hot", outcome: "open" },
              },
              {
                label: "Rotten",
                patch: { health: "rotten", outcome: "open" },
              },
              {
                label: "Stagnant",
                patch: { health: "stagnant", outcome: "open" },
              },
              { label: "Overdue SLA", patch: { sla: "overdue" } },
              { label: "Closed Won", patch: { outcome: "won" } },
            ],
            receivables: [
              { label: "Late (Telat)", patch: { lagStatus: "Telat" } },
              { label: "On-going", patch: { lagStatus: "On-going" } },
              { label: "Paid", patch: { status: "Paid" } },
            ],
            documents: [
              { label: "Overdue SLA", patch: { docSla: "Merah" } },
              { label: "Within SLA", patch: { docSla: "Normal" } },
              { label: "Completed", patch: { docSla: "Hijau" } },
            ],
          };
          const list = presets[module.key] || [];
          const presetKeys = [
            "mine",
            "temperature",
            "outcome",
            "health",
            "sla",
            "lagStatus",
            "status",
            "docSla",
          ];
          const applyPreset = (patch: Record<string, string>) => {
            setParams((p) => {
              for (const k of presetKeys) p.delete(k);
              for (const [k, v] of Object.entries(patch))
                if (v) p.set(k, v);
              p.delete("page");
              return p;
            });
          };
          return (
            <>
              {list.map((v) => {
                const active = Object.entries(v.patch).every(
                  ([k, val]) => params.get(k) === val,
                );
                return (
                  <button
                    key={v.label}
                    className={active ? "active" : ""}
                    onClick={() => applyPreset(active ? {} : v.patch)}
                  >
                    {v.label}
                  </button>
                );
              })}
              {(savedViews.data?.items || []).map((sv: any) => {
                const fObj = (sv.filters || {}) as Record<string, string>;
                const entries = Object.entries(fObj).filter(([, val]) => !!val);
                const active =
                  entries.length > 0 &&
                  entries.every(([k, val]) => params.get(k) === val);
                return (
                  <span
                    key={sv.id}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 2,
                    }}
                  >
                    <button
                      className={active ? "active" : ""}
                      data-tooltip={
                        sv.is_default ? "Default saved view" : "Saved view"
                      }
                      onClick={() => {
                        setParams((p) => {
                          const keepRecord = p.get("record");
                          const next = new URLSearchParams();
                          if (keepRecord) next.set("record", keepRecord);
                          if (!active) {
                            for (const [k, val] of entries) next.set(k, val);
                          }
                          return next;
                        });
                      }}
                    >
                      {sv.is_default ? "★ " : ""}
                      {sv.name}
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete view ${sv.name}`}
                      data-tooltip="Delete saved view"
                      style={{
                        padding: "4px 6px",
                        fontSize: 12,
                        opacity: 0.7,
                      }}
                      onClick={async (e) => {
                        e.stopPropagation();
                        try {
                          await api(`/api/v1/saved-views/${sv.id}`, {
                            method: "DELETE",
                          });
                          await qc.invalidateQueries({
                            queryKey: ["saved-views", module.key],
                          });
                          toast(`Saved view "${sv.name}" deleted.`);
                        } catch (err) {
                          toast((err as Error).message, true);
                        }
                      }}
                    >
                      ×
                    </button>
                  </span>
                );
              })}
              <button
                type="button"
                className={saveViewOpen ? "active" : ""}
                onClick={() => setSaveViewOpen((v) => !v)}
              >
                + Save view
              </button>
            </>
          );
        })()}
        <div className="tabs-spacer" />
        <span className="muted small">
          <span className="live-dot" />{" "}
          {query.isFetching && !query.isPending ? "Refreshing…" : "Live"}
        </span>
      </div>
      {saveViewOpen && (
        <form
          className="inline-actions"
          style={{
            padding: "10px 14px",
            marginBottom: 10,
            borderRadius: 10,
            background: "var(--surface-2, rgba(255,255,255,0.03))",
            border: "1px solid var(--border)",
            gap: 10,
            flexWrap: "wrap",
          }}
          onSubmit={async (e) => {
            e.preventDefault();
            if (!viewName.trim()) return;
            const currentFilters = Object.fromEntries(
              [...params.entries()].filter(
                ([k, v]) => !["record", "page"].includes(k) && !!v,
              ),
            );
            setViewBusy(true);
            try {
              await post("/api/v1/saved-views", {
                module: module.key,
                name: viewName.trim(),
                filters: currentFilters,
                isDefault: viewDefault,
              });
              toast(`View "${viewName.trim()}" saved.`);
              setViewName("");
              setViewDefault(false);
              setSaveViewOpen(false);
              await qc.invalidateQueries({
                queryKey: ["saved-views", module.key],
              });
            } catch (err) {
              toast((err as Error).message, true);
            } finally {
              setViewBusy(false);
            }
          }}
        >
          <Input
            aria-label="Saved view name"
            placeholder="View name (e.g. My Jakarta Prospects)"
            value={viewName}
            style={{ minWidth: 220, flex: 1 }}
            onChange={(e) => setViewName(e.target.value)}
          />
          <label
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              fontSize: 13,
              cursor: "pointer",
            }}
          >
            <input
              type="checkbox"
              checked={viewDefault}
              onChange={(e) => setViewDefault(e.target.checked)}
            />
            Default on open
          </label>
          <Button type="submit" busy={viewBusy} disabled={!viewName.trim()}>
            Save
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => setSaveViewOpen(false)}
          >
            Cancel
          </Button>
        </form>
      )}
      <AdvancedFilters
        values={params}
        module={module.key}
        onApply={(patch) =>
          setParams((p) => {
            for (const [k, v] of Object.entries(patch))
              v ? p.set(k, v) : p.delete(k);
            p.delete("page");
            return p;
          })
        }
      />
      <section className="table-panel">
        <div className="table-toolbar">
          <div className="search-field">
            <Search size={17} />
            <Input
              aria-label={`Search ${module.label}`}
              placeholder="Search company, project, or code…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <kbd>/</kbd>
          </div>
          <div className="table-tools">
            <Select
              aria-label="Filter by status"
              value={status}
              onChange={(e) => filter("status", e.target.value)}
            >
              <option value="">All statuses</option>
              {[
                ...(module.key === "potential"
                  ? catalog.data?.stages || module.statuses
                  : module.statuses),
                module.key === "receivables"
                  ? "Legacy Opening"
                  : module.key === "deals"
                    ? "Legacy Deal"
                    : "Legacy Review",
              ].map((s: string) => (
                <option key={s}>{s}</option>
              ))}
            </Select>
            {module.key === "leads" && (
              <Select
                aria-label="Filter by lead source"
                value={params.get("source") || ""}
                onChange={(e) => filter("source", e.target.value)}
              >
                <option value="">All sources</option>
                {(catalog.data?.sources || []).map((src: string) => (
                  <option key={src} value={src}>
                    {src}
                  </option>
                ))}
              </Select>
            )}
            {module.key === "outbound" && (
              <Select
                aria-label="Filter by contact status"
                value={params.get("contactStatus") || ""}
                onChange={(e) => filter("contactStatus", e.target.value)}
              >
                <option value="">All contact statuses</option>
                {CONTACT_STATUSES.map((cs) => (
                  <option key={cs} value={cs}>
                    {cs}
                  </option>
                ))}
              </Select>
            )}
            {module.key === "documents" && (
              <>
                <Select
                  aria-label="Filter by document type"
                  value={params.get("documentType") || ""}
                  onChange={(e) => filter("documentType", e.target.value)}
                >
                  <option value="">All document types</option>
                  {DOCUMENT_TYPES.map((dt) => (
                    <option key={dt} value={dt}>
                      {dt}
                    </option>
                  ))}
                </Select>
                <Select
                  aria-label="Filter by SLA status"
                  value={params.get("docSla") || ""}
                  onChange={(e) => filter("docSla", e.target.value)}
                >
                  <option value="">All SLA statuses</option>
                  <option value="Hijau">Green (Completed)</option>
                  <option value="Normal">Normal (Within SLA)</option>
                  <option value="Merah">Red (Overdue SLA)</option>
                </Select>
              </>
            )}
            {module.key === "receivables" && (
              <>
                <Select
                  aria-label="Filter by payment lag"
                  value={params.get("lagStatus") || ""}
                  onChange={(e) => filter("lagStatus", e.target.value)}
                >
                  <option value="">All lag statuses</option>
                  {RECEIVABLE_LAG_STATUSES.map((ls) => (
                    <option key={ls} value={ls}>
                      {ls === "Telat" ? "Late (Telat)" : ls}
                    </option>
                  ))}
                </Select>
                <Select
                  aria-label="Filter by payment month"
                  value={params.get("paymentMonth") || ""}
                  onChange={(e) => filter("paymentMonth", e.target.value)}
                >
                  <option value="">All months</option>
                  {RECEIVABLE_MONTHS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </Select>
              </>
            )}
            {module.key === "potential" && (
              <div className="view-toggle">
                <button
                  className={!board ? "active" : ""}
                  aria-label="Table view"
                  onClick={() => setBoard(false)}
                >
                  <LayoutList size={17} />
                </button>
                <button
                  className={board ? "active" : ""}
                  aria-label="Board view"
                  onClick={() => setBoard(true)}
                >
                  <Kanban size={17} />
                </button>
              </div>
            )}
            {writable && <ImportButton module={module.key} />}
            <Button
              variant="secondary"
              busy={exporting}
              onClick={exportRecords}
            >
              <Download size={15} />
              <span className="desktop-label">Export Excel</span>
            </Button>
          </div>
        </div>
        {query.isPending ? (
          <Skeleton />
        ) : query.error ? (
          <ErrorPanel error={query.error} retry={() => query.refetch()} />
        ) : items.length === 0 ? (
          <EmptyState
            title={search || status ? "No matching records" : "No records yet"}
            description={
              search || status
                ? "Try a different keyword or clear filters."
                : undefined
            }
            action={
              search || status ? (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setSearch("");
                    filter("status", "");
                  }}
                >
                  Reset filters
                </Button>
              ) : writable ? (
                <Button onClick={primary}>
                  <Plus size={16} />
                  {module.primary}
                </Button>
              ) : undefined
            }
          />
        ) : board ? (
          <PipelineBoard filters={params} onOpen={open} />
        ) : (
          <>
            {module.key === "receivables" &&
              items.length > 0 &&
              (() => {
                const summary = items.reduce(
                  (acc, r) => {
                    const m = evaluateReceivableMetrics(r);
                    acc.totalProject += m.amount;
                    acc.totalTax += m.taxAmount;
                    acc.totalKurangBayar += m.kurangBayar;
                    if (m.lagStatus === "Telat") acc.telatCount += 1;
                    return acc;
                  },
                  {
                    totalProject: 0,
                    totalTax: 0,
                    totalKurangBayar: 0,
                    telatCount: 0,
                  },
                );
                return (
                  <div
                    className="receivables-summary-strip"
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      gap: 12,
                      padding: "10px 14px",
                      marginBottom: 10,
                      borderRadius: 10,
                      background: "var(--surface-2, rgba(255,255,255,0.03))",
                      border: "1px solid var(--border)",
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                  >
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 20 }}>
                      <div>
                        <small className="muted">Total Project Value</small>
                        <div style={{ fontWeight: 600 }}>
                          {money(summary.totalProject)}
                        </div>
                      </div>
                      <div>
                        <small className="muted">Total Tax (PPh)</small>
                        <div style={{ fontWeight: 600 }}>
                          {money(summary.totalTax)}
                        </div>
                      </div>
                      <div>
                        <small className="muted">Total Balance Due</small>
                        <div style={{ fontWeight: 700 }}>
                          {money(summary.totalKurangBayar)}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="text-button"
                      onClick={() =>
                        filter(
                          "lagStatus",
                          params.get("lagStatus") === "Telat" ? "" : "Telat",
                        )
                      }
                    >
                      <Badge
                        tone={summary.telatCount > 0 ? "danger" : "success"}
                      >
                        Late: {summary.telatCount}
                      </Badge>
                    </button>
                  </div>
                );
              })()}
            {module.key === "outbound" &&
              writable &&
              selectedIds.length > 0 && (
                <div
                  className="bulk-action-bar"
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    gap: 10,
                    padding: "10px 14px",
                    marginBottom: 10,
                    borderRadius: 10,
                    background: "var(--surface-2, rgba(255,255,255,0.04))",
                    border: "1px solid var(--border)",
                  }}
                >
                  <Badge tone="info">{selectedIds.length} selected</Badge>
                  <Select
                    aria-label="Bulk update stage"
                    value={bulkStage}
                    onChange={(e) => setBulkStage(e.target.value)}
                  >
                    <option value="">Set stage…</option>
                    {OUTBOUND_STAGES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </Select>
                  <Select
                    aria-label="Bulk update contact status"
                    value={bulkContactStatus}
                    onChange={(e) => setBulkContactStatus(e.target.value)}
                  >
                    <option value="">Set contact status…</option>
                    {CONTACT_STATUSES.map((cs) => (
                      <option key={cs} value={cs}>
                        {cs}
                      </option>
                    ))}
                  </Select>
                  <Button
                    variant="secondary"
                    busy={bulkBusy}
                    disabled={!bulkStage && !bulkContactStatus}
                    onClick={async () => {
                      setBulkBusy(true);
                      try {
                        const res = await post("/api/v1/outbound/bulk", {
                          ids: selectedIds,
                          action: "update",
                          ...(bulkStage ? { status: bulkStage } : {}),
                          ...(bulkContactStatus
                            ? { contactStatus: bulkContactStatus }
                            : {}),
                        });
                        toast(`${res.processed} prospects updated.`);
                        setSelectedIds([]);
                        setBulkStage("");
                        setBulkContactStatus("");
                        await qc.invalidateQueries();
                      } catch (e) {
                        toast((e as Error).message, true);
                      } finally {
                        setBulkBusy(false);
                      }
                    }}
                  >
                    Apply
                  </Button>
                  {canWriteModule(user.role, "leads") && (
                    <Button
                      busy={bulkBusy}
                      onClick={async () => {
                        setBulkBusy(true);
                        try {
                          const res = await post("/api/v1/outbound/bulk", {
                            ids: selectedIds,
                            action: "promote",
                          });
                          toast(
                            `${res.processed} moved to All Leads${res.skipped ? ` (${res.skipped} already linked)` : ""}.`,
                          );
                          setSelectedIds([]);
                          await qc.invalidateQueries();
                        } catch (e) {
                          toast((e as Error).message, true);
                        } finally {
                          setBulkBusy(false);
                        }
                      }}
                    >
                      Move to All Leads
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    disabled={bulkBusy}
                    onClick={() => setSelectedIds([])}
                  >
                    Clear selection
                  </Button>
                </div>
              )}
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    {module.key === "outbound" && writable && (
                      <th style={{ width: 36 }}>
                        <input
                          type="checkbox"
                          aria-label="Select all on this page"
                          checked={
                            items.length > 0 &&
                            items.every((item) => selectedIds.includes(item.id))
                          }
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedIds((prev) => [
                                ...new Set([...prev, ...items.map((i) => i.id)]),
                              ]);
                            } else {
                              const pageIds = new Set(items.map((i) => i.id));
                              setSelectedIds((prev) =>
                                prev.filter((id) => !pageIds.has(id)),
                              );
                            }
                          }}
                        />
                      </th>
                    )}
                    <th>
                      {["documents", "tracking", "receivables"].includes(
                        module.key,
                      )
                        ? "Subject / Company"
                        : "Company / Project"}
                    </th>
                    <th>
                      <button
                        className="sort-heading"
                        onClick={() =>
                          setParams((p) => {
                            p.set("sort", "status");
                            p.set(
                              "direction",
                              p.get("direction") === "asc" ? "desc" : "asc",
                            );
                            p.delete("page");
                            return p;
                          })
                        }
                      >
                        Status ↕
                      </button>
                      {module.key === "potential" && (
                        <>
                          {" · "}
                          <button
                            className="sort-heading"
                            onClick={() =>
                              setParams((p) => {
                                p.set("sort", "rotten");
                                p.set(
                                  "direction",
                                  p.get("sort") === "rotten" &&
                                    p.get("direction") === "desc"
                                    ? "asc"
                                    : "desc",
                                );
                                p.delete("page");
                                return p;
                              })
                            }
                          >
                            Rotten ↕
                          </button>
                        </>
                      )}
                    </th>
                    {["potential", "deals", "receivables"].includes(
                      module.key,
                    ) && (
                      <th className="numeric">
                        {module.key === "receivables"
                          ? "Balance Due"
                          : "Value / Budget"}
                      </th>
                    )}
                    {module.key === "leads" && (
                      <>
                        <th>Primary Contact</th>
                        <th>Industry / Scale</th>
                        <th>Source</th>
                      </>
                    )}
                    {module.key === "outbound" && (
                      <>
                        <th>Primary Contact</th>
                        <th>Contact Status</th>
                      </>
                    )}
                    {module.key === "documents" && (
                      <>
                        <th>Document / Request Type</th>
                        <th>Requested / Sent</th>
                      </>
                    )}
                    <th className="responsive-secondary">Owner</th>
                    <th className="responsive-secondary">Entered / Week</th>
                    {module.key !== "leads" && (
                      <th className="responsive-secondary">
                        {module.key === "deals" ? "Deal Date" : "Follow-up"}
                      </th>
                    )}
                    <th>
                      <span className="sr-only">Open</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((r) => (
                    <tr key={r.id} onClick={() => open(r)}>
                      {module.key === "outbound" && writable && (
                        <td
                          onClick={(e) => e.stopPropagation()}
                          style={{ width: 36 }}
                        >
                          <input
                            type="checkbox"
                            aria-label={`Select ${r.company}`}
                            checked={selectedIds.includes(r.id)}
                            onChange={(e) => {
                              setSelectedIds((prev) =>
                                e.target.checked
                                  ? [...prev, r.id]
                                  : prev.filter((id) => id !== r.id),
                              );
                            }}
                          />
                        </td>
                      )}
                      <td>
                        <button
                          className="record-title"
                          onClick={(e) => {
                            e.stopPropagation();
                            open(r);
                          }}
                        >
                          <span className="company-avatar">
                            {r.company.slice(0, 1).toUpperCase()}
                          </span>
                          <span>
                            <strong>
                              {["leads", "outbound"].includes(r.type)
                                ? r.company
                                : r.title}
                            </strong>
                            <small>
                              {r.code}
                              {r.title !== r.company ? " · " + r.company : ""}
                              {r.type === "leads" && r.data.city
                                ? ` · ${String(r.data.city)}`
                                : ""}
                              {r.type === "outbound" && r.data.city
                                ? ` · ${String(r.data.city)}`
                                : ""}
                              {r.type === "outbound" && r.data.campaign
                                ? ` · ${String(r.data.campaign)}`
                                : ""}
                              {r.type === "outbound" && r.lead_id
                                ? " · In All Leads"
                                : ""}
                              {r.type === "receivables" && r.data.plantingId
                                ? ` · ID: ${String(r.data.plantingId)}`
                                : ""}
                              {r.type === "receivables" &&
                              (r.data.paymentTerm || r.data.receivableLabel)
                                ? ` · ${[r.data.paymentTerm, r.data.receivableLabel].filter(Boolean).join(" / ")}`
                                : ""}
                            </small>
                          </span>
                        </button>
                      </td>
                      <td>
                        <StatusBadge status={r.status} />
                        {r.type === "leads" &&
                          canAdmin(user.role) &&
                          (r.data.duplicateReview as any)?.status ===
                            "pending" && (
                            <small className="cell-subtext">
                              <Badge
                                tone="warning"
                                data-tooltip={`Flagged duplicate: ${((r.data.duplicateReview as any)?.matches || []).map((m: any) => `${m.code} ${m.company}`).join(", ")}`}
                              >
                                Duplicate · Check
                              </Badge>
                            </small>
                          )}
                        {r.type === "potential" && r.outcome === "open" && (
                          <small className="cell-subtext">
                            {String(r.data.temperature || "Cold")} ·{" "}
                            <OpportunityHealth record={r} compact /> ·{" "}
                            <SlaBadge r={r} />
                          </small>
                        )}
                        {r.type === "potential" && r.outcome !== "open" && (
                          <small className="cell-subtext">
                            <StatusBadge status={r.outcome} />
                          </small>
                        )}
                        {r.type === "documents" &&
                          (() => {
                            const sla = evaluateDocumentSla(r);
                            return (
                              <small className="cell-subtext">
                                <Badge
                                  tone={
                                    sla.slaStatus === "Hijau"
                                      ? "success"
                                      : sla.slaStatus === "Merah"
                                        ? "danger"
                                        : "info"
                                  }
                                >
                                  {sla.slaStatus === "Hijau"
                                    ? "Completed"
                                    : sla.slaStatus === "Merah"
                                      ? "Overdue"
                                      : "On SLA"}
                                </Badge>{" "}
                                · {sla.workingDays}/{sla.slaDays}d
                              </small>
                            );
                          })()}
                        {r.type === "receivables" &&
                          (() => {
                            const m = evaluateReceivableMetrics(r);
                            return (
                              <small className="cell-subtext">
                                <Badge
                                  tone={
                                    m.lagStatus === "On-Time"
                                      ? "success"
                                      : m.lagStatus === "Telat"
                                        ? "danger"
                                        : "info"
                                  }
                                >
                                  {m.lagStatus === "Telat"
                                    ? "Late"
                                    : m.lagStatus}
                                </Badge>
                                {m.agingDays > 0
                                  ? ` · ${m.agingDays}d aging`
                                  : ""}
                              </small>
                            );
                          })()}
                      </td>
                      {["potential", "deals", "receivables"].includes(
                        module.key,
                      ) && (
                        <td className="numeric money-cell">
                          {r.type === "receivables" ? (
                            (() => {
                              const m = evaluateReceivableMetrics(r);
                              return (
                                <>
                                  <strong>{money(m.kurangBayar)}</strong>
                                  <small className="cell-subtext">
                                    Total {money(m.amount)}
                                    {m.taxAmount > 0
                                      ? ` · Tax ${money(m.taxAmount)}`
                                      : ""}
                                  </small>
                                </>
                              );
                            })()
                          ) : (
                            money(r.amount)
                          )}
                        </td>
                      )}
                      {r.type === "leads" && (
                        <>
                          <td>
                            <strong>
                              {String(r.data.contact || "No PIC")}
                            </strong>
                            <small className="cell-subtext">
                              {[
                                r.data.jobTitle,
                                r.data.phone || r.data.email,
                              ]
                                .filter(Boolean)
                                .join(" · ") || "—"}
                            </small>
                          </td>
                          <td>
                            {String(r.data.industry || "—")}
                            <small className="cell-subtext">
                              {String(r.data.scale || "")}
                            </small>
                          </td>
                          <td>
                            {String(r.data.source || "—")}
                            <small className="cell-subtext">
                              {String(r.data.direction || "")}
                            </small>
                          </td>
                        </>
                      )}
                      {r.type === "outbound" && (
                        <>
                          <td>
                            <strong>
                              {String(r.data.contact || "No PIC")}
                            </strong>
                            <small className="cell-subtext">
                              {[
                                r.data.jobTitle,
                                r.data.phone || r.data.email,
                              ]
                                .filter(Boolean)
                                .join(" · ") || "—"}
                            </small>
                          </td>
                          <td>
                            <Badge>
                              {String(
                                r.data.contactStatus || "Not contacted yet",
                              )}
                            </Badge>
                          </td>
                        </>
                      )}
                      {r.type === "documents" && (
                        <>
                          <td>
                            <strong>
                              {String(r.data.documentType || "—")}
                            </strong>
                            <small className="cell-subtext clamp">
                              {String(r.data.requestType || "—")}
                            </small>
                          </td>
                          <td>
                            <span>
                              Req:{" "}
                              {date(String(r.data.requestedOn || r.entered_at))}
                            </span>
                            <small className="cell-subtext">
                              {r.data.sentOn
                                ? `Sent: ${date(String(r.data.sentOn))}`
                                : "Pending"}
                            </small>
                          </td>
                        </>
                      )}
                      <td className="responsive-secondary">
                        <span className="owner-cell">
                          <Avatar name={r.owner_name} small />
                          {r.owner_name}
                        </span>
                      </td>
                      <td className="responsive-secondary">
                        {date(r.entered_at)}
                        <small className="cell-subtext">
                          {r.type === "receivables" && r.data.paymentMonth
                            ? `Month: ${String(r.data.paymentMonth)}`
                            : `${r.entered_week_year}-${r.entered_week}`}
                        </small>
                      </td>
                      {module.key !== "leads" && (
                        <td className="responsive-secondary">
                          <span className="date-cell">
                            {date(
                              module.key === "deals"
                                ? r.data.dealOn
                                : r.due_on,
                            )}
                          </span>
                          <small className="cell-subtext clamp">
                            {r.type === "receivables"
                              ? `${evaluateReceivableMetrics(r).agingActionQuality}${r.data.nextAction ? ` · ${String(r.data.nextAction)}` : ""}`
                              : String(r.data.nextAction || "No follow-up set")}
                          </small>
                        </td>
                      )}
                      <td
                        onClick={
                          ["leads", "outbound", "potential"].includes(r.type)
                            ? (e) => e.stopPropagation()
                            : undefined
                        }
                      >
                        {r.type === "leads" ? (
                          <div
                            className="inline-actions"
                            style={{
                              justifyContent: "flex-end",
                              gap: 6,
                              flexWrap: "nowrap",
                            }}
                          >
                            {Boolean(r.data.phone) && (
                              <button
                                type="button"
                                className="shortcut-icon"
                                aria-label="Chat on WhatsApp"
                                data-tooltip="Chat on WhatsApp"
                                data-tooltip-align="right"
                                onClick={() => {
                                  const digits = String(r.data.phone).replace(
                                    /\D/g,
                                    "",
                                  );
                                  window.open(
                                    `https://wa.me/${digits}`,
                                    "_blank",
                                    "noopener,noreferrer",
                                  );
                                }}
                              >
                                <WhatsAppIcon size={16} />
                              </button>
                            )}
                            {Boolean(r.data.email) && (
                              <button
                                type="button"
                                className="shortcut-icon"
                                aria-label="Send Email"
                                data-tooltip={`Email: ${String(r.data.email)}`}
                                data-tooltip-align="right"
                                onClick={() => {
                                  window.location.href = `mailto:${String(r.data.email).trim()}`;
                                }}
                              >
                                <Mail size={15} />
                              </button>
                            )}
                            {Boolean(r.data.website || r.data.linkedin) && (() => {
                              const rawUrl = String(
                                r.data.website || r.data.linkedin,
                              ).trim();
                              const isLi = /linkedin\.com/i.test(rawUrl);
                              const url = /^https?:\/\//i.test(rawUrl)
                                ? rawUrl
                                : `https://${rawUrl}`;
                              return (
                                <button
                                  type="button"
                                  className="shortcut-icon"
                                  aria-label={isLi ? "Open LinkedIn" : "Open Website"}
                                  data-tooltip={isLi ? "Open LinkedIn" : "Open Website"}
                                  data-tooltip-align="right"
                                  onClick={() => {
                                    window.open(
                                      url,
                                      "_blank",
                                      "noopener,noreferrer",
                                    );
                                  }}
                                >
                                  {isLi ? (
                                    <LinkedInIcon size={16} />
                                  ) : (
                                    <Globe size={15} />
                                  )}
                                </button>
                              );
                            })()}
                            {canWriteModule(user.role, "potential") && (
                              <button
                                type="button"
                                className="button secondary small"
                                style={{ padding: "4px 8px", fontSize: 11 }}
                                data-tooltip="Create Potential"
                                data-tooltip-align="right"
                                onClick={() => setQuickPotentialLead(r)}
                              >
                                + Potential
                              </button>
                            )}
                            <button
                              type="button"
                              className="icon-button"
                              aria-label="Open details"
                              data-tooltip="Open details"
                              data-tooltip-align="right"
                              onClick={() => open(r)}
                            >
                              <ArrowUpRight size={15} className="muted" />
                            </button>
                          </div>
                        ) : r.type === "outbound" ? (
                          <div
                            className="inline-actions"
                            style={{
                              justifyContent: "flex-end",
                              gap: 6,
                              flexWrap: "nowrap",
                            }}
                          >
                            {Boolean(r.data.phone) && (
                              <button
                                type="button"
                                className="shortcut-icon"
                                aria-label="Chat on WhatsApp"
                                data-tooltip="Chat on WhatsApp"
                                data-tooltip-align="right"
                                onClick={() => {
                                  const digits = String(r.data.phone).replace(
                                    /\D/g,
                                    "",
                                  );
                                  window.open(
                                    `https://wa.me/${digits}`,
                                    "_blank",
                                    "noopener,noreferrer",
                                  );
                                }}
                              >
                                <WhatsAppIcon size={16} />
                              </button>
                            )}
                            {Boolean(r.data.email) && (
                              <button
                                type="button"
                                className="shortcut-icon"
                                aria-label="Send Email"
                                data-tooltip={`Email: ${String(r.data.email)}`}
                                data-tooltip-align="right"
                                onClick={() => {
                                  window.location.href = `mailto:${String(r.data.email).trim()}`;
                                }}
                              >
                                <Mail size={15} />
                              </button>
                            )}
                            {Boolean(r.data.linkedin) && (
                              <button
                                type="button"
                                className="shortcut-icon"
                                aria-label="Open LinkedIn"
                                data-tooltip="Open LinkedIn"
                                data-tooltip-align="right"
                                onClick={() => {
                                  const raw = String(r.data.linkedin).trim();
                                  const url = /^https?:\/\//i.test(raw)
                                    ? raw
                                    : `https://${raw}`;
                                  window.open(
                                    url,
                                    "_blank",
                                    "noopener,noreferrer",
                                  );
                                }}
                              >
                                <LinkedInIcon size={16} />
                              </button>
                            )}
                            {writable &&
                              r.lead_id &&
                              canWriteModule(user.role, "potential") && (
                                <button
                                  type="button"
                                  className="button secondary small"
                                  style={{ padding: "4px 8px", fontSize: 11 }}
                                  data-tooltip="Create Potential"
                                  data-tooltip-align="right"
                                  onClick={() => setQuickPotentialLead(r)}
                                >
                                  + Potential
                                </button>
                              )}
                            {writable &&
                              !r.lead_id &&
                              canWriteModule(user.role, "leads") && (
                                <button
                                  type="button"
                                  className="button secondary small"
                                  style={{ padding: "4px 8px", fontSize: 11 }}
                                  data-tooltip="Move to All Leads"
                                  data-tooltip-align="right"
                                  onClick={async () => {
                                    try {
                                      const res = await post(
                                        "/api/v1/outbound/bulk",
                                        { ids: [r.id], action: "promote" },
                                      );
                                      toast(
                                        res.processed > 0
                                          ? `${r.company} moved to All Leads.`
                                          : "Prospect already linked or archived.",
                                      );
                                      await qc.invalidateQueries();
                                    } catch (err) {
                                      toast((err as Error).message, true);
                                    }
                                  }}
                                >
                                  → Leads
                                </button>
                              )}
                            <button
                              type="button"
                              className="icon-button"
                              aria-label="Open details"
                              data-tooltip="Open details"
                              data-tooltip-align="right"
                              onClick={() => open(r)}
                            >
                              <ArrowUpRight size={15} className="muted" />
                            </button>
                          </div>
                        ) : r.type === "potential" ? (
                          <div
                            className="inline-actions"
                            style={{
                              justifyContent: "flex-end",
                              gap: 6,
                              flexWrap: "nowrap",
                            }}
                          >
                            {Boolean(r.data.phone) && (
                              <button
                                type="button"
                                className="shortcut-icon"
                                aria-label="Chat on WhatsApp"
                                data-tooltip="Chat on WhatsApp"
                                data-tooltip-align="right"
                                onClick={() => {
                                  const digits = String(r.data.phone).replace(
                                    /\D/g,
                                    "",
                                  );
                                  window.open(
                                    `https://wa.me/${digits}`,
                                    "_blank",
                                    "noopener,noreferrer",
                                  );
                                }}
                              >
                                <WhatsAppIcon size={16} />
                              </button>
                            )}
                            {Boolean(r.data.email) && (
                              <button
                                type="button"
                                className="shortcut-icon"
                                aria-label="Send Email"
                                data-tooltip={`Email: ${String(r.data.email)}`}
                                data-tooltip-align="right"
                                onClick={() => {
                                  window.location.href = `mailto:${String(r.data.email).trim()}`;
                                }}
                              >
                                <Mail size={15} />
                              </button>
                            )}
                            <button
                              type="button"
                              className="icon-button"
                              aria-label="Open details"
                              data-tooltip="Open details"
                              data-tooltip-align="right"
                              onClick={() => open(r)}
                            >
                              <ArrowUpRight size={15} className="muted" />
                            </button>
                          </div>
                        ) : (
                          <ArrowUpRight size={16} className="muted" />
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mobile-record-list">
              {items.map((r) => (
                <button key={r.id} onClick={() => open(r)}>
                  <div>
                    <strong>{r.company}</strong>
                    <StatusBadge status={r.status} />
                  </div>
                  <span>
                    {r.type === "leads"
                      ? [r.data.contact, r.data.phone || r.data.email]
                          .filter(Boolean)
                          .join(" · ") || r.title
                      : r.title}
                  </span>
                  <small>
                    {r.code} · {r.owner_name}
                    {r.type !== "leads" ? ` · ${date(r.due_on)}` : ""}
                  </small>
                </button>
              ))}
            </div>
          </>
        )}
        <div className="table-footer">
          <span>
            {total
              ? `${(page - 1) * (query.data?.limit || 50) + 1}–${Math.min(page * (query.data?.limit || 50), total)} of ${total}`
              : "0 records"}
          </span>
          <div>
            <button
              className="icon-button"
              aria-label="Previous page"
              disabled={page <= 1}
              onClick={() => filter("page", String(page - 1))}
            >
              <ChevronLeft size={17} />
            </button>
            <span>Page {page}</span>
            <button
              className="icon-button"
              aria-label="Next page"
              disabled={page * (query.data?.limit || 50) >= total}
              onClick={() =>
                setParams((p) => {
                  p.set("page", String(page + 1));
                  return p;
                })
              }
            >
              <ChevronRight size={17} />
            </button>
          </div>
        </div>
      </section>
      {form && (
        <RecordForm
          key={`new-${module.key}`}
          module={module}
          onClose={() => setForm(false)}
        />
      )}
      {quickPotentialLead && (
        <RecordForm
          key={`quick-potential-${quickPotentialLead.id}`}
          module={getModule("potential")!}
          defaults={buildPotentialDefaults(quickPotentialLead)}
          onClose={() => setQuickPotentialLead(null)}
        />
      )}
    </div>
  );
}
function BantQuickPanel({
  record: r,
  writable,
  onOpenFullEdit,
}: {
  record: RecordItem;
  writable: boolean;
  onOpenFullEdit: () => void;
}) {
  const refresh = useRefresh(),
    toast = useToast();
  const [editingInline, setEditingInline] = useState(false),
    [values, setValues] = useState({
      amount: r.amount || "",
      authority: String(r.data.authority || ""),
      needs: String(r.data.needs || ""),
      timeline: String(r.data.timeline || ""),
    }),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<unknown>();

  useEffect(() => {
    setValues({
      amount: r.amount || "",
      authority: String(r.data.authority || ""),
      needs: String(r.data.needs || ""),
      timeline: String(r.data.timeline || ""),
    });
  }, [r.version, r.amount, r.data]);

  const missing = missingBant({ amount: values.amount, data: values });

  async function saveInline(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      await api(`/api/v1/record/${r.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          version: r.version,
          amount: values.amount || null,
          authority: values.authority,
          needs: values.needs,
          timeline: values.timeline,
        }),
      });
      await refresh();
      toast("BANT saved.");
      setEditingInline(false);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="workspace-section">
      <div className="section-heading">
        <div>
          <h3>BANT</h3>
          <p className="muted small">
            {missing.length === 0
              ? "Complete — ready for Warm / Hot / Deal."
              : `Missing: ${missing.join(", ")}`}
          </p>
        </div>
        {writable && (
          <div className="inline-actions">
            {!editingInline && (
              <Button
                variant="secondary"
                onClick={() => setEditingInline(true)}
              >
                <Pencil size={14} /> Edit inline
              </Button>
            )}
            <Button onClick={onOpenFullEdit}>Edit BANT</Button>
          </div>
        )}
      </div>
      <div className="bant-checks">
        {["Budget", "Authority", "Needs", "Timeline"].map((label) => (
          <Badge
            key={label}
            tone={missing.includes(label) ? "warning" : "success"}
          >
            {missing.includes(label) ? "○" : "✓"} {label}
          </Badge>
        ))}
      </div>
      {editingInline && writable ? (
        <form
          noValidate
          className="bant-inline-form workspace-item"
          onSubmit={saveInline}
        >
          <FormError error={error} />
          <div className="form-grid">
            <label>
              Estimated Budget (Rp)
              <Input
                aria-label="Estimated Budget (Rp)"
                inputMode="decimal"
                value={values.amount}
                onChange={(e) =>
                  setValues((v) => ({ ...v, amount: e.target.value }))
                }
              />
            </label>
            <label>
              Authority (Decision Maker)
              <Input
                aria-label="Authority (Decision Maker)"
                placeholder="Name and role"
                value={values.authority}
                onChange={(e) =>
                  setValues((v) => ({ ...v, authority: e.target.value }))
                }
              />
            </label>
            <label className="field full">
              Client Needs
              <textarea
                aria-label="Client Needs"
                rows={3}
                placeholder="Program scope, target location, or CSR goals…"
                value={values.needs}
                onChange={(e) =>
                  setValues((v) => ({ ...v, needs: e.target.value }))
                }
              />
            </label>
            <label className="field full">
              Project Timeline
              <Input
                aria-label="Project Timeline"
                placeholder="e.g. Q4 2026 / December 2026"
                value={values.timeline}
                onChange={(e) =>
                  setValues((v) => ({ ...v, timeline: e.target.value }))
                }
              />
            </label>
          </div>
          <div className="inline-actions" style={{ marginTop: 14 }}>
            <Button busy={busy} type="submit">
              <Check size={15} /> Save BANT
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={() => setEditingInline(false)}
            >
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <dl className="record-data bant-cards">
          {[
            ["Budget", r.amount ? money(r.amount) : "", "Estimated budget"],
            [
              "Authority",
              r.data.authority,
              "Decision maker / signatory",
            ],
            ["Needs", r.data.needs, "Program scope & requirements"],
            ["Timeline", r.data.timeline, "Target implementation date"],
          ].map(([label, value, hint]) => {
            const filled = Boolean(value && String(value).trim() !== "" && value !== "—");
            return (
              <div
                key={String(label)}
                className={`bant-card ${!filled ? "empty" : ""} ${writable ? "clickable" : ""}`}
                onClick={() => {
                  if (writable) setEditingInline(true);
                }}
              >
                <dt>
                  <span>{String(label)}</span>
                  <Badge tone={filled ? "success" : "warning"}>
                    {filled ? "Filled" : "Missing"}
                  </Badge>
                </dt>
                <dd>{filled ? String(value) : String(hint)}</dd>
              </div>
            );
          })}
        </dl>
      )}
    </section>
  );
}
export function GlobalRecordDrawer() {
  const [params, setParams] = useSearchParams();
  const id = params.get("record");
  if (!id) return null;
  return (
    <RecordDrawer
      id={id}
      onClose={() =>
        setParams((p) => {
          p.delete("record");
          return p;
        })
      }
    />
  );
}
export function RecordDrawer({
  id,
  onClose,
}: {
  id: string;
  onClose: () => void;
}) {
  const detail = useQuery({
      queryKey: ["record", id],
      refetchInterval: 60_000,
      queryFn: () => api(`/api/v1/record/${id}`),
    }),
    { user } = useAuth(),
    refresh = useRefresh(),
    toast = useToast(),
    navigate = useNavigate();
  const [projectBusy, setProjectBusy] = useState(false);
  const [tab, setTab] = useState("overview"),
    [operation, setOperation] = useState<
      "edit" | "handover" | "archive" | "restore" | "void" | null
    >(null),
    [editTab, setEditTab] = useState("identity"),
    [editing, setEditing] = useState(false),
    [creating, setCreating] = useState<ModuleKey | null>(null),
    [action, setAction] = useState<{ type: string; target?: ModuleKey } | null>(
      null,
    ),
    [routeModal, setRouteModal] = useState(false),
    [busy, setBusy] = useState(false);
  const r = detail.data?.record as RecordItem | undefined,
    module = r ? getModule(r.type)! : null,
    writable =
      !!r && !r.archived_at && !!user && canWriteModule(user.role, r.type);
  async function issue() {
    if (!r) return;
    setBusy(true);
    try {
      await command(`/api/v1/record/${r.id}/issue`);
      refresh();
      toast("Invoice issued.");
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  }
  async function openWhatsappAndLog() {
    if (!r || !r.data.phone) return;
    const digits = String(r.data.phone).replace(/\D/g, "");
    const pic = String(r.data.contact || "").trim();
    const greeting = `Hello${pic ? ` ${pic}` : ""}, this is ${user?.name || "the LindungiHutan team"} from LindungiHutan following up on ${r.title || r.company}.`;
    window.open(
      `https://wa.me/${digits}?text=${encodeURIComponent(greeting)}`,
      "_blank",
      "noopener,noreferrer",
    );
    if (writable) {
      try {
        await post(`/api/v1/record/${r.id}/quick-whatsapp`, {});
        await refresh();
        toast("WhatsApp opened & follow-up logged.");
      } catch (e) {
        toast((e as Error).message, true);
      }
    }
  }
  function createdDefaults() {
    return r
      ? {
          title: r.title,
          company: r.company,
          ...(creating === "tracking"
            ? {
                opportunityId: r.id,
                nextAction: String(r.data?.nextAction || ""),
                dueOn: r.due_on ? String(r.due_on).slice(0, 10) : "",
                ownerId: r.owner_id || "",
              }
            : {}),
          ...(creating === "documents" ? { opportunityId: r.id } : {}),
          ...(creating === "receivables"
            ? {
                dealId: r.id,
                ...(r.amount ? { amount: String(r.amount) } : {}),
                ...(r.data?.plantingOn
                  ? { plantingDate: String(r.data.plantingOn).slice(0, 10) }
                  : {}),
              }
            : {}),
          ...(["ideation", "bd", "documents"].includes(creating || "")
            ? { leadId: r.type === "leads" ? r.id : r.lead_id }
            : {}),
        }
      : {};
  }
  const [quickStage, setQuickStage] = useState(false);
  return (
    <>
      <Modal
        drawer
        title={r ? r.code : "Loading…"}
        description={
          r
            ? `${module?.label} · Updated ${date(r.updated_at, true)}`
            : undefined
        }
        onClose={onClose}
      >
        {detail.isPending ? (
          <Skeleton rows={5} />
        ) : detail.error ? (
          <ErrorPanel error={detail.error} retry={() => detail.refetch()} />
        ) : (
          r && (
            <div className="detail-popup-body">
              <div className="detail-popup-top">
                <div className="record-hero">
                  <div className="record-hero-main">
                    <div>
                      <span className="record-company">{r.company}</span>
                      <h2>{r.title}</h2>
                    </div>
                    <div className="inline-actions record-hero-badges">
                      <StatusBadge status={r.status} />
                      {r.type === "potential" && (
                        <>
                          <Badge
                            tone={
                              r.data.temperature === "Hot"
                                ? "danger"
                                : r.data.temperature === "Warm"
                                  ? "warning"
                                  : ""
                            }
                          >
                            {String(r.data.temperature || "Cold")}
                          </Badge>
                          {r.health && (
                            <Badge
                              tone={
                                r.health.rotten
                                  ? "danger"
                                  : r.health.stagnant
                                    ? "warning"
                                    : ""
                              }
                            >
                              Rotten {r.health.rotten_days}d
                            </Badge>
                          )}
                        </>
                      )}
                      {r.outcome !== "open" && (
                        <StatusBadge status={r.outcome} />
                      )}
                      <span className="record-owner">
                        <Avatar name={r.owner_name} small />
                        {r.owner_name}
                      </span>
                    </div>
                  </div>
                </div>
                <fieldset
                  className="detail-actions"
                  disabled={projectBusy}
                  aria-busy={projectBusy}
                >
                  {writable &&
                    ["deals", "deal-admin", "receivables"].includes(r.type) && (
                      <Button
                        variant="secondary"
                        onClick={() => setOperation("edit")}
                      >
                        <Pencil size={14} />
                        Edit details
                      </Button>
                    )}
                  {writable &&
                    module!.fields.length > 0 &&
                    !["receivables"].includes(r.type) &&
                    (r.type !== "potential" || r.outcome === "open") && (
                      <Button
                        variant="secondary"
                        onClick={() => setEditing(true)}
                      >
                        <Pencil size={14} /> Edit
                      </Button>
                    )}
                  {writable && r.type === "outbound" && !r.lead_id && (
                    <Button
                      onClick={() =>
                        setAction({ type: "promote", target: "leads" })
                      }
                    >
                      Move to All Leads <ArrowRight size={14} />
                    </Button>
                  )}
                  {writable && r.type === "leads" && (
                    <>
                      <Button
                        variant="secondary"
                        onClick={() => setRouteModal(true)}
                      >
                        Route Lead <ArrowRight size={14} />
                      </Button>
                      <Button
                        onClick={() =>
                          setAction({ type: "promote", target: "potential" })
                        }
                      >
                        Create Potential <ArrowRight size={14} />
                      </Button>
                      <Button
                        variant="secondary"
                        onClick={() =>
                          setAction({ type: "promote", target: "ideation" })
                        }
                      >
                        Ideation
                      </Button>
                      <Button
                        variant="secondary"
                        onClick={() =>
                          setAction({ type: "promote", target: "bd" })
                        }
                      >
                        BD
                      </Button>
                    </>
                  )}
                  {writable && ["ideation", "bd"].includes(r.type) && (
                    <Button
                      onClick={() =>
                        setAction({ type: "promote", target: "potential" })
                      }
                    >
                      Convert to Potential <ArrowRight size={14} />
                    </Button>
                  )}
                  {writable &&
                    (r.type === "outbound" ||
                      (r.type === "potential" && r.outcome === "open")) &&
                    Boolean(r.data.phone) && (
                      <Button
                        variant="secondary"
                        onClick={openWhatsappAndLog}
                      >
                        <MessageCircle size={14} />
                        WhatsApp + Log
                      </Button>
                    )}
                  {writable &&
                    r.type === "potential" &&
                    r.outcome === "open" && (
                      <>
                        <Button
                          variant="secondary"
                          onClick={() => setQuickStage(true)}
                        >
                          Change stage
                        </Button>
                        <Button
                          variant="secondary"
                          onClick={() => setCreating("tracking")}
                        >
                          <Plus size={14} /> Activity
                        </Button>
                        <Button
                          variant="secondary"
                          onClick={() => setCreating("documents")}
                        >
                          Request document
                        </Button>
                        {user?.accountType !== "intern" && (
                          <Button
                            variant="secondary"
                            onClick={() => setTab("handover")}
                          >
                            Handover
                          </Button>
                        )}
                        {["Lead", "Manager"].includes(user!.role) && (
                          <Button onClick={() => setAction({ type: "won" })}>
                            Approve deal <Check size={14} />
                          </Button>
                        )}
                      </>
                    )}
                  {writable &&
                    r.type === "potential" &&
                    ["lost", "rejected", "transferred"].includes(r.outcome) &&
                    ["Lead", "Manager"].includes(user!.role) && (
                      <Button
                        variant="secondary"
                        onClick={() => setAction({ type: "reopen" })}
                      >
                        Reopen
                      </Button>
                    )}
                  {writable &&
                    r.type === "deals" &&
                    canAccessModule(user!.role, "receivables") && (
                      <Button onClick={() => setCreating("receivables")}>
                        <Plus size={14} /> New invoice
                      </Button>
                    )}
                  {writable &&
                    r.type === "documents" &&
                    r.status !== "Completed" && (
                      <Button
                        busy={busy}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            await api(`/api/v1/record/${r.id}`, {
                              method: "PATCH",
                              body: JSON.stringify({
                                version: r.version,
                                sentOn: today(),
                                status: "Completed",
                              }),
                            });
                            toast("Marked as sent by admin.");
                            refresh();
                          } catch (e) {
                            toast((e as Error).message, true);
                          } finally {
                            setBusy(false);
                          }
                        }}
                      >
                        <Check size={14} /> Mark Sent
                      </Button>
                    )}
                  {writable &&
                    r.type === "receivables" &&
                    r.status === "Draft" && (
                      <Button
                        busy={busy}
                        onClick={() => setAction({ type: "issue" })}
                      >
                        Issue invoice
                      </Button>
                    )}
                  {writable &&
                    r.type === "receivables" &&
                    ["Issued", "Partially Paid"].includes(r.status) && (
                      <Button onClick={() => setAction({ type: "payment" })}>
                        Verify payment
                      </Button>
                    )}
                  {r.type === "receivables" &&
                    !["Paid", "Void"].includes(r.status) && (
                      <Button
                        variant="secondary"
                        onClick={async () => {
                          const m = evaluateReceivableMetrics(r);
                          const msg = `Hello ${r.company} team, following up on invoice ${String(r.data.invoiceNumber || r.code)} for ${r.title} with an outstanding balance of ${money(m.kurangBayar)} (due ${date(r.due_on)}). Please let us know the payment status. Thank you.`;
                          try {
                            await navigator.clipboard.writeText(msg);
                            toast("Payment reminder copied.");
                          } catch {
                            toast("Failed to copy to clipboard.", true);
                          }
                        }}
                      >
                        Copy WA Reminder
                      </Button>
                    )}
                  {writable &&
                    r.type === "receivables" &&
                    evaluateReceivableMetrics(r).agingActionQuality !==
                      "Done, solved" && (
                      <Button
                        variant="secondary"
                        busy={busy}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            await api(`/api/v1/record/${r.id}`, {
                              method: "PATCH",
                              body: JSON.stringify({
                                version: r.version,
                                agingActionQuality: "Done, solved",
                              }),
                            });
                            toast(
                              "Aging action marked as Done, solved.",
                            );
                            refresh();
                          } catch (e) {
                            toast((e as Error).message, true);
                          } finally {
                            setBusy(false);
                          }
                        }}
                      >
                        <Check size={14} /> Mark Solved
                      </Button>
                    )}
                  <span className="detail-actions-spacer" />
                  {writable &&
                    r.type === "potential" &&
                    r.outcome === "open" && (
                      <Button
                        variant="ghost"
                        onClick={() => setAction({ type: "outcome" })}
                      >
                        Close opportunity
                      </Button>
                    )}
                  {writable &&
                    r.type === "receivables" &&
                    ["Draft", "Issued"].includes(r.status) && (
                      <Button
                        variant="ghost"
                        onClick={() => setOperation("void")}
                      >
                        Void invoice
                      </Button>
                    )}
                  {writable && user?.accountType !== "intern" && (
                    <Button
                      variant="ghost"
                      onClick={() => setOperation("archive")}
                    >
                      Archive
                    </Button>
                  )}
                  {r.archived_at &&
                    user &&
                    ["Lead", "Manager"].includes(user.role) && (
                      <Button onClick={() => setOperation("restore")}>
                        Restore
                      </Button>
                    )}
                </fieldset>
                <div className="detail-tabs">
                  {[
                    ["overview", "Overview"],
                    ...(r.type === "potential"
                      ? [
                          ["bant", "BANT"],
                          ["meetings", "Meetings"],
                          ["proposals", "Proposals / LoI"],
                          ["handover", "Handover & Closing"],
                          ["stages", "Stage History"],
                        ]
                      : []),
                    ["timeline", "Activity"],
                    ["files", `Files (${detail.data.files.length})`],
                    ["linked", "Linked"],
                    ...(r.type === "receivables"
                      ? [["payments", "Payments"]]
                      : []),
                  ].map(([k, label]) => (
                    <button
                      key={k}
                      className={tab === k ? "active" : ""}
                      onClick={() => setTab(k)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="detail-content">
                {r.type === "potential" && tab === "meetings" && (
                  <MeetingPanel
                    record={r}
                    items={detail.data.meetings || []}
                    writable={writable && r.outcome === "open"}
                  />
                )}
                {r.type === "potential" && tab === "proposals" && (
                  <ProposalPanel
                    record={r}
                    items={detail.data.proposals || []}
                    writable={writable && r.outcome === "open"}
                  />
                )}
                {r.type === "potential" && tab === "handover" && (
                  <>
                    <HandoverPanel
                      key={r.version}
                      record={r}
                      onBusyChange={setProjectBusy}
                      items={detail.data.handovers || []}
                      writable={
                        writable &&
                        r.outcome === "open" &&
                        user?.accountType !== "intern"
                      }
                    />
                    <div className="workspace-item">
                      <h3>Closing</h3>
                      <p>
                        Last stage: {r.status} /{" "}
                        {String(r.data.temperature)} · Category:{" "}
                        {String(r.data.closureCategory || "None")}
                      </p>
                      {Boolean(r.data.closureReason) && (
                        <p>{String(r.data.closureReason)}</p>
                      )}
                      {writable && r.outcome === "open" && (
                        <Button
                          variant="secondary"
                          onClick={() => setAction({ type: "outcome" })}
                        >
                          Mark Lost / Rejected
                        </Button>
                      )}
                    </div>
                  </>
                )}
                {r.type === "potential" && tab === "bant" && (
                  <BantQuickPanel
                    record={r}
                    writable={writable && r.outcome === "open"}
                    onOpenFullEdit={() => {
                      setEditTab("bant");
                      setEditing(true);
                    }}
                  />
                )}
                {tab === "overview" && (
                  <>
                    <EntryStamp record={r} />
                    {r.type === "potential" &&
                      r.outcome === "open" &&
                      (() => {
                        const checklist = potentialMandatoryChecklist(r as any);
                        const missing = checklist.items.filter((i) => !i.ok);
                        return (
                          <div
                            className="callout"
                            style={{
                              margin: "0 0 14px",
                              padding: "10px 14px",
                              display: "flex",
                              flexDirection: "column",
                              gap: 8,
                            }}
                          >
                            <div
                              style={{
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "center",
                                gap: 10,
                                flexWrap: "wrap",
                              }}
                            >
                              <strong style={{ fontSize: 12 }}>
                                Required Fields:{" "}
                                {checklist.completed}/{checklist.total} (
                                {checklist.pct}%)
                              </strong>
                              <Badge
                                tone={missing.length === 0 ? "success" : "warning"}
                              >
                                {missing.length === 0
                                  ? "✓ Complete"
                                  : `${missing.length} missing`}
                              </Badge>
                            </div>
                            <div
                              style={{
                                height: 5,
                                borderRadius: 999,
                                background: "var(--inset)",
                                overflow: "hidden",
                              }}
                            >
                              <div
                                style={{
                                  width: `${checklist.pct}%`,
                                  height: "100%",
                                  background:
                                    missing.length === 0
                                      ? "var(--success, #2fb370)"
                                      : "var(--warning, #e5a00d)",
                                }}
                              />
                            </div>
                            {missing.length > 0 && writable && (
                              <div
                                className="inline-actions"
                                style={{ flexWrap: "wrap", gap: 6 }}
                              >
                                <small className="muted">Complete:</small>
                                {missing.map((m) => (
                                  <button
                                    key={m.key}
                                    type="button"
                                    className="text-button"
                                    style={{ fontSize: 11 }}
                                    onClick={() => {
                                      setEditTab(m.tab);
                                      setEditing(true);
                                    }}
                                  >
                                    + {m.label}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    {r.type === "leads" &&
                      canAdmin(user!.role) &&
                      (r.data.duplicateReview as any)?.status === "pending" &&
                      (() => {
                        const rev = r.data.duplicateReview as any;
                        return (
                          <div
                            className="callout warning"
                            style={{
                              marginBottom: 14,
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                              gap: 12,
                              flexWrap: "wrap",
                            }}
                          >
                            <div>
                              <strong style={{ display: "block", marginBottom: 4 }}>
                                Duplicate Check Required (Lead / Manager / Analyst)
                              </strong>
                              <span className="small">
                                Confirmed as duplicate on add by{" "}
                                {rev.flaggedBy || "user"} · Matches:{" "}
                                {(rev.matches || [])
                                  .map(
                                    (m: any) =>
                                      `${m.code} ${m.company} (${(m.matchBy || []).join(", ")})`,
                                  )
                                  .join("; ")}
                              </span>
                            </div>
                            <Button
                              variant="secondary"
                              onClick={async () => {
                                try {
                                  await api(`/api/v1/record/${r.id}`, {
                                    method: "PATCH",
                                    body: JSON.stringify({
                                      version: r.version,
                                      clearDuplicateReview: true,
                                    }),
                                  });
                                  toast("Duplicate flag marked as checked.");
                                  await refresh();
                                } catch (err) {
                                  toast((err as Error).message, true);
                                }
                              }}
                            >
                              Mark Checked
                            </Button>
                          </div>
                        );
                      })()}
                    {r.type === "receivables" &&
                      (() => {
                        const m = evaluateReceivableMetrics(r);
                        return (
                          <div
                            className="sla-box"
                            style={{
                              marginBottom: 14,
                              padding: "12px 14px",
                              borderRadius: 10,
                              border: "1px solid var(--border)",
                              display: "flex",
                              flexWrap: "wrap",
                              gap: 16,
                              alignItems: "center",
                              justifyContent: "space-between",
                            }}
                          >
                            <div>
                              <small className="muted">
                                Payment Lag & Aging
                              </small>
                              <div
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  gap: 8,
                                  marginTop: 4,
                                  flexWrap: "wrap",
                                }}
                              >
                                <Badge
                                  tone={
                                    m.lagStatus === "On-Time"
                                      ? "success"
                                      : m.lagStatus === "Telat"
                                        ? "danger"
                                        : "info"
                                  }
                                >
                                  {m.lagStatus === "Telat"
                                    ? "Late"
                                    : m.lagStatus}
                                </Badge>
                                <Badge
                                  tone={
                                    m.agingActionQuality === "Done, solved"
                                      ? "success"
                                      : m.agingActionQuality === "Not yet"
                                        ? "danger"
                                        : "warning"
                                  }
                                >
                                  {m.agingActionQuality}
                                </Badge>
                                {m.agingDays > 0 && (
                                  <span className="small">
                                    Aging: {m.agingDays}d
                                  </span>
                                )}
                              </div>
                            </div>
                            <div
                              style={{
                                display: "flex",
                                gap: 16,
                                flexWrap: "wrap",
                              }}
                            >
                              <div>
                                <small className="muted">Project Value</small>
                                <div>
                                  <strong>{money(m.amount)}</strong>
                                </div>
                              </div>
                              <div>
                                <small className="muted">Paid</small>
                                <div>
                                  <strong>{money(m.paidAmount)}</strong>
                                </div>
                              </div>
                              <div>
                                <small className="muted">Tax (PPh 23)</small>
                                <div>
                                  <strong>{money(m.taxAmount)}</strong>
                                </div>
                              </div>
                              <div>
                                <small className="muted">Balance Due</small>
                                <div>
                                  <strong>{money(m.kurangBayar)}</strong>
                                </div>
                              </div>
                              {m.paymentMonth && (
                                <div>
                                  <small className="muted">Payment Month</small>
                                  <div>
                                    <strong>{m.paymentMonth}</strong>
                                  </div>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })()}
                    {r.type === "documents" &&
                      (() => {
                        const sla = evaluateDocumentSla(r);
                        return (
                          <div
                            className="sla-box"
                            style={{
                              marginBottom: 14,
                              padding: "12px 14px",
                              borderRadius: 10,
                              border: "1px solid var(--border)",
                              display: "flex",
                              flexWrap: "wrap",
                              gap: 16,
                              alignItems: "center",
                              justifyContent: "space-between",
                            }}
                          >
                            <div>
                              <small className="muted">Admin SLA</small>
                              <div
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  gap: 8,
                                  marginTop: 4,
                                }}
                              >
                                <Badge
                                  tone={
                                    sla.slaStatus === "Hijau"
                                      ? "success"
                                      : sla.slaStatus === "Merah"
                                        ? "danger"
                                        : "info"
                                  }
                                >
                                  {sla.slaStatus === "Hijau"
                                    ? "Completed"
                                    : sla.slaStatus === "Merah"
                                      ? "Overdue"
                                      : "On SLA"}
                                </Badge>
                                <span className="small">{sla.label}</span>
                              </div>
                            </div>
                            <div style={{ display: "flex", gap: 16 }}>
                              <div>
                                <small className="muted">Requested</small>
                                <div>
                                  <strong>
                                    {date(
                                      String(r.data.requestedOn || r.entered_at),
                                    )}
                                  </strong>
                                </div>
                              </div>
                              <div>
                                <small className="muted">Sent by Admin</small>
                                <div>
                                  <strong>
                                    {r.data.sentOn
                                      ? date(String(r.data.sentOn))
                                      : "Pending"}
                                  </strong>
                                </div>
                              </div>
                              <div>
                                <small className="muted">Elapsed / SLA</small>
                                <div>
                                  <strong>
                                    {sla.workingDays} / {sla.slaDays} business days
                                  </strong>
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })()}
                    <div className="record-milestones">
                      {[
                        ["entered_at", "Created"],
                        ["stage_entered_at", "Stage entered"],
                        ["handover_at", "Last handover"],
                        ["closed_at", "Closed"],
                        ["lost_at", "Lost"],
                        ["rejected_at", "Rejected"],
                        ["sla_due_at", "SLA due"],
                      ]
                        .filter(([key]) => r[key as keyof RecordItem])
                        .map(([key, label]) => (
                          <div key={key}>
                            <span>{label}</span>
                            <strong>
                              {new Date(
                                String(r[key as keyof RecordItem]),
                              ).toLocaleString("en-GB", {
                                dateStyle: "medium",
                                timeStyle: "short",
                              })}
                            </strong>
                          </div>
                        ))}
                    </div>
                    {!!r.data.legacy && (
                      <div className="callout">
                        <AlertTriangle size={19} />
                        <div>
                          <strong>
                            {r.type === "receivables"
                              ? "Legacy opening balance"
                              : "Imported legacy record"}
                          </strong>
                          <p>
                            {r.type === "receivables"
                              ? "Imported from spreadsheet. Reconcile before issuing new invoices."
                              : "Verify status, owner, and fields before proceeding."}
                          </p>
                          <details>
                            <summary>Raw import data</summary>
                            <dl className="import-raw">
                              {Object.entries(
                                (r.data.legacy as any).raw || {},
                              ).map(([col, v]: [string, any]) => (
                                <div key={col}>
                                  <dt>
                                    {col} · {v.label}
                                  </dt>
                                  <dd>
                                    {v.formulaCacheMissing
                                      ? "Formula cache unavailable"
                                      : String(v.value ?? "")}
                                  </dd>
                                </div>
                              ))}
                            </dl>
                          </details>
                        </div>
                      </div>
                    )}
                    {r.type === "deal-admin" ? (
                      <Checklist r={r} writable={writable} />
                    ) : (
                      <>
                        <div className="detail-metrics">
                          {r.amount !== null && (
                            <div>
                              <span>
                                {r.type === "receivables"
                                  ? r.status === "Legacy Opening"
                                    ? "Opening balance"
                                    : "Invoice amount"
                                  : r.type === "deals"
                                    ? "Deal value"
                                    : "Estimated budget"}
                              </span>
                              <strong>{money(r.amount)}</strong>
                            </div>
                          )}
                          {r.type === "receivables" && (
                            <div>
                              <span>Balance due</span>
                              <strong>{money(r.balance)}</strong>
                            </div>
                          )}
                          {r.type !== "leads" && (
                            <div>
                              <span>Follow-up / Due date</span>
                              <strong>{date(r.due_on)}</strong>
                            </div>
                          )}
                        </div>
                        {r.type === "potential" && (
                          <>
                            <div className="next-action">
                              <Clock size={19} />
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <strong>Next Action (Weekly · 2W Required / 1M Max)</strong>
                                <p>
                                  {String(
                                    r.data.nextAction || "No next action set.",
                                  )}
                                </p>
                                {(() => {
                                  const plan = buildPotentialNextActionWeeks({
                                    enteredAt: r.entered_at,
                                    outcome: r.outcome,
                                    archivedAt: r.archived_at,
                                    status: r.status,
                                    closedAt: r.closed_at,
                                    lostAt: r.lost_at,
                                    rejectedAt: r.rejected_at,
                                    updatedAt: r.updated_at,
                                    existingWeekly: r.data
                                      .nextActionWeekly as
                                      | Record<string, any>
                                      | undefined,
                                    fallbackNextAction: r.data.nextAction
                                      ? String(r.data.nextAction)
                                      : undefined,
                                  });
                                  return (
                                    <div className="weekly-next-action-history">
                                      {plan.slots.map((s) => (
                                        <div
                                          key={s.week}
                                          className="weekly-next-action-history-row"
                                        >
                                          <span className="muted">
                                            {s.week} ({s.stepLabel} ·{" "}
                                            {s.dateRange})
                                            {s.isRequired ? " *" : ""}
                                          </span>
                                          <span>
                                            {s.value || (
                                              <em className="muted">—</em>
                                            )}
                                          </span>
                                        </div>
                                      ))}
                                    </div>
                                  );
                                })()}
                              </div>
                            </div>
                            <div className="meeting-summary-strip">
                              <div className="meeting-summary-card">
                                <div className="meeting-summary-head">
                                  <strong>Initial Meeting</strong>
                                  {r.data.initialMeetStatus ? (
                                    <Badge
                                      tone={
                                        r.data.initialMeetStatus === "Completed"
                                          ? "success"
                                          : "warning"
                                      }
                                    >
                                      {String(r.data.initialMeetStatus)}
                                    </Badge>
                                  ) : (
                                    <Badge>Not scheduled</Badge>
                                  )}
                                </div>
                                <p className="small">
                                  {String(
                                    r.data.initialMeetSummary ||
                                      "No initial meeting logged.",
                                  )}
                                </p>
                                {Boolean(r.data.initialMeetNotes) && (
                                  <small className="muted">
                                    Notes: {String(r.data.initialMeetNotes)}
                                  </small>
                                )}
                                {writable && r.outcome === "open" && (
                                  <button
                                    type="button"
                                    className="text-button"
                                    onClick={() => setTab("meetings")}
                                  >
                                    {r.data.initialMeetSummary
                                      ? "Manage Initial Meeting →"
                                      : "+ Log Initial Meeting →"}
                                  </button>
                                )}
                              </div>
                              <div className="meeting-summary-card">
                                <div className="meeting-summary-head">
                                  <strong>Negotiation Meeting</strong>
                                  {r.data.negoMeetStatus ? (
                                    <Badge
                                      tone={
                                        r.data.negoMeetStatus === "Completed"
                                          ? "success"
                                          : "warning"
                                      }
                                    >
                                      {String(r.data.negoMeetStatus)}
                                    </Badge>
                                  ) : (
                                    <Badge>Not scheduled</Badge>
                                  )}
                                </div>
                                <p className="small">
                                  {String(
                                    r.data.negoMeetSummary ||
                                      "No negotiation meeting logged.",
                                  )}
                                </p>
                                {Boolean(r.data.negoMeetNotes) && (
                                  <small className="muted">
                                    Notes: {String(r.data.negoMeetNotes)}
                                  </small>
                                )}
                                {writable && r.outcome === "open" && (
                                  <button
                                    type="button"
                                    className="text-button"
                                    onClick={() => setTab("meetings")}
                                  >
                                    {r.data.negoMeetSummary
                                      ? "Manage Negotiation Meeting →"
                                      : "+ Log Negotiation Meeting →"}
                                  </button>
                                )}
                              </div>
                            </div>
                          </>
                        )}
                        <dl className="record-data">
                          {Object.entries(r.data)
                            .filter(
                              ([key]) =>
                                (r.type !== "leads" ||
                                  ![
                                    "contact",
                                    "email",
                                    "phone",
                                    "nextAction",
                                    "dueOn",
                                  ].includes(key)) &&
                                (r.type !== "potential" ||
                                  [
                                    "funnel",
                                    "contact",
                                    "jobTitle",
                                    "email",
                                    "phone",
                                    "products",
                                    "authority",
                                    "needs",
                                    "timeline",
                                    "nextAction",
                                    "notes",
                                    "temperature",
                                    "source",
                                    "channel",
                                    "closureCategory",
                                    "closureReason",
                                    "initialMeetSummary",
                                    "negoMeetSummary",
                                    "lastMeetingNotes",
                                  ].includes(key)),
                            )
                            .filter(
                              ([k, v]) =>
                                (![
                                  "checklist",
                                  "nextActionWeekly",
                                  "duplicateReview",
                                  "wonProposal",
                                  "billingPlan",
                                  "commercialSnapshot",
                                  "originRecordId",
                                  "leadId",
                                  "opportunityId",
                                  "dealId",
                                  "ownerId",
                                  "version",
                                ].includes(k) &&
                                  v !== "" &&
                                  v !== null &&
                                  typeof v !== "object") ||
                                (Array.isArray(v) && k === "products"),
                            )
                            .map(([key, value]) => (
                              <div key={key}>
                                <dt>
                                  {module?.fields.find((f) => f.key === key)
                                    ?.label ||
                                    (
                                      {
                                        dealOn: "Deal Date",
                                        scope: "Scope",
                                        proof: "Approval Proof",
                                        plantingOn: "Planting Date",
                                        lastMeaningfulActivityAt:
                                          "Last Activity",
                                        initialMeetSummary: "Initial Meeting",
                                        negoMeetSummary: "Negotiation Meeting",
                                        lastMeetingNotes:
                                          "Last Meeting Notes",
                                        jobTitle: "PIC Role / Title",
                                        source: "Lead Source",
                                        channel: "Channel",
                                        closureCategory: "Closure Category",
                                        closureReason: "Closure Reason",
                                      } as Record<string, string>
                                    )[key] ||
                                    key}
                                </dt>
                                <dd>
                                  {key === "phone" && value ? (
                                    <span className="inline-actions">
                                      <span>{String(value)}</span>
                                      <button
                                        type="button"
                                        className="text-button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          void openWhatsappAndLog();
                                        }}
                                      >
                                        <MessageCircle size={13} />
                                        WhatsApp + Log ↗
                                      </button>
                                    </span>
                                  ) : key === "email" && value ? (
                                    <span className="inline-actions">
                                      <span>{String(value)}</span>
                                      <a
                                        href={`mailto:${String(value)}`}
                                        className="text-button"
                                        onClick={(e) => e.stopPropagation()}
                                      >
                                        Send Email ↗
                                      </a>
                                    </span>
                                  ) : Array.isArray(value) ? (
                                    value.join(", ")
                                  ) : (
                                    String(value)
                                  )}
                                </dd>
                              </div>
                            ))}
                        </dl>
                      </>
                    )}
                  </>
                )}
                {tab === "timeline" && (
                  <div className="timeline">
                    {detail.data.timeline.map((event: any) => (
                      <div className="timeline-item" key={event.id}>
                        <span className="timeline-mark">
                          <Check size={12} />
                        </span>
                        <div>
                          <strong>{event.summary}</strong>
                          <p>
                            {event.actor_name || "System"} ·{" "}
                            {date(event.created_at, true)}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                {tab === "stages" && (
                  <StageHistory id={r.id} version={r.version} />
                )}
                {tab === "files" && (
                  <FilesTab
                    record={r}
                    files={detail.data.files}
                    writable={writable}
                  />
                )}{" "}
                {tab === "linked" && (
                  <div className="linked-list">
                    {detail.data.linked.length === 0 ? (
                      <EmptyState description="No linked records." />
                    ) : (
                      detail.data.linked.map((item: RecordItem) => (
                        <button
                          key={item.id}
                          onClick={() => {
                            onClose();
                            navigate(`/${item.type}?record=${item.id}`);
                          }}
                        >
                          <span className="linked-icon">
                            <Link2 size={18} />
                          </span>
                          <span>
                            <strong>{item.title}</strong>
                            <small>
                              {getModule(item.type)?.label} · {item.code}
                            </small>
                          </span>
                          <StatusBadge status={item.status} />
                          <ArrowUpRight size={15} />
                        </button>
                      ))
                    )}
                  </div>
                )}
                {tab === "payments" && (
                  <PaymentHistory
                    items={detail.data.payments}
                    writable={writable}
                  />
                )}
              </div>
            </div>
          )
        )}
      </Modal>
      {operation && r && (
        <RecordOperation
          record={r}
          operation={operation}
          onClose={() => setOperation(null)}
          onDone={() => {
            setOperation(null);
            refresh();
          }}
        />
      )}
      {editing && r && module && (
        <RecordForm
          module={module}
          record={r}
          initialTab={editTab}
          onClose={() => {
            setEditing(false);
            setEditTab("identity");
          }}
        />
      )}{" "}
      {creating && r && (
        <RecordForm
          module={getModule(creating)!}
          defaults={createdDefaults()}
          onClose={() => setCreating(null)}
        />
      )}{" "}
      {action && r && (
        <ActionModal
          r={r}
          action={action}
          close={() => setAction(null)}
          complete={(result) => {
            setAction(null);
            refresh();
            if (action.type === "promote" && result?.id) {
              onClose();
              navigate(`/${result.type}?record=${result.id}`);
            }
          }}
        />
      )}
      {quickStage && r && (
        <DrawerStageModal
          r={r}
          onClose={() => setQuickStage(false)}
          onDone={() => {
            setQuickStage(false);
            refresh();
          }}
        />
      )}
      {routeModal && r && (
        <RouteLeadModal
          record={r}
          onClose={() => setRouteModal(false)}
          onDone={() => {
            setRouteModal(false);
            refresh();
          }}
        />
      )}
    </>
  );
}
function DrawerStageModal({
  r,
  onClose,
  onDone,
}: {
  r: RecordItem;
  onClose: () => void;
  onDone: () => void;
}) {
  const catalog = useCatalog(),
    toast = useToast();
  const stages: string[] = catalog.data?.stages || [
    "Pre-Meeting",
    "Initial Meeting",
    "Proposal Sent",
    "Negotiation",
    "LOI",
    "CS/MoU",
  ];
  const [stage, setStage] = useState(r.status),
    [temperature, setTemperature] = useState(
      String(r.data.temperature || "Cold"),
    ),
    [reason, setReason] = useState(""),
    [values, setValues] = useState({
      amount: r.amount || "",
      authority: String(r.data.authority || ""),
      needs: String(r.data.needs || ""),
      timeline: String(r.data.timeline || ""),
    }),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<unknown>();

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      await post(`/api/v1/record/${r.id}/stage`, {
        version: r.version,
        stage,
        temperature,
        reason,
        bant: values,
      });
      toast(`Stage updated to ${stage} (${temperature}).`);
      onDone();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      wide
      title="Change Stage & Intensity"
      description={`${r.code} · ${r.company}`}
      onClose={onClose}
    >
      <form noValidate className="action-form" onSubmit={save}>
        <FormError error={error} />
        <div className="stage-intensity-grid">
          <label>
            Stage *
            <Select
              aria-label="Target stage"
              required
              value={stage}
              onChange={(e) => setStage(e.target.value)}
            >
              {stages.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </Select>
          </label>
          <label>
            Intensity *
            <Select
              aria-label="Target intensity"
              required
              value={temperature}
              onChange={(e) => setTemperature(e.target.value)}
            >
              {["Cold", "Warm", "Hot"].map((t) => (
                <option key={t}>{t}</option>
              ))}
            </Select>
          </label>
        </div>
        <small className="muted">BANT (required for Warm and Hot)</small>
        <div className="form-grid">
          {[
            ["amount", "Budget (Rp)"],
            ["authority", "Authority"],
            ["needs", "Needs"],
            ["timeline", "Timeline"],
          ].map(([k, l]) => (
            <label key={k}>
              {l}
              <Input
                aria-label={`BANT ${l}`}
                inputMode={k === "amount" ? "decimal" : undefined}
                value={values[k as keyof typeof values]}
                onChange={(e) =>
                  setValues((v) => ({ ...v, [k]: e.target.value }))
                }
              />
            </label>
          ))}
        </div>
        <label>
          Reason / Notes
          <textarea
            aria-label="Reason for stage change"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Required when moving backward (min. 5 characters)…"
          />
        </label>
        <div className="dialog-footer">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button busy={busy} type="submit">
            <Check size={15} /> Save Stage
          </Button>
        </div>
      </form>
    </Modal>
  );
}
export function ActionModal({
  r,
  action,
  close,
  complete,
}: {
  r: RecordItem;
  action: { type: string; target?: ModuleKey; initialOutcome?: string };
  close: () => void;
  complete: (result?: any) => void;
}) {
  const catalog = useCatalog();
  const [values, setValues] = useState<Record<string, string>>({
      title: `${r.company} / ${getModule(action.target || "potential")?.label}`,
      amount: r.amount || "",
      dealOn: today(),
      receivedOn: today(),
      scope: String(r.data.needs || ""),
      outcome: action.initialOutcome || "lost",
    }),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<unknown>();
  const toast = useToast();
  const label =
    action.type === "promote"
      ? `Move to ${getModule(action.target!)?.label}`
      : action.type === "won"
        ? "Approve & Create Deal"
        : action.type === "payment"
          ? "Verify Payment"
          : action.type === "issue"
            ? "Issue Invoice"
            : action.type === "reopen"
              ? "Reopen Opportunity"
              : "Close Opportunity";
  function input(key: string, label: string, type = "text", required = true) {
    return (
      <div className="field">
        <label htmlFor={`action-${key}`}>
          {label}
          {required ? " *" : ""}
        </label>
        {type === "textarea" ? (
          <textarea
            id={`action-${key}`}
            rows={3}
            required={required}
            value={values[key] || ""}
            onChange={(e) => setValues({ ...values, [key]: e.target.value })}
          />
        ) : (
          <Input
            id={`action-${key}`}
            type={type}
            inputMode={key === "amount" ? "decimal" : undefined}
            required={required}
            value={values[key] || ""}
            onChange={(e) => setValues({ ...values, [key]: e.target.value })}
          />
        )}
      </div>
    );
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      let result: any;
      if (action.type === "promote")
        result = await command(`/api/v1/record/${r.id}/promote`, {
          target: action.target,
          title: values.title,
        });
      if (action.type === "won")
        result = await command(`/api/v1/record/${r.id}/won`, {
          version: r.version,
          amount: values.amount,
          dealOn: values.dealOn,
          scope: values.scope,
          ...(values.proof ? { proof: values.proof } : {}),
          ...(values.plantingOn ? { plantingOn: values.plantingOn } : {}),
        });
      if (action.type === "payment")
        result = await command(`/api/v1/record/${r.id}/payment`, {
          amount: values.amount,
          reference: values.reference,
          receivedOn: values.receivedOn,
        });
      if (action.type === "issue")
        result = await command(`/api/v1/record/${r.id}/issue`);
      if (action.type === "outcome" || action.type === "reopen")
        result = await post(`/api/v1/record/${r.id}/outcome`, {
          version: r.version,
          outcome: action.type === "reopen" ? "open" : values.outcome,
          reason: values.reason,
          ...(values.category ? { category: values.category } : {}),
        });
      toast("Changes saved.");
      complete(result);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={label}
      description={`${r.code} · ${r.company}`}
      onClose={close}
    >
      <form noValidate onSubmit={submit} className="action-form">
        <FormError error={error} />
        {action.type === "promote" &&
          (action.target === "leads" ? (
            <p className="muted">
              Create a linked lead record for <strong>{r.company}</strong>?
            </p>
          ) : (
            input("title", "Project / Subject")
          ))}
        {action.type === "won" && (
          <>
            {input("amount", "Deal Value (Rp)")}
            {input("dealOn", "Deal Date", "date")}
            {input("scope", "Scope", "textarea")}
            {input(
              "plantingOn",
              "Planting Date (optional)",
              "date",
              false,
            )}
          </>
        )}
        {action.type === "payment" && (
          <>
            <div className="callout">
              Outstanding balance: <strong>{money(r.balance)}</strong>
            </div>
            {input("amount", "Payment Amount (Rp)")}
            {input("reference", "Bank / Payment Reference")}
            {input("receivedOn", "Received Date", "date")}
          </>
        )}
        {action.type === "issue" && (
          <div className="callout">
            Amount: <strong>{money(r.amount)}</strong> · Due:{" "}
            <strong>{date(r.due_on)}</strong>
          </div>
        )}
        {action.type === "outcome" && (
          <>
            <div className="field">
              <label>Outcome</label>
              <Select
                value={values.outcome}
                onChange={(e) =>
                  setValues({ ...values, outcome: e.target.value })
                }
              >
                <option value="lost">Lost</option>
                <option value="rejected">Rejected</option>
                <option value="transferred">Transferred</option>
              </Select>
            </div>
            <label>
              Reason Category
              <Select
                aria-label="Reason Category"
                value={values.category || ""}
                onChange={(e) =>
                  setValues((v) => ({ ...v, category: e.target.value }))
                }
              >
                <option value="">Select category</option>
                {(catalog.data?.lossReasons || []).map((s: string) => (
                  <option key={s}>{s}</option>
                ))}
              </Select>
            </label>
          </>
        )}
        {["outcome", "reopen"].includes(action.type) &&
          input("reason", "Reason", "textarea")}
        <div className="dialog-footer">
          <Button type="button" variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button busy={busy}>
            {label} <ArrowRight size={15} />
          </Button>
        </div>
      </form>
    </Modal>
  );
}
function Checklist({ r, writable }: { r: RecordItem; writable: boolean }) {
  const [items, setItems] = useState<any[]>((r.data.checklist as any[]) || []),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<unknown>();
  const refresh = useRefresh(),
    toast = useToast();
  useEffect(() => setItems((r.data.checklist as any[]) || []), [r.version]);
  const required = items.filter(
      (i) => i.required && i.status !== "not_applicable",
    ),
    done = required.filter((i) => i.status === "completed").length;
  async function save() {
    setBusy(true);
    try {
      await post(`/api/v1/record/${r.id}/checklist`, {
        version: r.version,
        checklist: items,
      });
      refresh();
      toast("Checklist saved.");
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div>
      <h3>Document Checklist</h3>
      <p className="muted">
        {required.length
          ? `${done} of ${required.length} required documents completed`
          : "No required documents"}
      </p>
      <div className="progress-track">
        <span
          style={{
            width: required.length
              ? `${(done / required.length) * 100}%`
              : "0%",
          }}
        />
      </div>
      <FormError error={error} />
      <div className="checklist">
        {items.map((item, i) => (
          <div key={i}>
            <div>
              <strong>{item.label}</strong>
              <Badge>{item.required ? "Required" : "Optional"}</Badge>
              {writable && (
                <label className="check-label">
                  <Input
                    type="checkbox"
                    aria-label={`Required ${item.label}`}
                    checked={item.required}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((x, j) =>
                          j === i ? { ...x, required: e.target.checked } : x,
                        ),
                      )
                    }
                  />
                  Required
                </label>
              )}
            </div>
            <Select
              aria-label={`Status ${item.label}`}
              disabled={!writable}
              value={item.status}
              onChange={(e) =>
                setItems((prev) =>
                  prev.map((x, j) =>
                    j === i ? { ...x, status: e.target.value } : x,
                  ),
                )
              }
            >
              <option value="pending">Pending</option>
              <option value="completed">Completed</option>
              <option value="not_applicable">Not applicable</option>
            </Select>
            {item.status === "not_applicable" && (
              <Input
                aria-label={`Reason ${item.label}`}
                disabled={!writable}
                placeholder="Reason not applicable"
                value={item.reason}
                onChange={(e) =>
                  setItems((prev) =>
                    prev.map((x, j) =>
                      j === i ? { ...x, reason: e.target.value } : x,
                    ),
                  )
                }
              />
            )}
          </div>
        ))}
      </div>
      {writable && (
        <Button busy={busy} onClick={save}>
          <Check size={16} />
          Save checklist
        </Button>
      )}
    </div>
  );
}
function FilesTab({
  record,
  files,
  writable,
}: {
  record: RecordItem;
  files: any[];
  writable: boolean;
}) {
  const [file, setFile] = useState<File | null>(null),
    [paraCategory, setParaCategory] = useState<string>("Projects"),
    [paraPath, setParaPath] = useState<string>(""),
    [busy, setBusy] = useState(false),
    [progress, setProgress] = useState(0),
    [error, setError] = useState<unknown>();
  const refresh = useRefresh(),
    toast = useToast(),
    { user } = useAuth();
  const drive = useQuery({
    queryKey: ["drive"],
    queryFn: () => api("/api/v1/drive/status"),
  });
  async function save() {
    if (!file) return;
    setBusy(true);
    setError(undefined);
    try {
      await upload(file, record.id, setProgress, {
        paraCategory,
        ...(paraPath.trim() ? { paraPath: paraPath.trim() } : {}),
      });
      toast("File saved to Google Drive (PARA organized).");
      setFile(null);
      setParaPath("");
      refresh();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <h3>Files</h3>
      {drive.data && !drive.data.connected && (
        <div className="callout warning">
          <div>
            <strong>Google Drive not connected</strong>
            <p>
              {canAdmin(user!.role) ? (
                <Link to="/admin/configuration">
                  Connect Google Drive in Configuration.
                </Link>
              ) : (
                "Ask a Lead, Analyst, or Manager to connect Google Drive."
              )}
            </p>
          </div>
        </div>
      )}
      <FormError error={error} />
      {writable && (
        <div className="upload-box">
          <Upload size={22} />
          <label className="upload-label">
            Choose file
            <Input
              type="file"
              disabled={busy || !drive.data?.connected}
              onChange={(e) => setFile(e.target.files?.[0] || null)}
            />
          </label>
          <small>Stored in Google Drive</small>
          {file && (
            <>
              <span>
                {file.name} · {(file.size / 1024).toFixed(0)} KB
              </span>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", width: "100%", maxWidth: 420 }}>
                <Select
                  aria-label="PARA category"
                  value={paraCategory}
                  onChange={(e) => setParaCategory(e.target.value)}
                >
                  <option value="Projects">1. Projects (Active)</option>
                  <option value="Areas">2. Areas (Ongoing Ops)</option>
                  <option value="Resources">3. Resources (Templates)</option>
                  <option value="Archives">4. Archives (Inactive)</option>
                </Select>
                <Input
                  placeholder="Folder (auto if blank, e.g. Projects/Sales)"
                  value={paraPath}
                  onChange={(e) => setParaPath(e.target.value)}
                />
              </div>
              <Button
                onClick={save}
                busy={busy}
                disabled={!drive.data?.connected}
              >
                {busy
                  ? progress === 100
                    ? "Saving to Google Drive…"
                    : `Uploading ${progress}%`
                  : "Upload to Google Drive"}
              </Button>
            </>
          )}
        </div>
      )}
      {files.length === 0 ? (
        <EmptyState title="No files attached" />
      ) : (
        <div className="file-list">
          {files.map((f) => (
            <a key={f.id} href={`/api/v1/drive/files/${f.id}/download`}>
              <span className="file-icon">
                <File size={20} />
              </span>
              <span>
                <strong>{f.name}</strong>
                <small>
                  {(Number(f.byte_size) / 1024).toFixed(0)} KB ·{" "}
                  {f.para_category ? `${f.para_category} (${f.para_path || "General"}) · ` : ""}
                  {date(f.created_at)}
                </small>
              </span>
              <Download size={17} />
            </a>
          ))}
        </div>
      )}
    </>
  );
}
function PaymentHistory({
  items,
  writable,
}: {
  items: any[];
  writable: boolean;
}) {
  const [selected, setSelected] = useState<any>(null),
    [reason, setReason] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<unknown>();
  const refresh = useRefresh(),
    toast = useToast();
  async function reverse(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await command(`/api/v1/allocations/${selected.id}/reverse`, { reason });
      toast("Reversal recorded.");
      refresh();
      setSelected(null);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <h3>Payment Ledger</h3>
      {!items.length ? (
        <EmptyState description="No verified payments yet." />
      ) : (
        items.map((p) => (
          <div className="payment-item" key={p.id}>
            <span>
              <strong>{money(p.amount)}</strong>
              <small>
                {p.reference} · {date(p.received_on)} · {p.actor_name}
              </small>
            </span>
            {p.reversal_of ? (
              <Badge tone="danger">Reversal</Badge>
            ) : p.reversed_by ? (
              <Badge>Reversed</Badge>
            ) : writable ? (
              <Button variant="ghost" onClick={() => setSelected(p)}>
                Reverse
              </Button>
            ) : (
              <Badge tone="success">Verified</Badge>
            )}
          </div>
        ))
      )}
      {selected && (
        <Modal
          title="Reverse Payment"
          description={selected.reference}
          onClose={() => setSelected(null)}
        >
          <form noValidate onSubmit={reverse} className="action-form">
            <FormError error={error} />
            <label>
              Reason
              <textarea
                required
                minLength={5}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
            <div className="dialog-footer">
              <Button
                variant="secondary"
                type="button"
                onClick={() => setSelected(null)}
              >
                Cancel
              </Button>
              <Button busy={busy}>Record reversal</Button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}

function RouteLeadModal({
  record,
  onClose,
  onDone,
}: {
  record: RecordItem;
  onClose: () => void;
  onDone: () => void;
}) {
  const toast = useToast();
  const qc = useQueryClient();
  const catalog = useQuery({
    queryKey: ["catalog"],
    queryFn: () => api("/api/v1/catalog"),
  });
  const users: any[] = catalog.data?.users || [];
  const defaultDest =
    record.data?.routingDestination === "Partnership" ||
    record.data?.segment === "B2C" ||
    record.data?.segment === "Community/Institution"
      ? "Partnership"
      : record.data?.routingDestination === "Marketing"
        ? "Marketing"
        : "Sales";
  const defaultSeg =
    record.data?.segment === "B2C" ||
    record.data?.segment === "Community/Institution"
      ? String(record.data.segment)
      : "B2B";
  const [destination, setDestination] = useState(defaultDest);
  const [segment, setSegment] = useState(defaultSeg);
  const [assignedTo, setAssignedTo] = useState("");
  const [slaHours, setSlaHours] = useState(24);
  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      await post(`/api/v1/routing/${record.id}/route`, {
        destination,
        segment,
        assignedTo: assignedTo || null,
        slaHours: Number(slaHours) || 24,
        ...(reason.trim() ? { reason: reason.trim() } : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
      });
      toast(`Lead routed to ${destination}.`);
      qc.invalidateQueries({ queryKey: ["routing"] });
      onDone();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={`Route Lead · ${record.company}`}
      description={`${record.code} · Send to Sales, Partnership, or Marketing`}
      onClose={onClose}
    >
      <form onSubmit={submit} className="action-form">
        <FormError error={error} />
        <label>
          Destination Team
          <Select
            value={destination}
            onChange={(e) => setDestination(e.target.value)}
          >
            <option value="Sales">Sales (B2B / Corporate)</option>
            <option value="Partnership">Partnership (B2C / Community / Kolaborasi)</option>
            <option value="Marketing">Marketing (Nurture / Re-qualify)</option>
          </Select>
        </label>
        <label>
          Lead Segment
          <Select
            value={segment}
            onChange={(e) => setSegment(e.target.value)}
          >
            <option value="B2B">B2B</option>
            <option value="B2C">B2C</option>
            <option value="Community/Institution">Community / Institution</option>
          </Select>
        </label>
        <label>
          Assign PIC (Optional)
          <Select
            value={assignedTo}
            onChange={(e) => setAssignedTo(e.target.value)}
          >
            <option value="">Unassigned (Team Queue)</option>
            {users.map((u: any) => (
              <option key={u.id} value={u.id}>
                {u.name} · {u.role}
              </option>
            ))}
          </Select>
        </label>
        <label>
          Response SLA (Hours)
          <Input
            type="number"
            min={1}
            max={336}
            value={slaHours}
            onChange={(e) => setSlaHours(Number(e.target.value) || 24)}
          />
        </label>
        <label>
          Routing Reason / Context
          <Input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. MQL verified, B2B CSR budget confirmed"
          />
        </label>
        <label>
          Handover Notes
          <textarea
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Key pain points, program interest, or follow-up instructions..."
          />
        </label>
        <div className="dialog-footer">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" busy={busy}>
            Send to {destination}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
