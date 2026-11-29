CREATE OR REPLACE FUNCTION crm_lh.pipeline_metadata() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE changed boolean; setting_key text; hours integer;
BEGIN
 IF NEW.type<>'potential' THEN
  IF TG_OP='UPDATE' AND NEW.owner_id IS DISTINCT FROM OLD.owner_id THEN NEW.handover_at=now(); END IF;
  RETURN NEW;
 END IF;
 IF NOT (NEW.data ? 'temperature') OR NEW.data->>'temperature'='Unknown' THEN NEW.data=jsonb_set(NEW.data,'{temperature}','"Cold"'); END IF;
 IF NEW.data->>'temperature' NOT IN ('Cold','Warm','Hot') THEN RAISE EXCEPTION 'TEMPERATURE_INVALID' USING ERRCODE='23514'; END IF;
 IF NEW.data->>'temperature' IN ('Warm','Hot') AND NOT (
  NEW.amount IS NOT NULL AND NEW.amount>0 AND
  coalesce(length(btrim(NEW.data->>'authority')),0)>0 AND
  coalesce(length(btrim(NEW.data->>'needs')),0)>0 AND
  coalesce(length(btrim(NEW.data->>'timeline')),0)>0
 ) THEN RAISE EXCEPTION 'BANT_REQUIRED' USING ERRCODE='23514'; END IF;
 IF TG_OP='UPDATE' AND NEW.owner_id IS DISTINCT FROM OLD.owner_id THEN NEW.handover_at=now(); END IF;
 IF NEW.outcome='won' THEN NEW.status='Deal';
 ELSIF NEW.outcome='lost' THEN NEW.status='Lost Deal';
 ELSIF NEW.outcome='rejected' THEN NEW.status='Rejected';
 ELSIF TG_OP='UPDATE' AND OLD.outcome<>'open' AND NEW.outcome='open' THEN NEW.status=coalesce(NEW.data->>'previousOpenStage','Pre-Meeting'); END IF;
 changed=TG_OP='INSERT';
 IF TG_OP='UPDATE' THEN changed=NEW.status IS DISTINCT FROM OLD.status; END IF;
 IF changed THEN
  NEW.stage_entered_at=now();
  setting_key=CASE NEW.status WHEN 'Pre-Meeting' THEN 'sla.preMeetingHours' WHEN 'Initial Meeting' THEN 'sla.initialMeetingHours' WHEN 'Proposal Sent' THEN 'sla.proposalHours' WHEN 'Negotiation' THEN 'sla.negotiationHours' WHEN 'LOI' THEN 'sla.loiHours' WHEN 'CS/MoU' THEN 'sla.contractHours' ELSE 'sla.defaultStageHours' END;
  SELECT (value::text)::integer INTO hours FROM crm_lh.settings WHERE key=setting_key;
  NEW.stage_sla_hours=coalesce(hours,72);
  NEW.sla_due_at=CASE WHEN NEW.outcome='open' THEN now()+make_interval(hours=>NEW.stage_sla_hours) ELSE NULL END;
 END IF;
 IF NEW.outcome<>'open' THEN
  IF TG_OP='INSERT' THEN NEW.closed_at=coalesce(NEW.closed_at,now());
  ELSIF NEW.outcome IS DISTINCT FROM OLD.outcome THEN NEW.closed_at=now(); END IF;
  IF NEW.outcome='lost' AND (TG_OP='INSERT' OR NEW.outcome IS DISTINCT FROM OLD.outcome) THEN NEW.lost_at=now(); END IF;
  IF NEW.outcome='rejected' AND (TG_OP='INSERT' OR NEW.outcome IS DISTINCT FROM OLD.outcome) THEN NEW.rejected_at=now(); END IF;
 ELSE
  NEW.closed_at=NULL;
 END IF;
 RETURN NEW;
END $$;

ALTER TABLE crm_lh.stage_history ADD COLUMN detail jsonb NOT NULL DEFAULT '{}';
CREATE OR REPLACE FUNCTION crm_lh.stage_history_version() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE snapshot crm_lh.records%ROWTYPE;
BEGIN
 SELECT * INTO snapshot FROM crm_lh.records WHERE id=NEW.record_id;
 NEW.record_version=snapshot.version;
 SELECT sla_hours INTO NEW.previous_sla_hours FROM crm_lh.stage_history WHERE record_id=NEW.record_id ORDER BY record_version DESC,occurred_at DESC,id DESC LIMIT 1;
 NEW.detail=jsonb_build_object('closureCategory',snapshot.data->'closureCategory','budgetKnown',snapshot.amount IS NOT NULL AND snapshot.amount>0,'slaDueAt',snapshot.sla_due_at);
 RETURN NEW;
END $$;
