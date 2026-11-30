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
          <section className="table-panel report-weekly-sql" style={{ marginBottom: 24 }}>
            <div className="section-heading">
              <div>
                <h2>Tabel Statistik Mingguan (Deal & Kualifikasi SQL CRM)</h2>
                <p className="muted small">
                  Konversi otomatis kriteria KPI Sales Spreadsheet ke struktur
                  CRM Potentials & Sales Deals per minggu (ISO Week).
                </p>
              </div>
              <Badge tone="success">
                {(q.data.weeklyStats || []).length} minggu tercatat
              </Badge>
            </div>
            <details className="callout" style={{ margin: "0 0 16px 0", cursor: "pointer" }}>
              <summary style={{ fontWeight: 600 }}>
                📘 Konversi Definisi SQL Spreadsheet → Otomasi Sistem CRM (Klik untuk detail kriteria)
              </summary>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
                  gap: 12,
                  marginTop: 12,
                  fontSize: 13,
                }}
              >
                <div className="workspace-item" style={{ margin: 0 }}>
                  <Badge tone="warning">1. SQL Submitted</Badge>
                  <p style={{ marginTop: 6 }}>
                    Otomatis dihitung saat Potential memenuhi kriteria CRM:
                  </p>
                  <ul style={{ paddingLeft: 18, margin: "6px 0" }}>
                    <li>
                      <strong>Funnel</strong> = <code>Decision</code> (atau sudah masuk tahap Handover)
                    </li>
                    <li>
                      <strong>Assigned to</strong> sudah terisi nama Salesperson (<code>owner_id</code> / Closer)
                    </li>
                    <li>
                      <strong>Tracking Stage</strong> minimal mencapai <code>Proposal Sent</code> (Proposal Sent, Negotiation, LOI, CS/MoU, Deal)
                    </li>
                    <li>
                      <strong>Source Tagged</strong> pada Lead/Potential
                    </li>
                    <li>
                      Tetap dihitung sebagai <em>SQL Submitted</em> walaupun Status Handover masih <code>Belum</code>.
                    </li>
                    <li>
                      <strong>Punishment Tracker (Non-Ideal)</strong>: Menyala otomatis bila terdapat <em>Rotten Days</em>, melewati SLA, atau kolom wajib A–N, V, Z (BANT, PIC, Kontak, Produk, Next Action & Tanggal) belum lengkap.
                    </li>
                  </ul>
                </div>
                <div className="workspace-item" style={{ margin: 0 }}>
                  <Badge tone="success">2. SQL Accepted</Badge>
                  <p style={{ marginTop: 6 }}>
                    Prospek SQL Submitted di mana BD/Closer sudah melakukan
                    approach awal (atau dijembatani QL):
                  </p>
                  <ul style={{ paddingLeft: 18, margin: "6px 0" }}>
                    <li>
                      Memenuhi syarat <strong>SQL Submitted</strong> di atas
                    </li>
                    <li>
                      <strong>Status Handover</strong> pada Potential minimal sudah diperbarui menjadi <code>Partial</code> (<em>Partial Handover</em>) atau <code>Full</code> (<em>Full Handover</em>)
                    </li>
                    <li>
                      Wajib disertai <strong>Konfirmasi Manager</strong> (pembaruan forecast) & <strong>Konfirmasi Lead</strong> (pengecekan Cycle Time Next Action & tanggalnya) langsung dari kartu Potential.
                    </li>
                  </ul>
                </div>
                <div className="workspace-item" style={{ margin: 0 }}>
                  <Badge tone="danger">3. SQL Rejected / Belum Kualifikasi</Badge>
                  <p style={{ marginTop: 6 }}>
                    Prospek belum memenuhi standar kebutuhan BD/Closer, Lead, atau Manager pada minggu tersebut:
                  </p>
                  <ul style={{ paddingLeft: 18, margin: "6px 0" }}>
                    <li>
                      <strong>Funnel</strong> masih <code>Prospect</code> (belum <code>Decision</code>), <strong>atau</strong>
                    </li>
                    <li>
                      <strong>Tracking Stage</strong> masih di bawah <code>Proposal Sent</code> (masih <code>Pre-Meeting</code> / <code>Initial Meeting</code>), <strong>atau</strong>
                    </li>
                    <li>
                      Ditutup dengan outcome <code>Rejected</code>.
                    </li>
                  </ul>
                </div>
              </div>
            </details>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Minggu (Week)</th>
                    <th className="numeric">Total Nilai Deal (Rp)</th>
                    <th className="numeric">Total Deal</th>
                    <th className="numeric">Avg Deal (Rp)</th>
                    <th className="numeric">Total Potential</th>
                    <th className="numeric">SQL Submitted</th>
                    <th className="numeric">SQL Accepted</th>
                    <th className="numeric">SQL Rejected</th>
                    <th className="numeric">Ideal / Punishment</th>
                    <th className="numeric">Konfirmasi Mgr / Lead</th>
                  </tr>
                </thead>
                <tbody>
                  {(q.data.weeklyStats || []).map((w: any) => {
                    const submitted = Number(w.sql_submitted || 0);
                    const accepted = Number(w.sql_accepted || 0);
                    const punishment = Number(w.sql_punishment || 0);
                    const idealCount = Math.max(0, submitted - punishment);
                    const acceptRate =
                      submitted > 0
                        ? `${Math.round((accepted / submitted) * 100)}%`
                        : "0%";
                    return (
                      <tr key={w.week_key}>
                        <td>
                          <strong>{w.week_key}</strong>
                          <small className="cell-subtext">
                            {date(w.week_start)} – {date(w.week_end)}
                          </small>
                        </td>
                        <td className="numeric money-cell">
                          <strong>{money(w.total_deal_value)}</strong>
                        </td>
                        <td className="numeric">
                          <strong>{w.total_deals}</strong> deal
                        </td>
                        <td className="numeric money-cell">
                          {Number(w.total_deals) > 0
                            ? money(w.avg_deal_value)
                            : "Rp0"}
                        </td>
                        <td className="numeric">{w.total_potentials}</td>
                        <td className="numeric">
                          <Badge tone={submitted > 0 ? "warning" : ""}>
                            {submitted} SQL
                          </Badge>
                        </td>
                        <td className="numeric">
                          <Badge tone={accepted > 0 ? "success" : ""}>
                            {accepted} Accepted ({acceptRate})
                          </Badge>
                        </td>
                        <td className="numeric">
                          <Badge tone={Number(w.sql_rejected) > 0 ? "danger" : ""}>
                            {w.sql_rejected}
                          </Badge>
                        </td>
                        <td className="numeric">
                          {submitted === 0 ? (
                            <span className="muted">—</span>
                          ) : punishment > 0 ? (
                            <Badge tone="danger">
                              {punishment} Punishment · {idealCount} Ideal
                            </Badge>
                          ) : (
                            <Badge tone="success">
                              ✓ {idealCount} Ideal (0 Rotten)
                            </Badge>
                          )}
                        </td>
                        <td className="numeric">
                          <small>
                            Mgr: <strong>{w.manager_confirmed}/{submitted}</strong> · Lead:{" "}
                            <strong>{w.lead_confirmed}/{submitted}</strong>
                          </small>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                {(q.data.weeklyStats || []).length > 0 && (
                  <tfoot>
                    {(() => {
                      const list: any[] = q.data.weeklyStats || [];
                      const sumDealVal = list.reduce(
                        (a, r) => a + Number(r.total_deal_value || 0),
                        0,
                      );
                      const sumDeals = list.reduce(
                        (a, r) => a + Number(r.total_deals || 0),
                        0,
                      );
                      const avgAll = sumDeals > 0 ? sumDealVal / sumDeals : 0;
                      const sumPot = list.reduce(
                        (a, r) => a + Number(r.total_potentials || 0),
                        0,
                      );
                      const sumSub = list.reduce(
                        (a, r) => a + Number(r.sql_submitted || 0),
                        0,
                      );
                      const sumAcc = list.reduce(
                        (a, r) => a + Number(r.sql_accepted || 0),
                        0,
                      );
                      const sumRej = list.reduce(
                        (a, r) => a + Number(r.sql_rejected || 0),
                        0,
                      );
                      const sumPun = list.reduce(
                        (a, r) => a + Number(r.sql_punishment || 0),
                        0,
                      );
                      const sumMgr = list.reduce(
                        (a, r) => a + Number(r.manager_confirmed || 0),
                        0,
                      );
                      const sumLead = list.reduce(
                        (a, r) => a + Number(r.lead_confirmed || 0),
                        0,
                      );
                      return (
                        <tr style={{ fontWeight: 700, borderTop: "2px solid var(--border)" }}>
                          <td>Total / Akumulasi</td>
                          <td className="numeric money-cell">
                            {money(String(sumDealVal.toFixed(2)))}
                          </td>
                          <td className="numeric">{sumDeals} deal</td>
                          <td className="numeric money-cell">
                            {sumDeals > 0
                              ? money(String(avgAll.toFixed(2)))
                              : "Rp0"}
                          </td>
                          <td className="numeric">{sumPot}</td>
                          <td className="numeric">{sumSub} SQL</td>
                          <td className="numeric">{sumAcc} Accepted</td>
                          <td className="numeric">{sumRej}</td>
                          <td className="numeric">
                            {sumPun > 0
                              ? `${sumPun} Punishment`
                              : "0 Punishment"}
                          </td>
                          <td className="numeric">
                            Mgr {sumMgr}/{sumSub} · Lead {sumLead}/{sumSub}
                          </td>
                        </tr>
                      );
                    })()}
                  </tfoot>
                )}
              </table>
              {!(q.data.weeklyStats || []).length && (
                <div className="report-empty">
                  Belum ada data mingguan untuk filter ini.
                </div>
              )}
            </div>
          </section>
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
