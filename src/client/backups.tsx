import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, post, date } from "./api";
import { Button, Badge, FormError, useToast } from "./ui";
import { useAuth } from "./auth";
export function BackupsPanel() {
  const { user } = useAuth(),
    toast = useToast(),
    q = useQuery({
      queryKey: ["admin", "backups"],
      queryFn: () => api("/api/v1/admin/backups"),
    }),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<unknown>();
  async function run() {
    setBusy(true);
    setError(undefined);
    try {
      const result = await post("/api/v1/admin/backups");
      toast(
        result.alreadyScheduled
          ? "Today's backup is already available or running."
          : "Encrypted backup saved to Google Drive.",
      );
      q.refetch();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel backup-panel">
      <div className="section-heading">
        <div>
          <h3>Database Backups</h3>
          <p className="muted small">{q.data?.schedule || "Loading…"}</p>
        </div>
        {user && ["Lead", "Manager"].includes(user.role) && (
          <Button variant="secondary" busy={busy} onClick={run}>
            Run Backup Now
          </Button>
        )}
      </div>
      <FormError error={error || q.error} />
      {q.data && !q.data.keyReady && (
        <div className="callout warning">
          Backup encryption key is not configured on the server.
        </div>
      )}
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Status</th>
              <th>Records</th>
              <th>Size</th>
              <th>File</th>
            </tr>
          </thead>
          <tbody>
            {(q.data?.items || []).map((r: any) => (
              <tr key={r.id}>
                <td>{date(r.backup_day)}</td>
                <td>
                  <Badge
                    tone={
                      r.status === "completed"
                        ? "success"
                        : r.status === "failed"
                          ? "danger"
                          : "warning"
                    }
                  >
                    {r.status}
                  </Badge>
                  {r.error_code && <small>{r.error_code}</small>}
                </td>
                <td>{r.record_count ?? "—"}</td>
                <td>
                  {r.encrypted_bytes
                    ? `${Math.ceil(Number(r.encrypted_bytes) / 1024)} KB`
                    : "—"}
                </td>
                <td>
                  {r.file_id ? (
                    <a href={`/api/v1/drive/files/${r.file_id}/download`}>
                      Download
                    </a>
                  ) : (
                    "—"
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {q.data && !q.data.items.length && (
          <p className="report-empty">No backups recorded yet.</p>
        )}
      </div>
    </section>
  );
}
