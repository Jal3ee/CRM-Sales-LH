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
          ? "Backup hari ini sudah tersedia / sedang berjalan."
          : "Backup terenkripsi berhasil disimpan di Drive.",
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
          <h3>Backup database</h3>
          <p className="muted small">{q.data?.schedule || "Memuat jadwal…"}</p>
        </div>
        {user && ["Lead", "Manager"].includes(user.role) && (
          <Button variant="secondary" busy={busy} onClick={run}>
            Jalankan backup harian
          </Button>
        )}
      </div>
      <FormError error={error || q.error} />
      <p className="muted small">
        AES-256-GCM · 04_Backup Google Drive · sesi login tidak dipulihkan.
        Kunci pemulihan berada di environment server. Scheduler lokal berjalan
        saat komputer menyala dan akun Windows masuk.
      </p>
      {q.data && !q.data.keyReady && (
        <div className="callout warning">
          Kunci backup belum dikonfigurasi pada server.
        </div>
      )}
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th>Tanggal</th>
              <th>Status</th>
              <th>Record</th>
              <th>Ukuran</th>
              <th>Berkas</th>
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
                      Unduh terenkripsi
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
          <p className="report-empty">
            Belum ada backup. Jadwal harian akan menjalankan backup pertama.
          </p>
        )}
      </div>
    </section>
  );
}
