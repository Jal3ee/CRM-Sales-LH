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
      `WITH week_series AS (
        SELECT
          d::date AS w_start,
          (d + interval '6 days')::date AS w_end,
          extract(isoyear FROM d)::int AS wy,
          to_char(d, '"W"IW') AS wk,
          to_char(d, 'IYYY-"W"IW') AS week_key
        FROM generate_series(
          date_trunc('week', (now() AT TIME ZONE 'Asia/Makassar'))::date - interval '6 weeks',
          date_trunc('week', (now() AT TIME ZONE 'Asia/Makassar'))::date,
          interval '1 week'
        ) AS d
      ),
      base AS (
        SELECT
          r.*,
          (r.entered_at AT TIME ZONE 'Asia/Makassar')::date AS entered_day,
          (
            coalesce(
              r.closed_at,
              CASE WHEN (r.data->>'dealOn') ~ '^\\d{4}-\\d{2}-\\d{2}$' THEN ((r.data->>'dealOn') || 'T12:00:00+08:00')::timestamptz END,
              r.entered_at
            ) AT TIME ZONE 'Asia/Makassar'
          )::date AS deal_day,
          (coalesce(r.closed_at, r.lost_at, r.rejected_at, r.updated_at) AT TIME ZONE 'Asia/Makassar')::date AS outcome_day,
          (coalesce(r.stage_entered_at, r.entered_at) AT TIME ZONE 'Asia/Makassar')::date AS sql_submit_day,
          (coalesce(r.handover_at, r.stage_entered_at, r.updated_at) AT TIME ZONE 'Asia/Makassar')::date AS sql_accept_day,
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
            AND btrim(coalesce(lead_source,''))<>''
            AND jsonb_typeof(coalesce(data->'products','[]'::jsonb))='array'
            AND jsonb_array_length(coalesce(data->'products','[]'::jsonb)) > 0
            AND amount IS NOT NULL AND amount > 0
            AND btrim(coalesce(data->>'authority',''))<>''
            AND btrim(coalesce(data->>'needs',''))<>''
            AND btrim(coalesce(data->>'timeline',''))<>''
            AND btrim(coalesce(data->>'contact',''))<>''
            AND (btrim(coalesce(data->>'phone',''))<>'' OR btrim(coalesce(data->>'email',''))<>'')
            AND btrim(coalesce(data->>'nextAction',''))<>''
            AND due_on IS NOT NULL
          ) AS is_ideal_crm,
          CASE
            WHEN type='potential' AND outcome='won' AND closed_at IS NOT NULL THEN
              greatest(
                0,
                round(
                  (extract(epoch FROM (closed_at - coalesce(handover_at, stage_entered_at, entered_at))) / 86400.0)::numeric,
                  1
                )
              )
            ELSE NULL
          END AS sql_cycle_days
        FROM base
      )
      SELECT
        ws.week_key,
        ws.wy AS week_year,
        ws.wk AS week_code,
        ws.w_start::text AS week_start,
        ws.w_end::text AS week_end,
        (SELECT coalesce(sum(c.amount),0)::text FROM classified c WHERE c.type='deals' AND c.status<>'Cancelled' AND c.deal_day BETWEEN ws.w_start AND ws.w_end) AS total_deal_value,
        (SELECT count(*)::int FROM classified c WHERE c.type='deals' AND c.status<>'Cancelled' AND c.deal_day BETWEEN ws.w_start AND ws.w_end) AS total_deals,
        (SELECT coalesce(round(avg(c.amount),2),0)::text FROM classified c WHERE c.type='deals' AND c.status<>'Cancelled' AND c.deal_day BETWEEN ws.w_start AND ws.w_end) AS avg_deal_value,
        (SELECT count(*)::int FROM classified c WHERE c.type='potential' AND c.entered_day BETWEEN ws.w_start AND ws.w_end) AS total_potentials,
        (SELECT count(*)::int FROM classified c WHERE c.type='potential' AND c.outcome='won' AND c.outcome_day BETWEEN ws.w_start AND ws.w_end) AS won_count,
        (SELECT count(*)::int FROM classified c WHERE c.type='potential' AND c.outcome='lost' AND c.outcome_day BETWEEN ws.w_start AND ws.w_end) AS lost_count,
        (SELECT count(*)::int FROM classified c WHERE c.type='potential' AND c.outcome='rejected' AND c.outcome_day BETWEEN ws.w_start AND ws.w_end) AS rejected_outcome_count,
        (SELECT count(*)::int FROM classified c WHERE c.type='potential' AND c.outcome='open' AND c.entered_day <= ws.w_end) AS active_opportunities,
        (SELECT count(*)::int FROM classified c WHERE c.type='potential' AND c.outcome='open' AND c.entered_day <= ws.w_end AND c.is_ideal_crm) AS compliant_active_opportunities,
        (SELECT count(*)::int FROM classified c WHERE c.is_sql_submitted AND c.sql_submit_day BETWEEN ws.w_start AND ws.w_end) AS sql_submitted,
        (SELECT count(*)::int FROM classified c WHERE c.is_sql_accepted AND c.sql_accept_day BETWEEN ws.w_start AND ws.w_end) AS sql_accepted,
        (SELECT count(*)::int FROM classified c WHERE c.is_sql_rejected AND (CASE WHEN c.outcome='rejected' THEN c.outcome_day ELSE c.entered_day END) BETWEEN ws.w_start AND ws.w_end) AS sql_rejected,
        (SELECT round((percentile_cont(0.5) WITHIN GROUP (ORDER BY c.sql_cycle_days))::numeric, 1)::text FROM classified c WHERE c.sql_cycle_days IS NOT NULL AND c.outcome_day <= ws.w_end) AS snapshot_cycle_median_days,
        (SELECT count(*)::int FROM classified c WHERE c.sql_cycle_days IS NOT NULL AND c.outcome_day <= ws.w_end) AS snapshot_closed_sql_count
      FROM week_series ws
      ORDER BY ws.w_start ASC`,
      params,
    )
  ).rows;
  const dailyRows = (
    await pool.query(
      `WITH days AS (
        SELECT generate_series(
          (now() AT TIME ZONE 'Asia/Makassar')::date - 6,
          (now() AT TIME ZONE 'Asia/Makassar')::date,
          interval '1 day'
        )::date AS day_date
      ),
      base AS (
        SELECT
          r.*,
          (r.entered_at AT TIME ZONE 'Asia/Makassar')::date AS entered_day,
          (
            coalesce(
              r.closed_at,
              CASE WHEN (r.data->>'dealOn') ~ '^\\d{4}-\\d{2}-\\d{2}$' THEN ((r.data->>'dealOn') || 'T12:00:00+08:00')::timestamptz END,
              r.entered_at
            ) AT TIME ZONE 'Asia/Makassar'
          )::date AS deal_day,
          (coalesce(r.closed_at, r.lost_at, r.rejected_at, r.updated_at) AT TIME ZONE 'Asia/Makassar')::date AS outcome_day,
          (coalesce(r.stage_entered_at, r.entered_at) AT TIME ZONE 'Asia/Makassar')::date AS sql_submit_day,
          (coalesce(r.handover_at, r.stage_entered_at, r.updated_at) AT TIME ZONE 'Asia/Makassar')::date AS sql_accept_day,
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
            AND btrim(coalesce(lead_source,''))<>''
            AND jsonb_typeof(coalesce(data->'products','[]'::jsonb))='array'
            AND jsonb_array_length(coalesce(data->'products','[]'::jsonb)) > 0
            AND amount IS NOT NULL AND amount > 0
            AND btrim(coalesce(data->>'authority',''))<>''
            AND btrim(coalesce(data->>'needs',''))<>''
            AND btrim(coalesce(data->>'timeline',''))<>''
            AND btrim(coalesce(data->>'contact',''))<>''
            AND (btrim(coalesce(data->>'phone',''))<>'' OR btrim(coalesce(data->>'email',''))<>'')
            AND btrim(coalesce(data->>'nextAction',''))<>''
            AND due_on IS NOT NULL
          ) AS is_ideal_crm,
          CASE
            WHEN type='potential' AND outcome='won' AND closed_at IS NOT NULL THEN
              greatest(
                0,
                round(
                  (extract(epoch FROM (closed_at - coalesce(handover_at, stage_entered_at, entered_at))) / 86400.0)::numeric,
                  1
                )
              )
            ELSE NULL
          END AS sql_cycle_days
        FROM base
      )
      SELECT
        d.day_date::text AS day_key,
        to_char(d.day_date, 'DD Mon') AS day_label,
        to_char(d.day_date, 'IYYY-"W"IW') AS week_key,
        (SELECT coalesce(sum(c.amount),0)::text FROM classified c WHERE c.type='deals' AND c.status<>'Cancelled' AND c.deal_day = d.day_date) AS total_deal_value,
        (SELECT count(*)::int FROM classified c WHERE c.type='deals' AND c.status<>'Cancelled' AND c.deal_day = d.day_date) AS total_deals,
        (SELECT coalesce(round(avg(c.amount),2),0)::text FROM classified c WHERE c.type='deals' AND c.status<>'Cancelled' AND c.deal_day = d.day_date) AS avg_deal_value,
        (SELECT count(*)::int FROM classified c WHERE c.type='potential' AND c.entered_day = d.day_date) AS total_potentials,
        (SELECT count(*)::int FROM classified c WHERE c.type='potential' AND c.outcome='won' AND c.outcome_day = d.day_date) AS won_count,
        (SELECT count(*)::int FROM classified c WHERE c.type='potential' AND c.outcome='lost' AND c.outcome_day = d.day_date) AS lost_count,
        (SELECT count(*)::int FROM classified c WHERE c.type='potential' AND c.outcome='rejected' AND c.outcome_day = d.day_date) AS rejected_outcome_count,
        (SELECT count(*)::int FROM classified c WHERE c.type='potential' AND c.outcome='open' AND c.entered_day <= d.day_date) AS active_opportunities,
        (SELECT count(*)::int FROM classified c WHERE c.type='potential' AND c.outcome='open' AND c.entered_day <= d.day_date AND c.is_ideal_crm) AS compliant_active_opportunities,
        (SELECT count(*)::int FROM classified c WHERE c.is_sql_submitted AND c.sql_submit_day = d.day_date) AS sql_submitted,
        (SELECT count(*)::int FROM classified c WHERE c.is_sql_accepted AND c.sql_accept_day = d.day_date) AS sql_accepted,
        (SELECT count(*)::int FROM classified c WHERE c.is_sql_rejected AND (CASE WHEN c.outcome='rejected' THEN c.outcome_day ELSE c.entered_day END) = d.day_date) AS sql_rejected,
        (SELECT round((percentile_cont(0.5) WITHIN GROUP (ORDER BY c.sql_cycle_days))::numeric, 1)::text FROM classified c WHERE c.sql_cycle_days IS NOT NULL AND c.outcome_day <= d.day_date) AS snapshot_cycle_median_days
      FROM days d
      ORDER BY d.day_date ASC`,
      params,
    )
  ).rows;
  const globalHygiene = (
    await pool.query(
      `SELECT
        count(*) FILTER(WHERE r.type='potential' AND r.outcome='open')::int AS active_opportunities,
        count(*) FILTER(
          WHERE r.type='potential' AND r.outcome='open'
          AND NOT coalesce(h.rotten, false)
          AND NOT (r.sla_due_at < now())
          AND btrim(coalesce(l.data->>'source', r.data->>'source', 'Tagged'))<>''
          AND jsonb_typeof(coalesce(r.data->'products','[]'::jsonb))='array'
          AND jsonb_array_length(coalesce(r.data->'products','[]'::jsonb)) > 0
          AND r.amount IS NOT NULL AND r.amount > 0
          AND btrim(coalesce(r.data->>'authority',''))<>''
          AND btrim(coalesce(r.data->>'needs',''))<>''
          AND btrim(coalesce(r.data->>'timeline',''))<>''
          AND btrim(coalesce(r.data->>'contact',''))<>''
          AND (btrim(coalesce(r.data->>'phone',''))<>'' OR btrim(coalesce(r.data->>'email',''))<>'')
          AND btrim(coalesce(r.data->>'nextAction',''))<>''
          AND r.due_on IS NOT NULL
        )::int AS compliant_active_opportunities,
        round(
          (percentile_cont(0.5) WITHIN GROUP (
            ORDER BY
              CASE
                WHEN r.type='potential' AND r.outcome='won' AND r.closed_at IS NOT NULL
                THEN greatest(0, extract(epoch FROM (r.closed_at - coalesce(r.handover_at, r.stage_entered_at, r.entered_at))) / 86400.0)
                ELSE NULL
              END
          ))::numeric,
          1
        )::text AS global_cycle_median_days
      FROM crm_lh.records r
      LEFT JOIN crm_lh.opportunity_health h ON h.id=r.id
      LEFT JOIN crm_lh.records l ON l.id=r.lead_id
      WHERE ${where}`,
      params,
    )
  ).rows[0];
  return {
    filters: f,
    weeklyStats: weeklyRows,
    last7DaysStats: dailyRows,
    globalKpi: globalHygiene,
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
