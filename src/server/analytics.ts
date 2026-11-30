import { pool } from "./db";
import type { AuthUser } from "./context";
import { recordFilter } from "./query";
import { canFinance } from "../shared/permissions";
import { driveStatus } from "./drive";
export async function reportData(raw: Record<string, unknown>, user: AuthUser) {
  const { where, params, modules, f } = await recordFilter(raw, user);
  const grouped = (
    await pool.query(
      `SELECT r.type,r.status,count(*)::int AS count,coalesce(sum(r.amount),0)::text AS value FROM crm_lh.records r WHERE ${where} GROUP BY r.type,r.status ORDER BY r.type,r.status`,
      params,
    )
  ).rows;
  const people = (
    await pool.query(
      `SELECT u.id,u.name,u.role,
  count(*) FILTER(WHERE r.type='leads')::int AS leads,count(*) FILTER(WHERE r.type='potential')::int AS potential,
  count(*) FILTER(WHERE r.type='potential' AND r.outcome='won')::int AS won,
  count(*) FILTER(WHERE r.type='potential' AND r.outcome='lost')::int AS lost,
  count(*) FILTER(WHERE r.type='potential' AND r.outcome='rejected')::int AS rejected,
  count(*) FILTER(WHERE r.type='potential' AND r.handover_at IS NOT NULL)::int AS handovers,
  count(*) FILTER(WHERE r.type='potential' AND r.outcome='open' AND r.sla_due_at<now())::int AS overdue,
  count(*) FILTER(WHERE h.stagnant)::int AS stagnant,
  count(*) FILTER(WHERE h.rotten)::int AS rotten,
  coalesce(sum(r.amount) FILTER(WHERE r.type='deals' AND r.status<>'Cancelled'),0)::text AS won_value,
  round(avg(extract(epoch FROM r.closed_at-r.entered_at)/3600) FILTER(WHERE r.type='potential' AND r.outcome='won'),1)::text AS avg_cycle_hours
  FROM crm_lh.records r JOIN crm_lh.users u ON u.id=r.owner_id LEFT JOIN crm_lh.opportunity_health h ON h.id=r.id WHERE ${where} GROUP BY u.id,u.name,u.role ORDER BY u.name,u.id`,
      params,
    )
  ).rows;
  const stages = (
    await pool.query(
      `SELECT h.from_stage AS stage,count(*)::int AS transitions,round(avg(h.elapsed_seconds)/3600,1)::text AS avg_hours FROM crm_lh.stage_history h JOIN crm_lh.records r ON r.id=h.record_id WHERE ${where} AND h.from_stage IS NOT NULL AND h.from_stage IS DISTINCT FROM h.to_stage GROUP BY h.from_stage ORDER BY h.from_stage`,
      params,
    )
  ).rows;
  const totals = (
    await pool.query(
      `SELECT count(*)::int AS records,count(*) FILTER(WHERE r.type='potential' AND r.outcome='won')::int AS won,count(*) FILTER(WHERE r.type='potential' AND r.outcome='open' AND r.sla_due_at<now())::int AS overdue,coalesce(sum(r.amount) FILTER(WHERE r.type='deals' AND r.status<>'Cancelled'),0)::text AS won_value FROM crm_lh.records r WHERE ${where}`,
      params,
    )
  ).rows[0];
  let outstanding: string | null = null;
  if (canFinance(user.role) && user.accountType !== "intern")
    outstanding = (
      await pool.query(
        `SELECT coalesce(sum(r.amount-coalesce(a.settled,0)),0)::text AS value FROM crm_lh.records r LEFT JOIN(SELECT invoice_id,sum(amount) AS settled FROM crm_lh.allocations GROUP BY invoice_id)a ON a.invoice_id=r.id WHERE ${where} AND r.type='receivables' AND r.status IN ('Issued','Partially Paid','Legacy Opening')`,
        params,
      )
    ).rows[0].value;
  const weeklyRows = (
    await pool.query(
      `WITH base AS (
        SELECT
          r.*,
          coalesce(r.entered_week_year, extract(isoyear FROM r.entered_at AT TIME ZONE 'Asia/Makassar')::int) AS wy,
          coalesce(r.entered_week, to_char(r.entered_at AT TIME ZONE 'Asia/Makassar', '"W"IW')) AS wk,
          coalesce(h.rotten, false) AS is_rotten,
          coalesce(l.data->>'source', r.data->>'source', 'Tagged') AS lead_source
        FROM crm_lh.records r
        LEFT JOIN crm_lh.opportunity_health h ON h.id=r.id
        LEFT JOIN crm_lh.records l ON l.id=r.lead_id
        WHERE ${where} AND r.type IN ('potential','deals')
      ),
      classified AS (
        SELECT
          base.*,
          (wy::text || '-' || wk) AS week_key,
          (
            type='potential'
            AND outcome<>'rejected'
            AND (coalesce(data->>'funnel','')='Decision' OR coalesce(data->>'handoverStatus','Belum') IN ('Partial','Full') OR handover_at IS NOT NULL)
            AND (outcome='won' OR status IN ('Proposal Sent','Negotiation','LOI','CS/MoU','Deal'))
            AND owner_id IS NOT NULL
            AND btrim(coalesce(lead_source,''))<>''
          ) AS is_sql_submitted,
          (
            type='potential'
            AND outcome<>'rejected'
            AND (coalesce(data->>'funnel','')='Decision' OR coalesce(data->>'handoverStatus','Belum') IN ('Partial','Full') OR handover_at IS NOT NULL)
            AND (outcome='won' OR status IN ('Proposal Sent','Negotiation','LOI','CS/MoU','Deal'))
            AND owner_id IS NOT NULL
            AND (coalesce(data->>'handoverStatus','Belum') IN ('Partial','Full') OR handover_at IS NOT NULL)
          ) AS is_sql_accepted,
          (
            type='potential'
            AND (
              outcome='rejected'
              OR NOT (
                (coalesce(data->>'funnel','')='Decision' OR coalesce(data->>'handoverStatus','Belum') IN ('Partial','Full') OR handover_at IS NOT NULL)
                AND (outcome='won' OR status IN ('Proposal Sent','Negotiation','LOI','CS/MoU','Deal'))
                AND owner_id IS NOT NULL
              )
            )
          ) AS is_sql_rejected,
          (
            NOT is_rotten
            AND NOT (outcome='open' AND sla_due_at < now())
            AND amount IS NOT NULL AND amount > 0
            AND btrim(coalesce(data->>'authority',''))<>''
            AND btrim(coalesce(data->>'needs',''))<>''
            AND btrim(coalesce(data->>'timeline',''))<>''
            AND btrim(coalesce(data->>'contact',''))<>''
            AND btrim(coalesce(data->>'nextAction',''))<>''
            AND due_on IS NOT NULL
          ) AS is_ideal_crm
        FROM base
      )
      SELECT
        week_key,
        wy AS week_year,
        wk AS week_code,
        min((entered_at AT TIME ZONE 'Asia/Makassar')::date)::text AS week_start,
        max((entered_at AT TIME ZONE 'Asia/Makassar')::date)::text AS week_end,
        coalesce(sum(amount) FILTER(WHERE type='deals' AND status<>'Cancelled'),0)::text AS total_deal_value,
        count(*) FILTER(WHERE type='deals' AND status<>'Cancelled')::int AS total_deals,
        coalesce(round(avg(amount) FILTER(WHERE type='deals' AND status<>'Cancelled'),2),0)::text AS avg_deal_value,
        count(*) FILTER(WHERE type='potential')::int AS total_potentials,
        count(*) FILTER(WHERE is_sql_submitted)::int AS sql_submitted,
        count(*) FILTER(WHERE is_sql_accepted)::int AS sql_accepted,
        count(*) FILTER(WHERE is_sql_rejected)::int AS sql_rejected,
        count(*) FILTER(WHERE is_sql_submitted AND NOT is_ideal_crm)::int AS sql_punishment,
        count(*) FILTER(WHERE is_sql_submitted AND coalesce(data->>'sqlManagerConfirmedAt','')<>'')::int AS manager_confirmed,
        count(*) FILTER(WHERE is_sql_submitted AND coalesce(data->>'sqlLeadConfirmedAt','')<>'')::int AS lead_confirmed
      FROM classified
      GROUP BY week_key, wy, wk
      ORDER BY wy DESC, wk DESC
      LIMIT 52`,
      params,
    )
  ).rows;
  return {
    filters: f,
    weeklyStats: weeklyRows,
    groups: modules.map((module) => ({
      module,
      rows: grouped.filter(
        (r) => r.type === (module === "tracking" ? "potential" : module),
      ),
      total: grouped
        .filter(
          (r) => r.type === (module === "tracking" ? "potential" : module),
        )
        .reduce((n, r) => n + r.count, 0),
    })),
    salespeople: people,
    stages,
    totals: { ...totals, outstanding },
    health: (
      await pool.query(
        `SELECT count(*) FILTER(WHERE h.stagnant)::int AS stagnant,count(*) FILTER(WHERE h.rotten)::int AS rotten FROM crm_lh.records r JOIN crm_lh.opportunity_health h ON h.id=r.id WHERE ${where}`,
        params,
      )
    ).rows[0],
    dateBasis: f.dateField,
    generatedAt: new Date().toISOString(),
  };
}
export async function dashboardData(user: AuthUser) {
  const { params, where } = await recordFilter({}, user);
  const counts = await pool.query(
    `SELECT r.type,count(*)::int AS n FROM crm_lh.records r WHERE ${where} GROUP BY r.type`,
    params,
  );
  const pending = await pool.query(
    `SELECT r.*,u.name AS owner_name FROM crm_lh.records r JOIN crm_lh.users u ON u.id=r.owner_id WHERE ${where} AND r.type IN ('potential','tracking','documents') AND r.outcome='open' AND (r.due_on IS NOT NULL OR r.type='documents' OR r.sla_due_at<now()) ORDER BY r.due_on ASC NULLS LAST,r.updated_at DESC LIMIT 8`,
    params,
  );
  const recent = await pool.query(
    `SELECT e.id,e.summary,e.action,e.created_at,r.code,r.type,r.id AS record_id,u.name AS actor_name FROM crm_lh.record_events e JOIN crm_lh.records r ON r.id=e.record_id LEFT JOIN crm_lh.users u ON u.id=e.actor_id WHERE ${where} ORDER BY e.created_at DESC LIMIT 7`,
    params,
  );
  const won = await pool.query(
    `SELECT coalesce(sum(r.amount),0)::text AS amount FROM crm_lh.records r WHERE ${where} AND r.type='deals' AND r.status<>'Cancelled'`,
    params,
  );
  let receivables = null;
  if (canFinance(user.role) && user.accountType !== "intern")
    receivables = (
      await pool.query(
        `SELECT coalesce(sum(r.amount-coalesce(p.settled,0)),0)::text AS amount FROM crm_lh.records r LEFT JOIN(SELECT invoice_id,sum(amount) AS settled FROM crm_lh.allocations GROUP BY invoice_id)p ON p.invoice_id=r.id WHERE ${where} AND r.type='receivables' AND r.status IN ('Issued','Partially Paid','Legacy Opening')`,
        params,
      )
    ).rows[0].amount;
  return {
    counts: Object.fromEntries(counts.rows.map((r) => [r.type, r.n])),
    pending: pending.rows,
    recent: recent.rows,
    wonValue: won.rows[0].amount,
    receivables,
    drive: await driveStatus(),
  };
}
