-- Calendar elapsed days (24 hours), independent from SLA and administrative edits.
CREATE INDEX record_events_activity_age ON crm_lh.record_events(record_id,created_at DESC) WHERE action='activity';
CREATE INDEX meetings_completed_age ON crm_lh.meetings(record_id,completed_at DESC) WHERE status='Completed';
CREATE INDEX proposals_sent_age ON crm_lh.proposals(record_id,sent_at DESC) WHERE sent_at IS NOT NULL;
CREATE VIEW crm_lh.opportunity_health AS
WITH thresholds AS (
 SELECT coalesce((SELECT (value::text)::int FROM crm_lh.settings WHERE key='pipeline.stagnantDays'),7) AS stagnant_threshold,
 coalesce((SELECT (value::text)::int FROM crm_lh.settings WHERE key='pipeline.rottenDays'),14) AS rotten_threshold
), ages AS (
 SELECT r.id, greatest(r.entered_at,
 (SELECT max(e.created_at) FROM crm_lh.record_events e WHERE e.record_id=r.id AND e.action='activity'),
 (SELECT max(m.completed_at) FROM crm_lh.meetings m WHERE m.record_id=r.id AND m.status='Completed'),
 (SELECT max(p.sent_at) FROM crm_lh.proposals p WHERE p.record_id=r.id)) AS last_activity_at,
 greatest(0,floor(extract(epoch FROM now()-coalesce(r.stage_entered_at,r.entered_at))/86400))::int AS stagnant_days
 FROM crm_lh.records r WHERE r.type='potential' AND r.outcome='open' AND r.archived_at IS NULL
), metrics AS (
 SELECT ages.*,greatest(0,floor(extract(epoch FROM now()-last_activity_at)/86400))::int AS rotten_days FROM ages
)
SELECT metrics.*,thresholds.*,stagnant_days>=stagnant_threshold AS stagnant,rotten_days>=rotten_threshold AS rotten
FROM metrics CROSS JOIN thresholds;
