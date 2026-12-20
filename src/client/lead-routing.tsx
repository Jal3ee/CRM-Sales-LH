import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  GitBranch,
  CheckCircle2,
  RotateCcw,
  ArrowRightLeft,
  XCircle,
  Clock,
  FolderKanban,
  Layers,
  BookOpen,
  Archive,
  Download,
  FolderInput,
  Search,
  History,
} from "lucide-react";
import { api, post, date } from "./api";
import {
  Badge,
  Button,
  EmptyState,
  FormError,
  Modal,
  useToast,
} from "./ui";
import { Input, Select } from "./controls";
import {
  ROUTING_DESTINATIONS,
  ROUTING_STATUSES,
  LEAD_SEGMENTS,
  PARA_CATEGORIES,
  PARA_FOLDER_PRESETS,
  type ParaCategory,
} from "../shared/crm-fields";
import { useAuth } from "./auth";
import { canWriteModule } from "../shared/permissions";
import { Link } from "react-router-dom";

function routingTone(status: string): "info" | "success" | "warning" | "danger" | "default" {
  if (status === "Accepted") return "success";
  if (status === "Pending" || status === "Sent") return "info";
  if (status === "Rerouted" || status === "Returned" || status === "Nurture")
    return "warning";
  if (status === "Rejected") return "danger";
  return "default";
}

export function LeadRoutingPage() {
  const { user } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const writable = user ? canWriteModule(user.role, "leads") : false;

  const [q, setQ] = useState("");
  const [destination, setDestination] = useState("");
  const [segment, setSegment] = useState("");
  const [status, setStatus] = useState("");
  const [sla, setSla] = useState("");
  const [mine, setMine] = useState(false);

  const [actionItem, setActionItem] = useState<any>(null);
  const [actionType, setActionType] = useState<
    "accept" | "reroute" | "return" | "reject" | "nurture"
  >("accept");
  const [actDest, setActDest] = useState("Partnership");
  const [actAssignee, setActAssignee] = useState("");
  const [actAssignSelf, setActAssignSelf] = useState(true);
  const [actReason, setActReason] = useState("");
  const [actNotes, setActNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();

  const [historyRecordId, setHistoryRecordId] = useState<string | null>(null);

  const params = new URLSearchParams();
  if (q.trim()) params.set("q", q.trim());
  if (destination) params.set("destination", destination);
  if (segment) params.set("segment", segment);
  if (status) params.set("status", status);
  if (sla) params.set("sla", sla);
  if (mine) params.set("mine", "true");

  const list = useQuery({
    queryKey: ["routing", params.toString()],
    queryFn: () => api(`/api/v1/routing?${params.toString()}`),
  });

  const catalog = useQuery({
    queryKey: ["catalog"],
    queryFn: () => api("/api/v1/catalog"),
  });

  const history = useQuery({
    queryKey: ["routing-history", historyRecordId],
    enabled: !!historyRecordId,
    queryFn: () => api(`/api/v1/routing/${historyRecordId}/history`),
  });

  function openAction(
    item: any,
    type: "accept" | "reroute" | "return" | "reject" | "nurture",
  ) {
    setActionItem(item);
    setActionType(type);
    setActDest(
      item.destination === "Sales" ? "Partnership" : "Sales",
    );
    setActAssignee(item.assigned_to || "");
    setActAssignSelf(true);
    setActReason("");
    setActNotes("");
    setError(undefined);
  }

  async function submitAction(e: React.FormEvent) {
    e.preventDefault();
    if (!actionItem) return;
    setBusy(true);
    setError(undefined);
    try {
      await post(`/api/v1/routing/${actionItem.id}/action`, {
        action: actionType,
        ...(actionType === "reroute" ? { destination: actDest } : {}),
        ...(actionType === "accept"
          ? {
              assignToSelf: actAssignSelf,
              assignedTo: actAssignSelf ? user?.id : actAssignee || null,
            }
          : actionType === "reroute" && actAssignee
            ? { assignedTo: actAssignee }
            : {}),
        ...(actReason.trim() ? { reason: actReason.trim() } : {}),
        ...(actNotes.trim() ? { notes: actNotes.trim() } : {}),
      });
      toast(`Lead routing updated (${actionType}).`);
      setActionItem(null);
      qc.invalidateQueries({ queryKey: ["routing"] });
      qc.invalidateQueries({ queryKey: ["records"] });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  const summary = list.data?.summary || {};
  const items: any[] = list.data?.items || [];

  return (
    <div className="page-stack">
      <div className="page-head">
        <div>
          <span className="eyebrow">ACQUISITION · HANDOVER QUEUE</span>
          <h1>Lead Routing</h1>
        </div>
      </div>

      <div className="kpi-grid">
        <button
          type="button"
          className={`kpi-card ${!status && !sla ? "active" : ""}`}
          onClick={() => {
            setStatus("");
            setSla("");
          }}
        >
          <span className="kpi-label">Total Routed</span>
          <strong>{summary.total ?? 0}</strong>
        </button>
        <button
          type="button"
          className={`kpi-card ${status === "Sent" ? "active" : ""}`}
          onClick={() => {
            setStatus(status === "Sent" ? "" : "Sent");
            setSla("");
          }}
        >
          <span className="kpi-label">Pending / Sent</span>
          <strong>{summary.pending ?? 0}</strong>
        </button>
        <button
          type="button"
          className={`kpi-card ${sla === "overdue" ? "active" : ""}`}
          onClick={() => {
            setSla(sla === "overdue" ? "" : "overdue");
            setStatus("");
          }}
        >
          <span className="kpi-label">SLA Overdue</span>
          <strong style={{ color: summary.overdue ? "var(--danger)" : undefined }}>
            {summary.overdue ?? 0}
          </strong>
        </button>
        <button
          type="button"
          className={`kpi-card ${status === "Accepted" ? "active" : ""}`}
          onClick={() => {
            setStatus(status === "Accepted" ? "" : "Accepted");
            setSla("");
          }}
        >
          <span className="kpi-label">Accepted</span>
          <strong>{summary.accepted ?? 0}</strong>
        </button>
        <button
          type="button"
          className={`kpi-card ${status === "Returned" ? "active" : ""}`}
          onClick={() => {
            setStatus(status === "Returned" ? "" : "Returned");
            setSla("");
          }}
        >
          <span className="kpi-label">Returned</span>
          <strong>{summary.returned ?? 0}</strong>
        </button>
        <button
          type="button"
          className={`kpi-card ${status === "Rerouted" ? "active" : ""}`}
          onClick={() => {
            setStatus(status === "Rerouted" ? "" : "Rerouted");
            setSla("");
          }}
        >
          <span className="kpi-label">Rerouted</span>
          <strong>{summary.rerouted ?? 0}</strong>
        </button>
      </div>

      <div className="toolbar-card">
        <div className="toolbar-row">
          <div className="search-input-wrap">
            <Search size={16} />
            <Input
              placeholder="Search company, code, contact, or reason..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          <Select
            aria-label="Filter by destination"
            value={destination}
            onChange={(e) => setDestination(e.target.value)}
          >
            <option value="">All destinations</option>
            {ROUTING_DESTINATIONS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Filter by segment"
            value={segment}
            onChange={(e) => setSegment(e.target.value)}
          >
            <option value="">All segments</option>
            {LEAD_SEGMENTS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Filter by status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="">All routing statuses</option>
            {ROUTING_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </Select>
          <label className="check-inline">
            <input
              type="checkbox"
              checked={mine}
              onChange={(e) => setMine(e.target.checked)}
            />
            <span>Mine only</span>
          </label>
        </div>
      </div>

      <div className="table-card">
        {list.isLoading ? (
          <div className="empty-pad">Loading routing queue...</div>
        ) : items.length === 0 ? (
          <EmptyState
            title="No routed leads yet"
            description="Route qualified leads from All Leads to Sales, Partnership, or Marketing."
          />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Lead</th>
                  <th>Segment & Need</th>
                  <th>Destination</th>
                  <th>Status & SLA</th>
                  <th>Reason / Notes</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <Link to={`/leads?record=${item.record_id}`} className="link-strong">
                        {item.company}
                      </Link>
                      <small className="cell-subtext">
                        {item.code} · {item.data?.contact || "No PIC"}
                      </small>
                    </td>
                    <td>
                      <Badge>{item.segment}</Badge>
                      <small className="cell-subtext">
                        {item.data?.leadType || "Company"} ·{" "}
                        {item.data?.primaryNeed || item.data?.programInterest || "—"}
                      </small>
                    </td>
                    <td>
                      <strong>{item.destination}</strong>
                      <small className="cell-subtext">
                        Assignee: {item.assigned_to_name || "Unassigned"} · By{" "}
                        {item.routed_by_name}
                      </small>
                    </td>
                    <td>
                      <Badge tone={routingTone(item.status)}>{item.status}</Badge>
                      <small className="cell-subtext">
                        {item.sla_overdue ? (
                          <span style={{ color: "var(--danger)", fontWeight: 600 }}>
                            <Clock size={12} /> SLA Overdue ({date(item.sla_due_at)})
                          </span>
                        ) : (
                          <>SLA: {date(item.sla_due_at)}</>
                        )}
                      </small>
                    </td>
                    <td>
                      <div style={{ maxWidth: 260 }}>
                        {item.reason || item.notes || "—"}
                      </div>
                    </td>
                    <td>
                      <div className="row-actions">
                        {writable && item.status !== "Accepted" && (
                          <Button
                            onClick={() => openAction(item, "accept")}
                          >
                            <CheckCircle2 size={14} /> Accept
                          </Button>
                        )}
                        {writable && (
                          <>
                            <Button
                              variant="secondary"
                              onClick={() => openAction(item, "reroute")}
                            >
                              <ArrowRightLeft size={14} /> Re-route
                            </Button>
                            <Button
                              variant="ghost"
                              onClick={() => openAction(item, "return")}
                            >
                              <RotateCcw size={14} /> Return
                            </Button>
                            <Button
                              variant="ghost"
                              onClick={() => openAction(item, "reject")}
                            >
                              <XCircle size={14} /> Reject
                            </Button>
                          </>
                        )}
                        <Button
                          variant="ghost"
                          onClick={() => setHistoryRecordId(item.record_id)}
                        >
                          <History size={14} />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {actionItem && (
        <Modal
          title={
            actionType === "accept"
              ? `Accept Lead · ${actionItem.company}`
              : actionType === "reroute"
                ? `Re-route Lead · ${actionItem.company}`
                : actionType === "return"
                  ? `Return to Marketing · ${actionItem.company}`
                  : `Reject Lead · ${actionItem.company}`
          }
          onClose={() => setActionItem(null)}
        >
          <form onSubmit={submitAction} className="form-stack">
            <FormError error={error} />
            {actionType === "accept" && (
              <>
                <label className="check-inline">
                  <input
                    type="checkbox"
                    checked={actAssignSelf}
                    onChange={(e) => setActAssignSelf(e.target.checked)}
                  />
                  <span>Assign lead ownership to me ({user?.name})</span>
                </label>
                {!actAssignSelf && (
                  <div className="field">
                    <label>Assign to PIC</label>
                    <Select
                      value={actAssignee}
                      onChange={(e) => setActAssignee(e.target.value)}
                    >
                      <option value="">Keep current owner</option>
                      {(catalog.data?.users || []).map((u: any) => (
                        <option key={u.id} value={u.id}>
                          {u.name} · {u.role}
                        </option>
                      ))}
                    </Select>
                  </div>
                )}
              </>
            )}
            {actionType === "reroute" && (
              <>
                <div className="field">
                  <label>
                    New Destination <span className="required">*</span>
                  </label>
                  <Select
                    value={actDest}
                    onChange={(e) => setActDest(e.target.value)}
                  >
                    {ROUTING_DESTINATIONS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="field">
                  <label>Assign to PIC (Optional)</label>
                  <Select
                    value={actAssignee}
                    onChange={(e) => setActAssignee(e.target.value)}
                  >
                    <option value="">Unassigned (Team Queue)</option>
                    {(catalog.data?.users || []).map((u: any) => (
                      <option key={u.id} value={u.id}>
                        {u.name} · {u.role}
                      </option>
                    ))}
                  </Select>
                </div>
              </>
            )}
            <div className="field">
              <label>
                Reason{" "}
                {["reroute", "return", "reject"].includes(actionType) && (
                  <span className="required">*</span>
                )}
              </label>
              <Input
                required={["reroute", "return", "reject"].includes(actionType)}
                value={actReason}
                onChange={(e) => setActReason(e.target.value)}
                placeholder={
                  actionType === "return"
                    ? "e.g. Budget belum jelas / nomor WA tidak aktif"
                    : actionType === "reroute"
                      ? "e.g. Masuk kategori B2C / Community"
                      : actionType === "reject"
                        ? "e.g. Duplicate / di luar cakupan program"
                        : "Optional acceptance note"
                }
              />
            </div>
            <div className="field">
              <label>Notes</label>
              <textarea
                rows={3}
                value={actNotes}
                onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setActNotes(e.target.value)}
                placeholder="Additional context for the team..."
              />
            </div>
            <div className="modal-actions">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setActionItem(null)}
              >
                Cancel
              </Button>
              <Button type="submit" busy={busy}>
                Confirm
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {historyRecordId && (
        <Modal
          title="Lead Routing History"
          onClose={() => setHistoryRecordId(null)}
        >
          {history.isLoading ? (
            <p>Loading history...</p>
          ) : (history.data?.events || []).length === 0 ? (
            <EmptyState title="No routing events" />
          ) : (
            <div className="timeline-list">
              {(history.data?.events || []).map((ev: any) => (
                <div key={ev.id} className="timeline-item">
                  <div>
                    <strong>
                      {ev.action.toUpperCase()} · {ev.from_destination || "—"} →{" "}
                      {ev.to_destination || "—"}
                    </strong>
                    <small className="cell-subtext">
                      Status: {ev.to_status} · By {ev.actor_name} ·{" "}
                      {date(ev.created_at)}
                    </small>
                    {ev.reason && <p style={{ marginTop: 4 }}>{ev.reason}</p>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}

const PARA_META: Record<
  ParaCategory,
  { label: string; desc: string; icon: React.ComponentType<any> }
> = {
  Projects: {
    label: "1. Projects",
    desc: "Active leads, proposals, MoUs & ongoing deals",
    icon: FolderKanban,
  },
  Areas: {
    label: "2. Areas",
    desc: "Ongoing ops, SOPs, finance & team standards",
    icon: Layers,
  },
  Resources: {
    label: "3. Resources",
    desc: "Reusable templates, decks, pitch & references",
    icon: BookOpen,
  },
  Archives: {
    label: "4. Archives",
    desc: "Closed Won, Closed Lost, exports & past years",
    icon: Archive,
  },
};

export function ParaFilesPage() {
  const { user } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const writable = user ? !["Viewer", "Analyst"].includes(user.role) : false;

  const [paraCategory, setParaCategory] = useState<string>("");
  const [paraPath, setParaPath] = useState<string>("");
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<any>(null);
  const [moveCat, setMoveCat] = useState<ParaCategory>("Projects");
  const [movePath, setMovePath] = useState("Projects/Sales");
  const [moveScope, setMoveScope] = useState("Sales");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();

  const params = new URLSearchParams();
  if (paraCategory) params.set("paraCategory", paraCategory);
  if (paraPath) params.set("paraPath", paraPath);
  if (q.trim()) params.set("q", q.trim());

  const query = useQuery({
    queryKey: ["para-files", params.toString()],
    queryFn: () => api(`/api/v1/drive/para?${params.toString()}`),
  });

  function openMove(f: any) {
    setEditing(f);
    const cat = (f.para_category as ParaCategory) || "Projects";
    setMoveCat(cat);
    setMovePath(f.para_path || PARA_FOLDER_PRESETS[cat][0]);
    setMoveScope(f.department_scope || "Shared");
    setError(undefined);
  }

  async function saveMove(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setBusy(true);
    setError(undefined);
    try {
      await api(`/api/v1/drive/files/${editing.id}/para`, {
        method: "PATCH",
        body: JSON.stringify({
          paraCategory: moveCat,
          paraPath: movePath.trim(),
          departmentScope: moveScope,
        }),
      });
      toast(`Moved "${editing.name}" to ${movePath}.`);
      setEditing(null);
      qc.invalidateQueries({ queryKey: ["para-files"] });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  const summary = query.data?.summary || {};
  const folders: any[] = query.data?.folders || [];
  const items: any[] = query.data?.items || [];

  return (
    <div className="page-stack">
      <div className="page-head">
        <div>
          <span className="eyebrow">COLLABORATION · TIAGO FORTE METHOD</span>
          <h1>PARA File Organizer</h1>
        </div>
      </div>

      <div className="kpi-grid">
        {PARA_CATEGORIES.map((cat) => {
          const meta = PARA_META[cat];
          const Icon = meta.icon;
          const countKey = cat.toLowerCase();
          return (
            <button
              key={cat}
              type="button"
              className={`kpi-card ${paraCategory === cat ? "active" : ""}`}
              onClick={() => {
                setParaCategory(paraCategory === cat ? "" : cat);
                setParaPath("");
              }}
            >
              <span className="kpi-label" style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <Icon size={15} /> {meta.label}
              </span>
              <strong>{summary[countKey] ?? 0}</strong>
              <small className="cell-subtext">{meta.desc}</small>
            </button>
          );
        })}
      </div>

      <div className="toolbar-card">
        <div className="toolbar-row">
          <div className="search-input-wrap">
            <Search size={16} />
            <Input
              placeholder="Search file name, PARA folder, or company..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          <Select
            aria-label="Filter by PARA folder"
            value={paraPath}
            onChange={(e) => setParaPath(e.target.value)}
          >
            <option value="">All PARA folders</option>
            {folders.map((fl) => (
              <option key={fl.para_path} value={fl.para_path}>
                {fl.para_path} ({fl.count})
              </option>
            ))}
          </Select>
          {(paraCategory || paraPath || q) && (
            <Button
              variant="secondary"
              onClick={() => {
                setParaCategory("");
                setParaPath("");
                setQ("");
              }}
            >
              Reset
            </Button>
          )}
        </div>
      </div>

      <div className="table-card">
        {query.isLoading ? (
          <div className="empty-pad">Loading PARA library...</div>
        ) : items.length === 0 ? (
          <EmptyState
            title="No files in this PARA bucket"
            description="Files uploaded to leads, potentials, documents, or exports are automatically organized here."
          />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>File</th>
                  <th>PARA Bucket & Folder</th>
                  <th>Scope</th>
                  <th>Linked Record</th>
                  <th>Uploaded</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {items.map((f) => (
                  <tr key={f.id}>
                    <td>
                      <strong>{f.name}</strong>
                      <small className="cell-subtext">
                        {(Number(f.byte_size) / 1024).toFixed(0)} KB · {f.category}
                      </small>
                    </td>
                    <td>
                      <Badge
                        tone={
                          f.para_category === "Projects"
                            ? "info"
                            : f.para_category === "Areas"
                              ? "success"
                              : f.para_category === "Resources"
                                ? "warning"
                                : "default"
                        }
                      >
                        {f.para_category}
                      </Badge>
                      <small className="cell-subtext">{f.para_path}</small>
                    </td>
                    <td>{f.department_scope || "Shared"}</td>
                    <td>
                      {f.record_id ? (
                        <Link
                          to={`/${f.record_type || "leads"}?record=${f.record_id}`}
                          className="link-strong"
                        >
                          {f.record_code} · {f.record_company}
                        </Link>
                      ) : (
                        <span className="muted">Workspace</span>
                      )}
                    </td>
                    <td>
                      {date(f.created_at)}
                      <small className="cell-subtext">{f.actor_name || "System"}</small>
                    </td>
                    <td>
                      <div className="row-actions">
                        <a
                          className="btn btn-secondary btn-sm"
                          href={`/api/v1/drive/files/${f.id}/download`}
                        >
                          <Download size={14} /> Download
                        </a>
                        {writable && (
                          <Button
                            variant="ghost"
                            onClick={() => openMove(f)}
                          >
                            <FolderInput size={14} /> Organize
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {editing && (
        <Modal
          title={`Organize File (PARA) · ${editing.name}`}
          onClose={() => setEditing(null)}
        >
          <form onSubmit={saveMove} className="form-stack">
            <FormError error={error} />
            <div className="field">
              <label>PARA Category</label>
              <Select
                value={moveCat}
                onChange={(e) => {
                  const nextCat = e.target.value as ParaCategory;
                  setMoveCat(nextCat);
                  setMovePath(PARA_FOLDER_PRESETS[nextCat][0]);
                }}
              >
                {PARA_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {PARA_META[c].label} — {PARA_META[c].desc}
                  </option>
                ))}
              </Select>
            </div>
            <div className="field">
              <label>Folder Path</label>
              <Input
                value={movePath}
                onChange={(e) => setMovePath(e.target.value)}
                list="para-folder-suggestions"
                required
              />
              <datalist id="para-folder-suggestions">
                {PARA_FOLDER_PRESETS[moveCat].map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
            </div>
            <div className="field">
              <label>Department Scope</label>
              <Select
                value={moveScope}
                onChange={(e) => setMoveScope(e.target.value)}
              >
                <option value="Shared">Shared</option>
                <option value="Sales">Sales</option>
                <option value="Partnership">Partnership</option>
                <option value="Marketing">Marketing</option>
              </Select>
            </div>
            <div className="modal-actions">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setEditing(null)}
              >
                Cancel
              </Button>
              <Button type="submit" busy={busy}>
                Save Location
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
