import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  FolderKanban,
  Layers,
  BookOpen,
  Archive,
  Download,
  FolderInput,
  Search,
} from "lucide-react";
import { Link } from "react-router-dom";
import { api, date } from "./api";
import { Badge, Button, EmptyState, FormError, Modal, useToast } from "./ui";
import { Input, Select } from "./controls";
import {
  PARA_CATEGORIES,
  PARA_FOLDER_PRESETS,
  type ParaCategory,
} from "../shared/crm-fields";
import { useAuth } from "./auth";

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
              <span
                className="kpi-label"
                style={{ display: "flex", gap: 6, alignItems: "center" }}
              >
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
                        {(Number(f.byte_size) / 1024).toFixed(0)} KB ·{" "}
                        {f.category}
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
                      <small className="cell-subtext">
                        {f.actor_name || "System"}
                      </small>
                    </td>
                    <td>
                      <div className="row-actions">
                        <a
                          className="button secondary"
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
