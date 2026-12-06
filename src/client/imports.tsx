import { Input, Select } from "./controls";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Upload,
  FileSpreadsheet,
  ArrowRight,
  CheckCircle2,
  History,
  Search,
  AlertTriangle,
} from "lucide-react";
import profiles from "../shared/import-profiles.json";
import { getModule } from "../shared/modules";
import type { ModuleKey } from "../shared/permissions";
import { useAuth } from "./auth";
import { api, date } from "./api";
import {
  Button,
  Modal,
  FormError,
  Badge,
  useToast,
  useDebounce,
  useConfirm,
} from "./ui";
type Row = {
  row: number;
  title: string;
  company: string;
  owner: string;
  amount: string | null;
  issues: string[];
  errors: string[];
  duplicate?: boolean;
  linkType?: ModuleKey;
  candidates?: any[];
  raw: Record<string, any>;
  data: Record<string, any>;
};
type Choice = { enabled: boolean; linkId: string; ownerId: string };
export function ImportButton({ module }: { module: string }) {
  const [open, setOpen] = useState(false);
  const { user } = useAuth();
  if (user?.accountType === "intern" || !(module in profiles)) return null;
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <Upload size={15} /> Import Excel
      </Button>
      {open && <ImportWizard module={module} onClose={() => setOpen(false)} />}
    </>
  );
}
function LinkPicker({
  row,
  value,
  onChange,
}: {
  row: Row;
  value: string;
  onChange: (value: string) => void;
}) {
  const [search, setSearch] = useState(""),
    term = useDebounce(search);
  const q = useQuery({
    queryKey: ["import-links", row.linkType, term],
    queryFn: () =>
      api(
        `/api/v1/records/${row.linkType}?q=${encodeURIComponent(term)}&limit=100`,
      ),
    enabled: !!row.linkType,
  });
  const merged = new Map<string, any>();
  for (const r of [...(row.candidates || []), ...(q.data?.items || [])])
    merged.set(r.id, r);
  const [remembered, setRemembered] = useState<any>(null);
  if (remembered) merged.set(remembered.id, remembered);
  return (
    <div className="import-link">
      <Input
        aria-label={`Search relation for row ${row.row}`}
        placeholder={`Search ${getModule(row.linkType!)?.label}…`}
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      <Select
        aria-label={`Relation for row ${row.row}`}
        value={value}
        onChange={(e) => {
          setRemembered(merged.get(e.target.value));
          onChange(e.target.value);
        }}
      >
        <option value="">Select linked record</option>
        {[...merged.values()].map((r) => (
          <option key={r.id} value={r.id}>
            {r.code} · {r.title}
          </option>
        ))}
      </Select>
      {q.error && (
        <small className="error-text">Failed to load records.</small>
      )}
    </div>
  );
}
function ImportWizard({
  module,
  onClose,
}: {
  module: string;
  onClose: () => void;
}) {
  const profile = (profiles as Record<string, any>)[module],
    { user } = useAuth(),
    client = useQueryClient(),
    toast = useToast();
  const [file, setFile] = useState<File | null>(null),
    [preview, setPreview] = useState<any>(null),
    [choices, setChoices] = useState<Record<number, Choice>>({}),
    [busy, setBusy] = useState(""),
    [error, setError] = useState<unknown>(null),
    [ack, setAck] = useState(false),
    [result, setResult] = useState<any>(null),
    [page, setPage] = useState(0),
    [detail, setDetail] = useState<Row | null>(null),
    [filter, setFilter] = useState(""),
    [search, setSearch] = useState(""),
    [owner, setOwner] = useState(user!.id),
    [tab, setTab] = useState("import");
  const history = useQuery({
    queryKey: ["import-history", module],
    queryFn: () => api(`/api/v1/imports/history?module=${module}`),
  });
  const catalog = useQuery({
    queryKey: ["legacy-catalog"],
    queryFn: () => api("/api/v1/imports/catalog?module=configuration"),
    enabled: module === "configuration",
  });
  const rows: Row[] = preview?.rows || [];
  function change(row: number, patch: Partial<Choice>) {
    setChoices((v) => ({ ...v, [row]: { ...v[row], ...patch } }));
    setAck(false);
  }
  const eligible = (r: Row, c: Choice) =>
    !r.duplicate && !r.errors.length && (!r.linkType || !!c?.linkId);
  const selected = rows.filter(
    (r) => choices[r.row]?.enabled && eligible(r, choices[r.row]),
  );
  const shown = rows.filter(
    (r) =>
      (!search ||
        `${r.title} ${r.row}`.toLowerCase().includes(search.toLowerCase())) &&
      (!filter ||
        (filter === "issues" && (r.issues.length || r.errors.length)) ||
        (filter === "selected" && choices[r.row]?.enabled)),
  );
  const pages = Math.max(1, Math.ceil(shown.length / 20)),
    current = Math.min(page, pages - 1);
  async function analyze() {
    if (!file) return;
    setBusy("preview");
    setError(null);
    setResult(null);
    try {
      const body = new FormData();
      body.set("file", file);
      const p = await api(`/api/v1/imports/preview?module=${module}`, {
        method: "POST",
        body,
      });
      setPreview(p);
      setChoices(
        Object.fromEntries(
          p.rows.map((r: Row) => [
            r.row,
            { enabled: false, linkId: "", ownerId: owner },
          ]),
        ),
      );
      setPage(0);
      setAck(false);
    } catch (e) {
      setError(e);
    } finally {
      setBusy("");
    }
  }
  async function commit() {
    if (!file || !preview) return;
    setBusy("commit");
    setError(null);
    try {
      const body = new FormData();
      body.set("file", file);
      body.set("acknowledge", String(ack));
      body.set(
        "decisions",
        JSON.stringify(
          selected.map((r) => ({
            row: r.row,
            ownerId: choices[r.row].ownerId,
            ...(choices[r.row].linkId ? { linkId: choices[r.row].linkId } : {}),
          })),
        ),
      );
      const r = await api(
        `/api/v1/imports/${preview.id}/commit?module=${module}`,
        { method: "POST", body },
      );
      setResult(r);
      toast(`${r.summary.imported} rows imported.`);
      await client.invalidateQueries();
    } catch (e) {
      setError(e);
    } finally {
      setBusy("");
    }
  }
  const confirm = useConfirm();
  async function close() {
    if (busy) return;
    if (
      preview &&
      !result &&
      selected.length &&
      !(await confirm({
        title: "Discard preview?",
        message: "Selected rows have not been imported.",
        confirmLabel: "Discard",
        danger: true,
      }))
    )
      return;
    onClose();
  }
  return (
    <Modal
      wide
      className="import-modal"
      title={`Import ${module === "configuration" ? "Configuration" : getModule(module as ModuleKey)?.label}`}
      onClose={close}
    >
      <div className="import-wizard">
        <div className="import-steps" aria-label="Import steps">
          {["Select File", "Review Rows", "Done"].map((s, i) => (
            <span
              key={s}
              className={(result ? 2 : preview ? 1 : 0) === i ? "active" : ""}
            >
              <b>{i + 1}</b>
              {s}
            </span>
          ))}
        </div>
        <div className="import-tabs">
          <Button
            variant={tab === "import" ? "" : "secondary"}
            onClick={() => setTab("import")}
          >
            Import
          </Button>
          <Button
            variant={tab === "history" ? "" : "secondary"}
            onClick={() => setTab("history")}
          >
            <History size={15} /> History
          </Button>
          {module === "configuration" && (
            <Button
              variant={tab === "catalog" ? "" : "secondary"}
              onClick={() => setTab("catalog")}
            >
              Legacy Catalog ({catalog.data?.items.length || 0})
            </Button>
          )}
        </div>
        <FormError error={error} />
        {tab === "history" ? (
          <>
            <FormError error={history.error} />
            {history.isPending ? (
              <p role="status">Loading history…</p>
            ) : !history.data?.items.length ? (
              <p>No import history.</p>
            ) : (
              <div className="import-history">
                {history.data.items.map((b: any) => (
                  <article key={b.id}>
                    <strong>{b.filename}</strong>
                    <small>
                      {date(b.created_at)} · {b.sheet} ·{" "}
                      {b.status === "committed" ? "Committed" : "Preview"}
                    </small>
                    <span>
                      {b.summary.imported ?? b.summary.rows ?? 0} rows{" "}
                      {b.status === "committed" ? "imported" : "previewed"}
                    </span>
                    <div>
                      {b.archive_file_id && (
                        <a
                          href={`/api/v1/drive/files/${b.archive_file_id}/download`}
                        >
                          Source file
                        </a>
                      )}
                      {b.report_file_id && (
                        <a
                          href={`/api/v1/drive/files/${b.report_file_id}/download`}
                        >
                          Review report
                        </a>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </>
        ) : tab === "catalog" ? (
          <>
            <p className="muted small">
              Reference-only legacy values; does not create user accounts or
              override active settings.
            </p>
            <FormError error={catalog.error} />
            <div className="import-catalog">
              {catalog.data?.items.map((r: any) => (
                <div key={`${r.category}:${r.label}`}>
                  <Badge>{r.category}</Badge>
                  <span>{r.label}</span>
                </div>
              ))}
            </div>
          </>
        ) : result ? (
          <div className="import-complete" role="status">
            <CheckCircle2 size={48} />
            <h2>Import Complete</h2>
            <p>
              {result.summary.imported} imported · {result.summary.duplicates}{" "}
              duplicates · {result.summary.notSelected} skipped.
            </p>
            <div className="table-tools">
              <a
                className="button secondary"
                href={`/api/v1/drive/files/${result.archiveFileId}/download`}
              >
                Source file
              </a>
              {result.reportFileId && (
                <a
                  className="button secondary"
                  href={`/api/v1/drive/files/${result.reportFileId}/download`}
                >
                  Review report
                </a>
              )}
              <Button onClick={onClose}>Done</Button>
            </div>
          </div>
        ) : !preview ? (
          <>
            <div className="import-format">
              <FileSpreadsheet size={28} />
              <div>
                <strong>{profile.sheet}</strong>
                <p>Header row {profile.headerRow}</p>
                <small>{profile.file}</small>
              </div>
            </div>
            <label className="import-upload">
              <Upload size={26} />
              <strong>Choose Excel file</strong>
              <span>.xlsx · max 10 MB</span>
              <Input
                type="file"
                accept=".xlsx"
                aria-label="Excel file to import"
                disabled={!!busy}
                onChange={(e) => {
                  setFile(e.target.files?.[0] || null);
                  setError(null);
                }}
              />
              {file && (
                <b>
                  {file.name} · {(file.size / 1024).toFixed(0)} KB
                </b>
              )}
            </label>
            <div className="form-actions">
              <Button variant="secondary" onClick={close}>
                Cancel
              </Button>
              <Button
                disabled={!file}
                busy={busy === "preview"}
                onClick={analyze}
              >
                Preview <ArrowRight size={16} />
              </Button>
            </div>
          </>
        ) : (
          <>
            <div className="import-summary">
              <div>
                <strong>{rows.length}</strong>
                <span>Rows</span>
              </div>
              <div>
                <strong>{preview.skipped}</strong>
                <span>Skipped</span>
              </div>
              <div>
                <strong>{preview.summary.errors}</strong>
                <span>Errors</span>
              </div>
              <div>
                <strong>{selected.length}</strong>
                <span>Selected</span>
              </div>
            </div>
            <div className="import-notice">
              <AlertTriangle size={18} />
              <span>
                {module === "receivables"
                  ? "Imported as opening balances; payments and taxes are not auto-generated."
                  : module === "configuration"
                    ? "Appends legacy reference items only."
                    : "Each selected row creates a new record."}
              </span>
            </div>
            <details>
              <summary>Detected columns · {preview.sheet}</summary>
              <div className="import-columns">
                {Object.entries(preview.columns).map(([col, label]) => (
                  <span key={col}>
                    <b>{col}</b> {String(label)}
                  </span>
                ))}
              </div>
            </details>
            <div className="import-controls">
              <label>
                Owner for all rows
                <Select
                  aria-label="Owner for all rows"
                  value={owner}
                  onChange={(e) => {
                    setOwner(e.target.value);
                    setChoices((v) =>
                      Object.fromEntries(
                        Object.entries(v).map(([k, c]) => [
                          k,
                          { ...c, ownerId: e.target.value },
                        ]),
                      ),
                    );
                    setAck(false);
                  }}
                >
                  {preview.users.map((u: any) => (
                    <option key={u.id} value={u.id}>
                      {u.name} (@{u.username})
                    </option>
                  ))}
                </Select>
              </label>
              <Button
                variant="secondary"
                onClick={() => {
                  setChoices((v) =>
                    Object.fromEntries(
                      rows.map((r) => [
                        r.row,
                        {
                          ...v[r.row],
                          linkId:
                            r.candidates?.length === 1
                              ? r.candidates[0].id
                              : v[r.row].linkId,
                        },
                      ]),
                    ),
                  );
                  setAck(false);
                }}
              >
                Auto-fill single matches
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  setChoices((v) =>
                    Object.fromEntries(
                      rows.map((r) => [
                        r.row,
                        { ...v[r.row], enabled: eligible(r, v[r.row]) },
                      ]),
                    ),
                  );
                  setAck(false);
                }}
              >
                Select all valid
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  setChoices((v) =>
                    Object.fromEntries(
                      Object.entries(v).map(([k, c]) => [
                        k,
                        { ...c, enabled: false },
                      ]),
                    ),
                  );
                  setAck(false);
                }}
              >
                Clear selection
              </Button>
            </div>
            <div className="table-tools">
              <div className="search-field">
                <Search size={15} />
                <Input
                  aria-label="Search rows"
                  placeholder="Search title or row #…"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(0);
                  }}
                />
              </div>
              <Select
                aria-label="Filter rows"
                value={filter}
                onChange={(e) => {
                  setFilter(e.target.value);
                  setPage(0);
                }}
              >
                <option value="">All rows</option>
                <option value="issues">With warnings / errors</option>
                <option value="selected">Selected</option>
              </Select>
            </div>
            <div className="import-table-wrap">
              <table className="import-table">
                <thead>
                  <tr>
                    <th>Select</th>
                    <th>Row / Record</th>
                    <th>Relation & Owner</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.slice(current * 20, current * 20 + 20).map((r) => (
                    <tr
                      key={r.row}
                      className={choices[r.row]?.enabled ? "selected" : ""}
                    >
                      <td>
                        <Input
                          type="checkbox"
                          aria-label={`Select row ${r.row}`}
                          disabled={!eligible(r, choices[r.row]) || !!busy}
                          checked={choices[r.row]?.enabled || false}
                          onChange={(e) =>
                            change(r.row, { enabled: e.target.checked })
                          }
                        />
                      </td>
                      <td>
                        <small>#{r.data.sourceRow || r.row}</small>
                        <strong>{r.title || "Untitled"}</strong>
                        <button
                          className="text-button"
                          onClick={() => setDetail(r)}
                        >
                          View raw row
                        </button>
                        {r.amount !== null && (
                          <small>
                            Rp {Number(r.amount).toLocaleString("id-ID")}
                          </small>
                        )}
                      </td>
                      <td>
                        {r.linkType && (
                          <LinkPicker
                            row={r}
                            value={choices[r.row]?.linkId || ""}
                            onChange={(v) =>
                              change(r.row, { linkId: v, enabled: false })
                            }
                          />
                        )}
                        <Select
                          aria-label={`Owner for row ${r.row}`}
                          value={choices[r.row]?.ownerId}
                          onChange={(e) =>
                            change(r.row, { ownerId: e.target.value })
                          }
                        >
                          {preview.users.map((u: any) => (
                            <option value={u.id} key={u.id}>
                              {u.name}
                            </option>
                          ))}
                        </Select>
                        {r.owner && <small>Sheet PIC: {r.owner}</small>}
                      </td>
                      <td>
                        {r.duplicate ? (
                          <Badge>Duplicate</Badge>
                        ) : r.errors.length ? (
                          <Badge tone="danger">Fix source</Badge>
                        ) : r.linkType && !choices[r.row]?.linkId ? (
                          <Badge tone="warning">Select relation</Badge>
                        ) : (
                          <Badge tone="success">Ready</Badge>
                        )}
                        {r.errors.map((s) => (
                          <p className="error-text small" key={s}>
                            {s}
                          </p>
                        ))}
                        {r.issues.length > 0 && (
                          <details>
                            <summary>{r.issues.length} warnings</summary>
                            {r.issues.map((s) => (
                              <p className="small" key={s}>
                                {s}
                              </p>
                            ))}
                          </details>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!shown.length && <p>No matching rows.</p>}
            </div>
            <div className="import-pagination">
              <span>
                {shown.length} rows · page {current + 1}/{pages}
              </span>
              <Button
                variant="secondary"
                disabled={current === 0}
                onClick={() => setPage(current - 1)}
              >
                Previous
              </Button>
              <Button
                variant="secondary"
                disabled={current >= pages - 1}
                onClick={() => setPage(current + 1)}
              >
                Next
              </Button>
            </div>
            <label className="import-ack">
              <Input
                type="checkbox"
                checked={ack}
                onChange={(e) => setAck(e.target.checked)}
              />
              Confirm import of {selected.length} selected rows.
            </label>
            <div className="form-actions">
              <Button
                variant="secondary"
                disabled={!!busy}
                onClick={() => {
                  setPreview(null);
                  setAck(false);
                  setError(null);
                }}
              >
                Change file
              </Button>
              <Button
                disabled={!ack || !selected.length}
                busy={busy === "commit"}
                onClick={commit}
              >
                {busy === "commit"
                  ? "Importing…"
                  : `Import ${selected.length} rows`}
              </Button>
            </div>
          </>
        )}
        {busy && (
          <p className="small muted" role="status">
            {busy === "preview"
              ? "Validating workbook…"
              : "Archiving and saving records…"}
          </p>
        )}
      </div>
      {detail && (
        <Modal
          title={`Raw data · row ${detail.data.sourceRow || detail.row}`}
          onClose={() => setDetail(null)}
        >
          <dl className="import-raw">
            {Object.entries(detail.raw).map(([col, v]) => (
              <div key={col}>
                <dt>
                  {col} · {v.label}
                </dt>
                <dd>
                  {v.formulaCacheMissing
                    ? "Cached formula value unavailable"
                    : String(v.value ?? "")}
                </dd>
              </div>
            ))}
          </dl>
        </Modal>
      )}
    </Modal>
  );
}
