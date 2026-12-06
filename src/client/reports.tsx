import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams, Link } from "react-router-dom";
import {
  Download,
  Search,
  Clock,
  Users,
  CheckCircle2,
  Wallet,
} from "lucide-react";
import { api, downloadBlob, today, money, date } from "./api";
import { Input, Select } from "./controls";
import { AdvancedFilters } from "./filters";
import {
  Button,
  Badge,
  Avatar,
  StatusBadge,
  ErrorPanel,
  Skeleton,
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
  const catalog = useQuery({
    queryKey: ["catalog"],
    queryFn: () => api("/api/v1/catalog"),
    staleTime: 60_000,
  });
  const salespeople: Array<{
    id: string;
    name: string;
    role: string;
    active?: boolean;
  }> = catalog.data?.salespeople || catalog.data?.users || [];
  const selectedOwner = params.get("owner") || "";
  function setOwnerFilter(ownerId: string) {
    setParams(
      (p) => {
        if (ownerId) p.set("owner", ownerId);
        else p.delete("owner");
        return p;
      },
      { replace: true },
    );
  }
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
      await downloadBlob(
        "/api/v1/reports/export-xlsx",
        Object.fromEntries(filters),
        `sales-report-${today()}.xlsx`,
      );
      toast("Report exported.");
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
          <span className="eyebrow">ANALYTICS</span>
          <h1>Reports</h1>
        </div>
        <Button variant="secondary" busy={busy} onClick={exportReport}>
          <Download size={16} />
          Export Excel
        </Button>
      </div>
      <div className="report-top-controls">
        <div className="search-field report-search" style={{ margin: 0 }}>
          <Search size={16} />
          <Input
            aria-label="Search reports"
            value={search}
            placeholder="Search company, project, code, or contact…"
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
        <Select
          aria-label="Filter salesperson"
          value={selectedOwner}
          onChange={(e) => setOwnerFilter(e.target.value)}
        >
          <option value="">All Salespeople</option>
          {salespeople.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name} ({u.role})
            </option>
          ))}
        </Select>
      </div>
      {salespeople.length > 0 && (
        <div className="report-pic-bar" aria-label="Filter by salesperson">
          <button
            type="button"
            className={`report-pic-chip ${!selectedOwner ? "active" : ""}`}
            onClick={() => setOwnerFilter("")}
          >
            <Users size={13} />
            All
          </button>
          {salespeople.map((u) => (
            <button
              key={u.id}
              type="button"
              className={`report-pic-chip ${selectedOwner === u.id ? "active" : ""}`}
              onClick={() =>
                setOwnerFilter(selectedOwner === u.id ? "" : u.id)
              }
            >
              <Avatar name={u.name} small />
              <span>{u.name}</span>
              <small className="muted">{u.role}</small>
            </button>
          ))}
        </div>
      )}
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
              [Users, q.data.totals.records, "Filtered Records"],
              [CheckCircle2, q.data.totals.won, "Deals Won"],
              [Clock, q.data.totals.overdue, "Overdue SLA"],
              [Clock, q.data.health?.stagnant || 0, "Stagnant"],
              [Clock, q.data.health?.rotten || 0, "Rotten"],
              [Wallet, money(q.data.totals.won_value), "Won Value"],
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
              Outstanding balance:{" "}
              <strong>{money(q.data.totals.outstanding)}</strong> (includes
              unreconciled opening balances).
            </p>
          )}
          <section className="table-panel report-weekly-sql">
            <div className="section-heading">
              <div>
                <h2>
                  KPI Matrix
                  {selectedOwner &&
                    salespeople.find((u) => u.id === selectedOwner) &&
                    ` · ${salespeople.find((u) => u.id === selectedOwner)?.name}`}
                </h2>
              </div>
              <div className="inline-actions">
                <div className="view-toggle">
                  <button
                    type="button"
                    className={xAxisMode === "weeks" ? "active" : ""}
                    onClick={() => setXAxisMode("weeks")}
                  >
                    Last 7 Weeks
                  </button>
                  <button
                    type="button"
                    className={xAxisMode === "days7" ? "active" : ""}
                    onClick={() => setXAxisMode("days7")}
                  >
                    Last 7 Days
                  </button>
                </div>
              </div>
            </div>
            <details className="kpi-rules-box" style={{ cursor: "pointer" }}>
              <summary style={{ fontWeight: 600 }}>KPI Definitions (V3)</summary>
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
                  <Badge tone="warning">SQL Qualification</Badge>
                  <ul style={{ paddingLeft: 18, margin: "6px 0" }}>
                    <li>
                      <strong>SQL Submitted</strong>: Funnel <code>Decision</code>, assigned owner, stage ≥ <code>Proposal Sent</code>, source tagged.
                    </li>
                    <li>
                      <strong>SQL Accepted</strong>: Meets SQL Submitted + handover status <code>Partial</code> or <code>Full</code>.
                    </li>
                    <li>
                      <strong>SQL Rejected</strong>: Funnel <code>Prospect</code>, stage below <code>Proposal Sent</code>, or <code>Rejected</code> outcome.
                    </li>
                  </ul>
                </div>
                <div className="workspace-item" style={{ margin: 0 }}>
                  <Badge tone="success">Sales Cycle Time</Badge>
                  <ul style={{ paddingLeft: 18, margin: "6px 0" }}>
                    <li>
                      Median days from SQL Accepted / stage entry to Closed Won.
                    </li>
                    <li>
                      Target: <code>≤ 90 Days</code>.
                    </li>
                  </ul>
                </div>
                <div className="workspace-item" style={{ margin: 0 }}>
                  <Badge tone="success">Pipeline Hygiene</Badge>
                  <ul style={{ paddingLeft: 18, margin: "6px 0" }}>
                    <li>
                      <code>Compliant Active Opportunities ÷ Active Opportunities</code> (target <code>≥ 95%</code>).
                    </li>
                    <li>
                      Requires source tag, products, PIC contact, BANT, stage, next action, due date, and no rotten/overdue status.
                    </li>
                  </ul>
                </div>
              </div>
            </details>
            {(() => {
              const rawWeeks: any[] = (q.data.weeklyStats || []).slice(-7);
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
                  : null;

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

              return (
                <div className="table-scroll">
                  <table className="kpi-matrix-table">
                    <thead>
                      <tr>
                        <th className="kpi-col-param">KPI</th>
                        <th className="kpi-col-target">Target</th>
                        {cols.map((c: any) => (
                          <th key={c.week_key || c.day_key}>
                            {xAxisMode === "weeks" ? (
                              <>
                                <span>{c.week_key}</span>
                                <span className="kpi-head-sub">
                                  {date(c.week_start)} – {date(c.week_end)}
                                </span>
                              </>
                            ) : (
                              <>
                                <span>{c.day_label}</span>
                                <span className="kpi-head-sub">
                                  {c.week_key}
                                </span>
                              </>
                            )}
                          </th>
                        ))}
                        <th className="kpi-col-total">
                          <span>Total / Snapshot</span>
                          <span className="kpi-head-sub">7 Periods</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td className="kpi-col-param">
                          <span className="kpi-param-title">
                            Total Deal Value (Rp)
                          </span>
                          <span className="kpi-param-desc">
                            Closed won value
                          </span>
                        </td>
                        <td>
                          <Badge>Amount (Rp)</Badge>
                        </td>
                        {cols.map((c: any) => (
                          <td key={c.week_key || c.day_key}>
                            <span className="kpi-cell-main">
                              {money(c.total_deal_value)}
                            </span>
                          </td>
                        ))}
                        <td className="kpi-col-total">
                          <span className="kpi-cell-main">
                            {money(String(sumDealVal.toFixed(2)))}
                          </span>
                        </td>
                      </tr>

                      <tr>
                        <td className="kpi-col-param">
                          <span className="kpi-param-title">Total Deals</span>
                          <span className="kpi-param-desc">
                            Closed won count
                          </span>
                        </td>
                        <td>
                          <Badge>Count</Badge>
                        </td>
                        {cols.map((c: any) => (
                          <td key={c.week_key || c.day_key}>
                            <span className="kpi-cell-main">
                              {c.total_deals}
                            </span>
                          </td>
                        ))}
                        <td className="kpi-col-total">
                          <span className="kpi-cell-main">{sumDeals}</span>
                        </td>
                      </tr>

                      <tr>
                        <td className="kpi-col-param">
                          <span className="kpi-param-title">
                            Avg Deal Size (Rp)
                          </span>
                          <span className="kpi-param-desc">
                            Deal Value ÷ Deals
                          </span>
                        </td>
                        <td>
                          <Badge>Average (Rp)</Badge>
                        </td>
                        {cols.map((c: any) => (
                          <td key={c.week_key || c.day_key}>
                            <span className="kpi-cell-main">
                              {Number(c.total_deals) > 0
                                ? money(c.avg_deal_value)
                                : "Rp 0"}
                            </span>
                          </td>
                        ))}
                        <td className="kpi-col-total">
                          <span className="kpi-cell-main">
                            {sumDeals > 0
                              ? money(String(avgAll.toFixed(2)))
                              : "Rp 0"}
                          </span>
                        </td>
                      </tr>

                      <tr>
                        <td className="kpi-col-param">
                          <span className="kpi-param-title">Win Rate</span>
                          <span className="kpi-param-desc">
                            Deal ÷ (Deal + Lost + Rejected)
                          </span>
                        </td>
                        <td>
                          <Badge>Rate (%)</Badge>
                        </td>
                        {cols.map((c: any) => {
                          const w = Number(c.won_count || 0);
                          const l = Number(c.lost_count || 0);
                          const r = Number(c.rejected_outcome_count || 0);
                          const denom = w + l + r;
                          const pct =
                            denom > 0 ? Math.round((w * 100) / denom) : 0;
                          return (
                            <td key={c.week_key || c.day_key}>
                              <span className="kpi-cell-main">{pct}%</span>
                              <span className="kpi-cell-sub">
                                {w}W / {denom} closed
                              </span>
                            </td>
                          );
                        })}
                        <td className="kpi-col-total">
                          <span className="kpi-cell-main">{totalWinRate}</span>
                          <span className="kpi-cell-sub">
                            {sumWon}W / {totalWinDenom} closed
                          </span>
                        </td>
                      </tr>

                      <tr>
                        <td className="kpi-col-param">
                          <span className="kpi-param-title">
                            Sales Cycle Time
                          </span>
                          <span className="kpi-param-desc">
                            Median days: SQL Accepted → Closed
                          </span>
                        </td>
                        <td>
                          <Badge tone="success">≤ 90 Days</Badge>
                        </td>
                        {cols.map((c: any) => {
                          const rawMed =
                            c.snapshot_cycle_median_days ??
                            c.cohort_cycle_median_days;
                          const days =
                            rawMed !== null &&
                            rawMed !== undefined &&
                            rawMed !== ""
                              ? Number(rawMed)
                              : null;
                          const onTarget = days !== null && days <= 90;
                          return (
                            <td key={c.week_key || c.day_key}>
                              {days !== null ? (
                                <>
                                  <Badge tone={onTarget ? "success" : "danger"}>
                                    {days} Days
                                  </Badge>
                                  <span className="kpi-cell-sub">
                                    {onTarget ? "On Target" : "> 90 Days"}
                                  </span>
                                </>
                              ) : (
                                <>
                                  <span className="kpi-cell-main muted">—</span>
                                  <span className="kpi-cell-sub">
                                    0 closed
                                  </span>
                                </>
                              )}
                            </td>
                          );
                        })}
                        <td className="kpi-col-total">
                          {globalCycleDays !== null ? (
                            <>
                              <Badge
                                tone={
                                  globalCycleDays <= 90 ? "success" : "danger"
                                }
                              >
                                {globalCycleDays} Days
                              </Badge>
                              <span className="kpi-cell-sub">
                                {globalCycleDays <= 90
                                  ? "On Target"
                                  : "Over Target"}
                              </span>
                            </>
                          ) : (
                            <>
                              <span className="kpi-cell-main muted">—</span>
                              <span className="kpi-cell-sub">0 closed</span>
                            </>
                          )}
                        </td>
                      </tr>

                      <tr>
                        <td className="kpi-col-param">
                          <span className="kpi-param-title">
                            Pipeline Hygiene
                          </span>
                          <span className="kpi-param-desc">
                            Compliant Active ÷ Active Opp
                          </span>
                        </td>
                        <td>
                          <Badge tone="success">≥ 95%</Badge>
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
                            <td key={c.week_key || c.day_key}>
                              {pct !== null ? (
                                <>
                                  <Badge tone={achieved ? "success" : "danger"}>
                                    {pct}% ({comp}/{active})
                                  </Badge>
                                  <span className="kpi-cell-sub">
                                    {achieved ? "On Target" : "Below Target"}
                                  </span>
                                </>
                              ) : (
                                <>
                                  <span className="kpi-cell-main muted">—</span>
                                  <span className="kpi-cell-sub">0 active</span>
                                </>
                              )}
                            </td>
                          );
                        })}
                        <td className="kpi-col-total">
                          {globalHygienePct !== null ? (
                            <>
                              <Badge
                                tone={
                                  globalHygienePct >= 95 ? "success" : "danger"
                                }
                              >
                                {globalHygienePct}% ({globalCompliantOpp}/
                                {globalActiveOpp})
                              </Badge>
                              <span className="kpi-cell-sub">
                                {globalHygienePct >= 95
                                  ? "On Target"
                                  : "Below Target"}
                              </span>
                            </>
                          ) : (
                            <>
                              <span className="kpi-cell-main muted">—</span>
                              <span className="kpi-cell-sub">0 active</span>
                            </>
                          )}
                        </td>
                      </tr>

                      <tr>
                        <td className="kpi-col-param">
                          <span className="kpi-param-title">SQL Submitted</span>
                          <span className="kpi-param-desc">
                            Decision funnel & Stage ≥ Proposal Sent
                          </span>
                        </td>
                        <td>
                          <Badge tone="warning">Qualification</Badge>
                        </td>
                        {cols.map((c: any) => {
                          const sub = Number(c.sql_submitted || 0);
                          return (
                            <td key={c.week_key || c.day_key}>
                              <span className="kpi-cell-main">{sub} SQL</span>
                            </td>
                          );
                        })}
                        <td className="kpi-col-total">
                          <span className="kpi-cell-main">{sumSub} SQL</span>
                        </td>
                      </tr>

                      <tr>
                        <td className="kpi-col-param">
                          <span className="kpi-param-title">SQL Accepted</span>
                          <span className="kpi-param-desc">
                            BD/CL handover ≥ Partial / Full
                          </span>
                        </td>
                        <td>
                          <Badge tone="success">Handover</Badge>
                        </td>
                        {cols.map((c: any) => {
                          const sub = Number(c.sql_submitted || 0);
                          const acc = Number(c.sql_accepted || 0);
                          const rate =
                            sub > 0 ? `${Math.round((acc * 100) / sub)}%` : "0%";
                          return (
                            <td key={c.week_key || c.day_key}>
                              <span className="kpi-cell-main">{acc} SQL</span>
                              <span className="kpi-cell-sub">{rate} accepted</span>
                            </td>
                          );
                        })}
                        <td className="kpi-col-total">
                          <span className="kpi-cell-main">{sumAcc} SQL</span>
                          <span className="kpi-cell-sub">
                            {sumSub > 0
                              ? `${Math.round((sumAcc * 100) / sumSub)}%`
                              : "0%"}{" "}
                            accepted
                          </span>
                        </td>
                      </tr>

                      <tr>
                        <td className="kpi-col-param">
                          <span className="kpi-param-title">SQL Rejected</span>
                          <span className="kpi-param-desc">
                            Stage &lt; Proposal Sent or Prospect
                          </span>
                        </td>
                        <td>
                          <Badge>Filtered</Badge>
                        </td>
                        {cols.map((c: any) => (
                          <td key={c.week_key || c.day_key}>
                            <span className="kpi-cell-main">
                              {c.sql_rejected}
                            </span>
                          </td>
                        ))}
                        <td className="kpi-col-total">
                          <span className="kpi-cell-main">{sumRej}</span>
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
                <h2>By Salesperson</h2>
              </div>
              <Badge>{q.data.salespeople.length} users</Badge>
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
                    <th>Overdue</th>
                    <th>Stagnant</th>
                    <th>Rotten</th>
                    <th>Win Rate</th>
                    <th>Won Value</th>
                    <th>Avg Cycle</th>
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
                        {p.avg_cycle_hours ? `${p.avg_cycle_hours}h` : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!q.data.salespeople.length && (
                <div className="report-empty">No matching records.</div>
              )}
            </div>
          </section>
          <div className="report-bento">
            {q.data.groups.map((g: any) => (
              <section className="panel report-module" key={g.module}>
                <div className="section-heading">
                  <h2>{getModule(g.module)?.label}</h2>
                  <Link to={`/${g.module}?${filters}`}>Open →</Link>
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
                  <p className="muted">No matching records.</p>
                )}
                <small className="muted">Total: {g.total}</small>
              </section>
            ))}
          </div>
          <section className="panel report-durations">
            <h2>Completed Stage Durations</h2>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Stage</th>
                    <th>Transitions</th>
                    <th>Avg Duration</th>
                  </tr>
                </thead>
                <tbody>
                  {q.data.stages.map((s: any) => (
                    <tr key={s.stage}>
                      <td>{s.stage}</td>
                      <td>{s.transitions}</td>
                      <td>{s.avg_hours ?? "—"}h</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <p className="report-caption">
            Date basis:{" "}
            {
              (
                {
                  entered: "created date",
                  closed: "closed date",
                  handover: "handover date",
                  updated: "updated date",
                } as any
              )[q.data.dateBasis]
            }{" "}
            · Updated {date(q.data.generatedAt)}
          </p>
        </>
      )}
    </div>
  );
}
