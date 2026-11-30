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
    [xAxisMode, setXAxisMode] = useState<"weeks" | "days7">("weeks"),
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
                <h2>Tabel Statistik KPI Sales (Parameter di Sumbu Kiri × Mingguan / 7 Hari Terakhir di Sumbu X)</h2>
                <p className="muted small">
                  Parameter di sumbu Y (kiri) dan periode waktu di sumbu X (horizontal), dilengkapi Win Rate, Sales Cycle Time (Median Snapshot ≤90 Days), dan Pipeline Hygiene Compliance (Target ≥95%).
                </p>
              </div>
              <div className="inline-actions">
                <div className="view-toggle">
                  <button
                    type="button"
                    className={xAxisMode === "weeks" ? "active" : ""}
                    onClick={() => setXAxisMode("weeks")}
                  >
                    7 Minggu Terakhir (Week)
                  </button>
                  <button
                    type="button"
                    className={xAxisMode === "days7" ? "active" : ""}
                    onClick={() => setXAxisMode("days7")}
                  >
                    7 Hari Terakhir
                  </button>
                </div>
              </div>
            </div>
            <details className="callout" style={{ margin: "0 0 16px 0", cursor: "pointer" }}>
              <summary style={{ fontWeight: 600 }}>
                📘 Definisi & Rumus V3 Lock Maha: SQL, Sales Cycle Time (Median ≤90 Hari) & Pipeline Hygiene Compliance (≥95%)
              </summary>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))",
                  gap: 12,
                  marginTop: 12,
                  fontSize: 13,
                }}
              >
                <div className="workspace-item" style={{ margin: 0 }}>
                  <Badge tone="warning">1. SQL Submitted & Accepted</Badge>
                  <ul style={{ paddingLeft: 18, margin: "6px 0" }}>
                    <li>
                      <strong>SQL Submitted</strong>: Funnel = <code>Decision</code>, Assigned Salesperson terisi, Stage minimal <code>Proposal Sent</code>, Lead Source ter-tag (tetap Submitted walau Handover <code>Belum</code>).
                    </li>
                    <li>
                      <strong>SQL Accepted</strong>: Memenuhi SQL Submitted + Status Handover minimal <code>Partial</code> / <code>Full</code> (BD/Closer sudah approach).
                    </li>
                    <li>
                      <strong>SQL Rejected</strong>: Funnel masih <code>Prospect</code>, stage di bawah <code>Proposal Sent</code>, atau outcome <code>Rejected</code>.
                    </li>
                  </ul>
                </div>
                <div className="workspace-item" style={{ margin: 0 }}>
                  <Badge tone="success">2. Sales Cycle Time [V3 RULE]</Badge>
                  <ul style={{ paddingLeft: 18, margin: "6px 0" }}>
                    <li>
                      <strong>Bukan persentase</strong>, melainkan <strong>durasi (Days)</strong> dari SQL Accepted / masuk tahap hingga Closed (Won).
                    </li>
                    <li>
                      Menggunakan <strong>Median</strong> dari snapshot kumulatif SQL yang sudah Closed sampai periode tersebut (diurutkan dari tercepat ke terlama, nilai tengahnya diambil).
                    </li>
                    <li>
                      <strong>Target</strong>: <code>≤ 90 Days</code> (On Target).
                    </li>
                  </ul>
                </div>
                <div className="workspace-item" style={{ margin: 0 }}>
                  <Badge tone="success">3. Pipeline Hygiene Compliance [V3 Lock Maha]</Badge>
                  <ul style={{ paddingLeft: 18, margin: "6px 0" }}>
                    <li>
                      <strong>Rumus V3</strong>: <code>Active Opportunity Compliant CRM ÷ Total Active Opportunity</code> (Bukan potential ÷ active lead).
                    </li>
                    <li>
                      <strong>Target</strong>: <code>≥ 95%</code>.
                    </li>
                    <li>
                      <strong>CRM Mandatory Field Checklist (Lock Maha 8 Okt 2026)</strong>: Tanpa <em>Rotten Days</em>, tidak lewat SLA, All Leads dengan <em>Source Tagged</em>, dan CRM Potentials kolom A–N, V, Z terisi lengkap (Produk, PIC, WA/Email, BANT lengkap, Stage, Next Action & Tanggal). Jika tidak ideal → <em>Punishment Tracker</em> berlaku.
                    </li>
                  </ul>
                </div>
              </div>
            </details>
            {(() => {
              const rawWeeks: any[] = (q.data.weeklyStats || []).slice(0, 7).reverse();
              const rawDays: any[] = q.data.last7DaysStats || [];
              const cols: any[] = xAxisMode === "weeks" ? rawWeeks : rawDays;
              const gk = q.data.globalKpi || {};

              const sumDealVal = cols.reduce(
                (a, c) => a + Number(c.total_deal_value || 0),
                0,
              );
              const sumDeals = cols.reduce(
                (a, c) => a + Number(c.total_deals || 0),
                0,
              );
              const avgAll = sumDeals > 0 ? sumDealVal / sumDeals : 0;
              const sumWon = cols.reduce(
                (a, c) => a + Number(c.won_count || 0),
                0,
              );
              const sumLost = cols.reduce(
                (a, c) => a + Number(c.lost_count || 0),
                0,
              );
              const sumRejOut = cols.reduce(
                (a, c) => a + Number(c.rejected_outcome_count || 0),
                0,
              );
              const totalWinDenom = sumWon + sumLost + sumRejOut;
              const totalWinRate =
                totalWinDenom > 0
                  ? `${Math.round((sumWon * 100) / totalWinDenom)}%`
                  : "0%";

              const globalCycleDays =
                gk.global_cycle_median_days !== null &&
                gk.global_cycle_median_days !== undefined
                  ? Number(gk.global_cycle_median_days)
                  : null;
              const globalActiveOpp = Number(gk.active_opportunities || 0);
              const globalCompliantOpp = Number(
                gk.compliant_active_opportunities || 0,
              );
              const globalHygienePct =
                globalActiveOpp > 0
                  ? Math.round((globalCompliantOpp * 100) / globalActiveOpp)
                  : 100;

              const sumSub = cols.reduce(
                (a, c) => a + Number(c.sql_submitted || 0),
                0,
              );
              const sumAcc = cols.reduce(
                (a, c) => a + Number(c.sql_accepted || 0),
                0,
              );
              const sumRej = cols.reduce(
                (a, c) => a + Number(c.sql_rejected || 0),
                0,
              );
              const sumPun = cols.reduce(
                (a, c) => a + Number(c.sql_punishment || 0),
                0,
              );

              return (
                <div className="table-scroll">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th style={{ minWidth: 230, position: "sticky", left: 0, background: "var(--surface, #0e1e18)", zIndex: 2 }}>
                          Parameter KPI (Sumbu Y)
                        </th>
                        <th style={{ minWidth: 120 }}>Target / Rule</th>
                        {cols.map((c: any) => (
                          <th
                            key={c.week_key || c.day_key}
                            className="numeric"
                            style={{ minWidth: 145 }}
                          >
                            {xAxisMode === "weeks" ? (
                              <>
                                <strong>{c.week_key}</strong>
                                <small className="cell-subtext" style={{ display: "block", fontWeight: 400 }}>
                                  {date(c.week_start)} – {date(c.week_end)}
                                </small>
                              </>
                            ) : (
                              <>
                                <strong>{c.day_label}</strong>
                                <small className="cell-subtext" style={{ display: "block", fontWeight: 400 }}>
                                  {c.week_key}
                                </small>
                              </>
                            )}
                          </th>
                        ))}
                        <th className="numeric" style={{ minWidth: 165 }}>
                          Snapshot / Akumulasi
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td style={{ position: "sticky", left: 0, background: "var(--surface, #0e1e18)", zIndex: 1 }}>
                          <strong>Total Nilai Deal (Rp)</strong>
                        </td>
                        <td>
                          <small className="muted">Akumulasi Rp</small>
                        </td>
                        {cols.map((c: any) => (
                          <td key={c.week_key || c.day_key} className="numeric money-cell">
                            <strong>{money(c.total_deal_value)}</strong>
                          </td>
                        ))}
                        <td className="numeric money-cell">
                          <strong>{money(String(sumDealVal.toFixed(2)))}</strong>
                        </td>
                      </tr>

                      <tr>
                        <td style={{ position: "sticky", left: 0, background: "var(--surface, #0e1e18)", zIndex: 1 }}>
                          <strong>Total Deal</strong>
                        </td>
                        <td>
                          <small className="muted">Jumlah Deal</small>
                        </td>
                        {cols.map((c: any) => (
                          <td key={c.week_key || c.day_key} className="numeric">
                            <strong>{c.total_deals}</strong> deal
                          </td>
                        ))}
                        <td className="numeric">
                          <strong>{sumDeals}</strong> deal
                        </td>
                      </tr>

                      <tr>
                        <td style={{ position: "sticky", left: 0, background: "var(--surface, #0e1e18)", zIndex: 1 }}>
                          <strong>Avg Deal (Rp)</strong>
                        </td>
                        <td>
                          <small className="muted">Nilai ÷ Deal</small>
                        </td>
                        {cols.map((c: any) => (
                          <td key={c.week_key || c.day_key} className="numeric money-cell">
                            {Number(c.total_deals) > 0
                              ? money(c.avg_deal_value)
                              : "Rp0"}
                          </td>
                        ))}
                        <td className="numeric money-cell">
                          <strong>
                            {sumDeals > 0
                              ? money(String(avgAll.toFixed(2)))
                              : "Rp0"}
                          </strong>
                        </td>
                      </tr>

                      <tr>
                        <td style={{ position: "sticky", left: 0, background: "var(--surface, #0e1e18)", zIndex: 1 }}>
                          <strong>Win Rate</strong>
                          <small className="cell-subtext">
                            Deal ÷ (Deal + Lost + Rejected)
                          </small>
                        </td>
                        <td>
                          <Badge>Persentase (%)</Badge>
                        </td>
                        {cols.map((c: any) => {
                          const w = Number(c.won_count || 0);
                          const l = Number(c.lost_count || 0);
                          const r = Number(c.rejected_outcome_count || 0);
                          const denom = w + l + r;
                          const pct =
                            denom > 0 ? Math.round((w * 100) / denom) : null;
                          return (
                            <td key={c.week_key || c.day_key} className="numeric">
                              {pct !== null ? (
                                <>
                                  <strong>{pct}%</strong>
                                  <small className="cell-subtext">
                                    {w}W / {denom} closed
                                  </small>
                                </>
                              ) : (
                                <span className="muted">0% (0/0)</span>
                              )}
                            </td>
                          );
                        })}
                        <td className="numeric">
                          <strong>{totalWinRate}</strong>
                          <small className="cell-subtext">
                            {sumWon}W / {totalWinDenom} closed
                          </small>
                        </td>
                      </tr>

                      <tr>
                        <td style={{ position: "sticky", left: 0, background: "var(--surface, #0e1e18)", zIndex: 1 }}>
                          <strong>Sales Cycle Time</strong>
                          <small className="cell-subtext">
                            Median Durasi SQL Accepted → Closed (Snapshot)
                          </small>
                        </td>
                        <td>
                          <Badge tone="success">Target ≤ 90 Days</Badge>
                        </td>
                        {cols.map((c: any) => {
                          const rawMed =
                            c.snapshot_cycle_median_days ??
                            c.cohort_cycle_median_days;
                          const days =
                            rawMed !== null && rawMed !== undefined && rawMed !== ""
                              ? Number(rawMed)
                              : null;
                          const onTarget = days !== null && days <= 90;
                          return (
                            <td key={c.week_key || c.day_key} className="numeric">
                              {days !== null ? (
                                <Badge tone={onTarget ? "success" : "danger"}>
                                  {days} Days · {onTarget ? "On Target" : ">90d"}
                                </Badge>
                              ) : (
                                <span className="muted">0 Days (Belum ada closed)</span>
                              )}
                            </td>
                          );
                        })}
                        <td className="numeric">
                          {globalCycleDays !== null ? (
                            <Badge
                              tone={globalCycleDays <= 90 ? "success" : "danger"}
                            >
                              {globalCycleDays} Days →{" "}
                              {globalCycleDays <= 90 ? "On Target" : "Over Target"}
                            </Badge>
                          ) : (
                            <span className="muted">0 Days</span>
                          )}
                        </td>
                      </tr>

                      <tr>
                        <td style={{ position: "sticky", left: 0, background: "var(--surface, #0e1e18)", zIndex: 1 }}>
                          <strong>PIPELINE HYGIENE COMPLIANCE</strong>
                          <small className="cell-subtext">
                            Compliant Active Opp ÷ Total Active Opp (A–N, V, Z & 0 Rotten)
                          </small>
                        </td>
                        <td>
                          <Badge tone="success">Target ≥ 95%</Badge>
                        </td>
                        {cols.map((c: any) => {
                          const active = Number(c.active_opportunities || 0);
                          const comp = Number(
                            c.compliant_active_opportunities || 0,
                          );
                          const pct =
                            active > 0 ? Math.round((comp * 100) / active) : null;
                          const achieved = pct !== null && pct >= 95;
                          return (
                            <td key={c.week_key || c.day_key} className="numeric">
                              {pct !== null ? (
                                <>
                                  <Badge tone={achieved ? "success" : "danger"}>
                                    {pct}% ({comp}/{active})
                                  </Badge>
                                  <small className="cell-subtext">
                                    {achieved ? "Target tercapai" : "Belum tercapai"}
                                  </small>
                                </>
                              ) : (
                                <span className="muted">— (0 active)</span>
                              )}
                            </td>
                          );
                        })}
                        <td className="numeric">
                          <Badge
                            tone={globalHygienePct >= 95 ? "success" : "danger"}
                          >
                            {globalHygienePct}% ({globalCompliantOpp}/
                            {globalActiveOpp})
                          </Badge>
                          <small className="cell-subtext">
                            {globalHygienePct >= 95
                              ? "Target tercapai (≥95%)"
                              : "Belum tercapai (<95%)"}
                          </small>
                        </td>
                      </tr>

                      <tr>
                        <td style={{ position: "sticky", left: 0, background: "var(--surface, #0e1e18)", zIndex: 1 }}>
                          <strong>SQL Submitted</strong>
                          <small className="cell-subtext">
                            Funnel Decision + Stage ≥ Proposal Sent + Source Tagged
                          </small>
                        </td>
                        <td>
                          <small className="muted">Kualifikasi SQL</small>
                        </td>
                        {cols.map((c: any) => (
                          <td key={c.week_key || c.day_key} className="numeric">
                            <Badge tone={Number(c.sql_submitted) > 0 ? "warning" : ""}>
                              {c.sql_submitted} SQL
                            </Badge>
                          </td>
                        ))}
                        <td className="numeric">
                          <strong>{sumSub} SQL</strong>
                        </td>
                      </tr>

                      <tr>
                        <td style={{ position: "sticky", left: 0, background: "var(--surface, #0e1e18)", zIndex: 1 }}>
                          <strong>SQL Accepted</strong>
                          <small className="cell-subtext">
                            SQL Submitted + Status Handover min. Partial / Full
                          </small>
                        </td>
                        <td>
                          <small className="muted">Approach BD/CL</small>
                        </td>
                        {cols.map((c: any) => {
                          const sub = Number(c.sql_submitted || 0);
                          const acc = Number(c.sql_accepted || 0);
                          const rate =
                            sub > 0 ? `${Math.round((acc * 100) / sub)}%` : "0%";
                          return (
                            <td key={c.week_key || c.day_key} className="numeric">
                              <Badge tone={acc > 0 ? "success" : ""}>
                                {acc} ({rate})
                              </Badge>
                            </td>
                          );
                        })}
                        <td className="numeric">
                          <strong>{sumAcc} Accepted</strong>
                        </td>
                      </tr>

                      <tr>
                        <td style={{ position: "sticky", left: 0, background: "var(--surface, #0e1e18)", zIndex: 1 }}>
                          <strong>SQL Rejected / Belum Kualifikasi</strong>
                        </td>
                        <td>
                          <small className="muted">Belum memenuhi</small>
                        </td>
                        {cols.map((c: any) => (
                          <td key={c.week_key || c.day_key} className="numeric">
                            <Badge tone={Number(c.sql_rejected) > 0 ? "danger" : ""}>
                              {c.sql_rejected}
                            </Badge>
                          </td>
                        ))}
                        <td className="numeric">
                          <strong>{sumRej}</strong>
                        </td>
                      </tr>

                      <tr>
                        <td style={{ position: "sticky", left: 0, background: "var(--surface, #0e1e18)", zIndex: 1 }}>
                          <strong>Punishment Tracker (Non-Ideal)</strong>
                          <small className="cell-subtext">
                            SQL dengan Rotten Days / Kolom A–N, V, Z belum lengkap
                          </small>
                        </td>
                        <td>
                          <Badge tone="warning">Target 0 Punishment</Badge>
                        </td>
                        {cols.map((c: any) => {
                          const pun = Number(c.sql_punishment || 0);
                          return (
                            <td key={c.week_key || c.day_key} className="numeric">
                              <Badge tone={pun > 0 ? "danger" : "success"}>
                                {pun > 0 ? `⚠ ${pun} Punishment` : "✓ 0 (Ideal)"}
                              </Badge>
                            </td>
                          );
                        })}
                        <td className="numeric">
                          <Badge tone={sumPun > 0 ? "danger" : "success"}>
                            {sumPun > 0
                              ? `⚠ ${sumPun} Punishment`
                              : "✓ 0 Punishment"}
                          </Badge>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              );
            })()}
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
