import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  BarChart3,
  TrendingUp,
  BadgeCheck,
  AlertTriangle,
  Users,
  ArrowUpRight,
} from "lucide-react";
import { api, money } from "./api";
import { Select } from "./controls";
import { Stat } from "./stat";
import { Badge, ErrorPanel, Skeleton, Avatar } from "./ui";

export function AnalyticsPage() {
  const [owner, setOwner] = useState("");
  const catalog = useQuery({
    queryKey: ["catalog"],
    queryFn: () => api("/api/v1/catalog"),
    staleTime: 60_000,
  });
  const query = owner ? `?owner=${encodeURIComponent(owner)}` : "";
  const q = useQuery({
    queryKey: ["analytics-simple", owner],
    queryFn: () => api(`/api/v1/reports${query}`),
    refetchInterval: 60_000,
  });

  const salespeople: Array<{ id: string; name: string; role: string }> =
    catalog.data?.salespeople || catalog.data?.users || [];

  const data = q.data;
  const groups: any[] = data?.groups || [];
  const leadsGroup = groups.find((g) => g.module === "leads");
  const outboundGroup = groups.find((g) => g.module === "outbound");
  const potentialGroup = groups.find((g) => g.module === "potential");
  const dealsGroup = groups.find((g) => g.module === "deals");

  const potentialStages: Array<{ status: string; count: number; value: string }> =
    potentialGroup?.rows || [];
  const maxStageCount = Math.max(
    1,
    ...potentialStages.map((s) => Number(s.count || 0)),
  );
  const potentialTotalValue = potentialStages.reduce(
    (sum, s) => sum + Number(s.value || 0),
    0,
  );

  const people: any[] = data?.salespeople || [];
  const totalWon = Number(data?.totals?.won || 0);
  const totalClosed = people.reduce(
    (sum, p) =>
      sum + Number(p.won || 0) + Number(p.lost || 0) + Number(p.rejected || 0),
    0,
  );
  const winRate =
    totalClosed > 0 ? `${Math.round((totalWon / totalClosed) * 100)}%` : "0%";
  const weeklyStats: any[] = data?.weeklyStats || [];

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">INSIGHTS</span>
          <h1>Analytics</h1>
        </div>
        <div className="inline-actions" style={{ gap: 10, flexWrap: "wrap" }}>
          <Select
            aria-label="Filter salesperson"
            value={owner}
            onChange={(e) => setOwner(e.target.value)}
          >
            <option value="">All Salespeople</option>
            {salespeople.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} ({u.role})
              </option>
            ))}
          </Select>
          <Link className="button secondary" to="/reports">
            Detailed Reports <ArrowUpRight size={15} />
          </Link>
        </div>
      </div>

      {q.isPending ? (
        <Skeleton rows={7} />
      ) : q.error ? (
        <ErrorPanel error={q.error} retry={() => q.refetch()} />
      ) : (
        <>
          <div className="stats-grid">
            <Stat
              icon={Users}
              value={leadsGroup?.total || 0}
              label="All Leads"
              note={`${outboundGroup?.total || 0} outbound`}
            />
            <Stat
              icon={TrendingUp}
              value={potentialGroup?.total || 0}
              label="Potential Pipeline"
              note={money(potentialTotalValue)}
            />
            <Stat
              icon={BadgeCheck}
              value={money(data.totals?.won_value || 0)}
              label="Won Deals"
              note={`${dealsGroup?.total || totalWon} deals · ${winRate} win rate`}
            />
            <Stat
              icon={AlertTriangle}
              value={Number(data.totals?.overdue || 0)}
              label="Overdue SLA"
              note={`${Number(data.health?.stagnant || 0)} stagnant · ${Number(data.health?.rotten || 0)} rotten`}
            />
          </div>

          <div className="dashboard-grid" style={{ marginTop: 18 }}>
            <section className="panel">
              <div className="section-heading">
                <div>
                  <span className="section-kicker">PIPELINE</span>
                  <h2>Potential by Stage</h2>
                </div>
                <BarChart3 size={18} />
              </div>
              {potentialStages.length === 0 ? (
                <p className="muted">No Potential data yet.</p>
              ) : (
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 12,
                    marginTop: 8,
                  }}
                >
                  {potentialStages.map((s) => {
                    const pct = Math.round(
                      (Number(s.count || 0) / maxStageCount) * 100,
                    );
                    return (
                      <div key={s.status}>
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            fontSize: 13,
                            marginBottom: 4,
                            gap: 8,
                          }}
                        >
                          <strong>{s.status}</strong>
                          <span className="muted">
                            {s.count} · {money(s.value || 0)}
                          </span>
                        </div>
                        <div
                          style={{
                            height: 8,
                            borderRadius: 999,
                            background: "var(--inset)",
                            overflow: "hidden",
                          }}
                        >
                          <div
                            style={{
                              width: `${pct}%`,
                              height: "100%",
                              background: "var(--brand)",
                              borderRadius: 999,
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="table-panel">
              <div className="section-heading">
                <div>
                  <span className="section-kicker">TREND</span>
                  <h2>Last 7 Weeks</h2>
                </div>
                <Badge>{weeklyStats.length} weeks</Badge>
              </div>
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Week</th>
                      <th className="numeric">Potentials</th>
                      <th className="numeric">Won</th>
                      <th className="numeric">Deal Value</th>
                    </tr>
                  </thead>
                  <tbody>
                    {weeklyStats.map((w) => (
                      <tr key={w.week_key}>
                        <td>
                          <strong>{w.week_key}</strong>
                        </td>
                        <td className="numeric">{w.total_potentials || 0}</td>
                        <td className="numeric">{w.won_count || 0}</td>
                        <td className="numeric money-cell">
                          {money(w.total_deal_value || 0)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>

          <section className="table-panel" style={{ marginTop: 18 }}>
            <div className="section-heading">
              <div>
                <span className="section-kicker">TEAM</span>
                <h2>Salesperson Summary</h2>
              </div>
              <Badge>{people.length} members</Badge>
            </div>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Salesperson</th>
                    <th className="numeric">Leads</th>
                    <th className="numeric">Potential</th>
                    <th className="numeric">Won</th>
                    <th className="numeric">Lost / Rejected</th>
                    <th className="numeric">Won Value</th>
                  </tr>
                </thead>
                <tbody>
                  {people.map((p) => (
                    <tr key={p.id}>
                      <td>
                        <span className="owner-cell">
                          <Avatar name={p.name} small />
                          <span>
                            <strong>{p.name}</strong>
                            <small className="cell-subtext">{p.role}</small>
                          </span>
                        </span>
                      </td>
                      <td className="numeric">{p.leads || 0}</td>
                      <td className="numeric">{p.potential || 0}</td>
                      <td className="numeric">{p.won || 0}</td>
                      <td className="numeric">
                        {Number(p.lost || 0) + Number(p.rejected || 0)}
                      </td>
                      <td className="numeric money-cell">
                        {money(p.won_value || 0)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
