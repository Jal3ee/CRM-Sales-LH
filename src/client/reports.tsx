import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams, Link } from "react-router-dom";
import {
  BarChart3,
  Download,
  Search,
  Clock,
  Users,
  CheckCircle2,
  Wallet,
} from "lucide-react";
import { api, post, money, date } from "./api";
import { Input } from "./controls";
import { AdvancedFilters } from "./filters";
import {
  Button,
  Badge,
  StatusBadge,
  ErrorPanel,
  Skeleton,
  EmptyState,
  useToast,
  useDebounce,
} from "./ui";
import { getModule } from "../shared/modules";
export function ReportsPage() {
  const [params, setParams] = useSearchParams(),
    [search, setSearch] = useState(params.get("q") || ""),
    term = useDebounce(search),
    [busy, setBusy] = useState(false),
    toast = useToast();
  const filters = new URLSearchParams(params);
  filters.delete("record");
  if (term) filters.set("q", term);
  else filters.delete("q");
  const signature = filters.toString();
  const q = useQuery({
    queryKey: ["reports", signature],
    refetchInterval: 60_000,
    queryFn: () => api(`/api/v1/reports?${signature}`),
  });
  async function exportReport() {
    setBusy(true);
    try {
      const f = await post(
        "/api/v1/reports/export",
        Object.fromEntries(filters),
      );
      window.location.assign(`/api/v1/drive/files/${f.id}/download`);
      toast("Laporan disimpan di Google Drive.");
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">KINERJA TIM</span>
          <h1>Laporan Sales</h1>
          <p>
            Semua modul dan salesperson, dengan filter yang sama seperti data
            operasional.
          </p>
        </div>
        <Button variant="secondary" busy={busy} onClick={exportReport}>
          <Download size={16} />
          Ekspor laporan
        </Button>
      </div>
      <div className="search-field report-search">
        <Search size={16} />
        <Input
          aria-label="Cari dalam laporan"
          value={search}
          placeholder="Cari perusahaan, proyek, kode, atau kontak…"
          onChange={(e) => {
            setSearch(e.target.value);
            setParams(
              (p) => {
                e.target.value ? p.set("q", e.target.value) : p.delete("q");
                return p;
              },
              { replace: true },
            );
          }}
        />
      </div>
      <AdvancedFilters
        reports
        values={params}
        onApply={(patch) =>
          setParams((p) => {
            for (const [k, v] of Object.entries(patch))
              v ? p.set(k, v) : p.delete(k);
            return p;
          })
        }
      />
      {q.isPending ? (
        <Skeleton />
      ) : q.error ? (
        <ErrorPanel error={q.error} retry={() => q.refetch()} />
      ) : (
        <>
          <div className="report-metrics report-metrics--health">
            {[
              [Users, q.data.totals.records, "Record sesuai filter"],
              [CheckCircle2, q.data.totals.won, "Potential menjadi Deal"],
              [Clock, q.data.totals.overdue, "Potential melewati SLA"],
              [Clock, q.data.health?.stagnant || 0, "Potential stagnant"],
              [Clock, q.data.health?.rotten || 0, "Potential rotten"],
              [Wallet, money(q.data.totals.won_value), "Nilai Sales Deal"],
            ].map(([Icon, value, label]: any) => (
              <article className="report-metric" key={label}>
                <div>
                  <Icon size={18} />
                  <span>{label}</span>
                </div>
                <strong>{value}</strong>
              </article>
            ))}
          </div>
          {q.data.totals.outstanding !== null && (
            <p className="report-caption">
              Outstanding sesuai filter:{" "}
              <strong>{money(q.data.totals.outstanding)}</strong> · termasuk
              saldo awal legacy yang belum direkonsiliasi.
            </p>
          )}
          <section className="table-panel report-salespeople">
            <div className="section-heading">
              <div>
                <h2>Per salesperson</h2>
                <p className="muted small">
                  Atribusi berdasarkan pemilik record saat ini. Nilai deal
                  dihitung dari Sales Deal, bukan budget Potential.
                </p>
              </div>
              <Badge>{q.data.salespeople.length} salesperson</Badge>
            </div>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Salesperson</th>
                    <th>Leads</th>
                    <th>Potential</th>
                    <th>Deal</th>
                    <th>Lost</th>
                    <th>Rejected</th>
                    <th>Handover</th>
                    <th>SLA lewat</th>
                    <th>Stagnant</th>
                    <th>Rotten</th>
                    <th>Win rate</th>
                    <th>Nilai deal</th>
                    <th>Rata-rata cycle</th>
                  </tr>
                </thead>
                <tbody>
                  {q.data.salespeople.map((p: any) => (
                    <tr key={p.id}>
                      <td>
                        <strong>{p.name}</strong>
                        <small className="muted"> · {p.role}</small>
                      </td>
                      {[
                        "leads",
                        "potential",
                        "won",
                        "lost",
                        "rejected",
                        "handovers",
                        "overdue",
                        "stagnant",
                        "rotten",
                      ].map((k) => (
                        <td key={k}>{p[k]}</td>
                      ))}
                      <td>
                        {p.won + p.lost + p.rejected
                          ? `${Math.round((100 * p.won) / (p.won + p.lost + p.rejected))}%`
                          : "—"}
                      </td>
                      <td>{money(p.won_value)}</td>
                      <td>
                        {p.avg_cycle_hours ? `${p.avg_cycle_hours} jam` : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!q.data.salespeople.length && (
                <div className="report-empty">
                  Tidak ada data sesuai filter ini.
                </div>
              )}
            </div>
          </section>
          <div className="report-bento">
            {q.data.groups.map((g: any) => (
              <section className="panel report-module" key={g.module}>
                <div className="section-heading">
                  <h2>{getModule(g.module)?.label}</h2>
                  <Link to={`/${g.module}?${filters}`}>Lihat data →</Link>
                </div>
                {g.rows.map((r: any) => (
                  <div className="report-row" key={r.status}>
                    <StatusBadge status={r.status} />
                    <span className="report-bar">
                      <i
                        style={{
                          width: `${g.total ? (r.count / g.total) * 100 : 0}%`,
                        }}
                      />
                    </span>
                    <strong>{r.count}</strong>
                  </div>
                ))}
                {!g.rows.length && (
                  <p className="muted">Belum ada data sesuai filter.</p>
                )}
                <small className="muted">Total {g.total} record</small>
              </section>
            ))}
          </div>
          <section className="panel report-durations">
            <h2>Durasi tahap yang telah ditinggalkan</h2>
            <p className="muted small">
              Jam kalender, dihitung dari waktu masuk hingga perpindahan tahap.
              Tahap yang sedang berjalan ditampilkan sebagai SLA pada kanban.
            </p>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Tahap</th>
                    <th>Perpindahan</th>
                    <th>Rata-rata waktu</th>
                  </tr>
                </thead>
                <tbody>
                  {q.data.stages.map((s: any) => (
                    <tr key={s.stage}>
                      <td>{s.stage}</td>
                      <td>{s.transitions}</td>
                      <td>{s.avg_hours ?? "—"} jam</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <p className="report-caption">
            Periode memakai{" "}
            {
              (
                {
                  entered: "tanggal masuk sistem",
                  closed: "tanggal closed",
                  handover: "tanggal handover",
                  updated: "tanggal pembaruan",
                } as any
              )[q.data.dateBasis]
            }
            . Filter berlaku pada cohort record. Win rate = Deal ÷ (Deal + Lost
            + Rejected). Diperbarui {date(q.data.generatedAt)}.
          </p>
        </>
      )}
    </div>
  );
}
