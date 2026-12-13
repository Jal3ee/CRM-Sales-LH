-- Allow transaction-scoped seed_mode for backdated dummy datasets and safe dummy cleanup by app role.

CREATE OR REPLACE FUNCTION crm_lh.record_entry_metadata() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE zone text; moment timestamp;
BEGIN
 IF current_setting('crm.seed_mode', true) = 'on' THEN
  IF TG_OP='INSERT' AND NEW.entered_at IS NULL THEN
   SELECT value #>> '{}' INTO zone FROM crm_lh.settings WHERE key='workspace.timezone';
   NEW.entered_at=now(); moment=NEW.entered_at AT TIME ZONE coalesce(zone,'Asia/Makassar');
   NEW.entered_on=moment::date; NEW.entered_week=to_char(moment,'"W"IW'); NEW.entered_week_year=extract(isoyear FROM moment);
  END IF;
 ELSIF TG_OP='INSERT' THEN
  SELECT value #>> '{}' INTO zone FROM crm_lh.settings WHERE key='workspace.timezone';
  NEW.entered_at=now(); moment=NEW.entered_at AT TIME ZONE coalesce(zone,'Asia/Makassar');
  NEW.entered_on=moment::date; NEW.entered_week=to_char(moment,'"W"IW'); NEW.entered_week_year=extract(isoyear FROM moment);
 ELSE
  NEW.entered_at=OLD.entered_at; NEW.entered_on=OLD.entered_on; NEW.entered_week=OLD.entered_week; NEW.entered_week_year=OLD.entered_week_year;
 END IF;
 IF NEW.type='potential' THEN
  IF NEW.status IS NULL OR btrim(NEW.status)='' THEN RAISE EXCEPTION 'STAGE_REQUIRED' USING ERRCODE='23514'; END IF;
  IF NOT (NEW.data ? 'temperature') THEN NEW.data=jsonb_set(NEW.data,'{temperature}','"Cold"'); END IF;
  IF NOT (NEW.data ? 'funnel') THEN NEW.data=jsonb_set(NEW.data,'{funnel}','"Prospect"'); END IF;
 END IF;
 RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION crm_lh.capture_stage_history() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE actor uuid; source_name text; previous_at timestamptz; previous_stage text; previous_temp text; previous_outcome text; previous_owner uuid;
BEGIN
 IF NEW.type<>'potential' OR current_setting('crm.seed_mode', true) = 'on' THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' AND NEW.status IS NOT DISTINCT FROM OLD.status AND NEW.data->>'temperature' IS NOT DISTINCT FROM OLD.data->>'temperature' AND NEW.outcome IS NOT DISTINCT FROM OLD.outcome AND NEW.owner_id IS NOT DISTINCT FROM OLD.owner_id THEN RETURN NEW; END IF;
 actor=coalesce(nullif(current_setting('crm.actor_id',true),'')::uuid,NEW.created_by);
 source_name=coalesce(nullif(current_setting('crm.source',true),''),'system');
 IF TG_OP='UPDATE' THEN previous_at=OLD.stage_entered_at; previous_stage=OLD.status; previous_temp=OLD.data->>'temperature'; previous_outcome=OLD.outcome; previous_owner=OLD.owner_id; END IF;
 INSERT INTO crm_lh.stage_history(record_id,actor_id,from_stage,to_stage,from_temperature,to_temperature,from_outcome,to_outcome,from_owner,to_owner,source,reason,previous_entered_at,elapsed_seconds,sla_hours)
 VALUES(NEW.id,actor,previous_stage,NEW.status,previous_temp,coalesce(NEW.data->>'temperature','Cold'),previous_outcome,NEW.outcome,previous_owner,NEW.owner_id,source_name,coalesce(nullif(current_setting('crm.reason',true),''),NEW.data->>'closureReason',''),previous_at,CASE WHEN previous_at IS NOT NULL THEN greatest(0,extract(epoch FROM now()-previous_at)::bigint) ELSE NULL END,NEW.stage_sla_hours);
 RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION crm_lh.block_log_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('crm.seed_mode', true) = 'on' AND TG_TABLE_NAME IN ('stage_history', 'deal_amendments', 'handover_history') THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Action logs are append-only';
END $$;

CREATE OR REPLACE FUNCTION crm_lh.clear_dummy_records() RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = crm_lh, pg_temp
AS $$
DECLARE
  ids uuid[];
  inv_ids uuid[];
  deleted_count integer := 0;
BEGIN
  WITH RECURSIVE linked AS (
    SELECT id FROM crm_lh.records WHERE data->>'isDummy'='true'
    UNION
    SELECT r.id
    FROM crm_lh.records r
    JOIN linked l ON r.lead_id = l.id OR r.opportunity_id = l.id OR r.deal_id = l.id
  )
  SELECT coalesce(array_agg(id), ARRAY[]::uuid[]) INTO ids FROM linked;

  IF array_length(ids, 1) IS NULL THEN
    RETURN 0;
  END IF;

  PERFORM set_config('crm.seed_mode', 'on', true);

  SELECT coalesce(array_agg(id), ARRAY[]::uuid[]) INTO inv_ids
  FROM crm_lh.invoices WHERE record_id = ANY(ids);

  IF array_length(inv_ids, 1) IS NOT NULL THEN
    UPDATE crm_lh.allocations SET reversal_of = NULL WHERE invoice_id = ANY(inv_ids);
    DELETE FROM crm_lh.allocations WHERE invoice_id = ANY(inv_ids);
  END IF;

  DELETE FROM crm_lh.invoices WHERE record_id = ANY(ids);
  DELETE FROM crm_lh.deal_amendments WHERE deal_id = ANY(ids);
  DELETE FROM crm_lh.meetings WHERE record_id = ANY(ids);
  DELETE FROM crm_lh.proposals WHERE record_id = ANY(ids);
  DELETE FROM crm_lh.handover_history WHERE record_id = ANY(ids);
  DELETE FROM crm_lh.stage_history WHERE record_id = ANY(ids);
  DELETE FROM crm_lh.record_events WHERE record_id = ANY(ids);
  DELETE FROM crm_lh.import_keys WHERE record_id = ANY(ids);

  UPDATE crm_lh.files SET record_id = NULL WHERE record_id = ANY(ids);
  DELETE FROM crm_lh.notifications WHERE record_id = ANY(ids);
  UPDATE crm_lh.import_rows SET record_id = NULL WHERE record_id = ANY(ids);

  UPDATE crm_lh.records SET lead_id = NULL WHERE lead_id = ANY(ids);
  UPDATE crm_lh.records SET opportunity_id = NULL WHERE opportunity_id = ANY(ids);
  UPDATE crm_lh.records SET deal_id = NULL WHERE deal_id = ANY(ids);
  DELETE FROM crm_lh.records WHERE id = ANY(ids);
  GET DIAGNOSTICS deleted_count = ROW_COUNT;

  RETURN deleted_count;
END $$;

GRANT EXECUTE ON FUNCTION crm_lh.clear_dummy_records() TO crm_sales_lh_app;
SELECT crm_lh.clear_dummy_records();
