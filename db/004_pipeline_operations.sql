ALTER TABLE crm_lh.users ADD COLUMN account_type text NOT NULL DEFAULT 'permanent' CHECK(account_type IN ('permanent','intern'));
ALTER TABLE crm_lh.users ADD COLUMN mentor_id uuid REFERENCES crm_lh.users(id);
ALTER TABLE crm_lh.users ADD COLUMN access_expires_at timestamptz;
ALTER TABLE crm_lh.users ADD CONSTRAINT intern_access CHECK(account_type<>'intern' OR (mentor_id IS NOT NULL AND mentor_id<>id AND access_expires_at IS NOT NULL AND role IN ('QL','CL','BD')));

ALTER TABLE crm_lh.records ADD COLUMN entered_at timestamptz NOT NULL DEFAULT now();
UPDATE crm_lh.records SET entered_at=created_at;
ALTER TABLE crm_lh.records ADD COLUMN stage_entered_at timestamptz;
ALTER TABLE crm_lh.records ADD COLUMN stage_sla_hours integer;
ALTER TABLE crm_lh.records ADD COLUMN sla_due_at timestamptz;
ALTER TABLE crm_lh.records ADD COLUMN handover_at timestamptz;
ALTER TABLE crm_lh.records ADD COLUMN closed_at timestamptz;
ALTER TABLE crm_lh.records ADD COLUMN lost_at timestamptz;
ALTER TABLE crm_lh.records ADD COLUMN rejected_at timestamptz;
ALTER TABLE crm_lh.records ADD COLUMN archived_at timestamptz;
ALTER TABLE crm_lh.records ADD COLUMN archived_by uuid REFERENCES crm_lh.users(id);
ALTER TABLE crm_lh.records ADD COLUMN archive_reason text;

CREATE TABLE crm_lh.stage_history (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), record_id uuid NOT NULL REFERENCES crm_lh.records(id),
 actor_id uuid REFERENCES crm_lh.users(id), from_stage text, to_stage text NOT NULL,
 from_temperature text, to_temperature text NOT NULL, from_outcome text, to_outcome text NOT NULL,
 from_owner uuid REFERENCES crm_lh.users(id), to_owner uuid REFERENCES crm_lh.users(id),
 source text NOT NULL, reason text NOT NULL DEFAULT '', occurred_at timestamptz NOT NULL DEFAULT now(),
 previous_entered_at timestamptz, elapsed_seconds bigint, sla_hours integer
);
CREATE INDEX stage_history_record_time ON crm_lh.stage_history(record_id,occurred_at DESC,id);
CREATE INDEX records_pipeline_filters ON crm_lh.records(type,status,owner_id,updated_at DESC) WHERE archived_at IS NULL;
CREATE TRIGGER stage_history_append_only BEFORE UPDATE OR DELETE ON crm_lh.stage_history FOR EACH ROW EXECUTE FUNCTION crm_lh.block_log_mutation();

CREATE FUNCTION crm_lh.pipeline_metadata() RETURNS trigger LANGUAGE plpgsql AS $$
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
  IF NEW.outcome='lost' AND NEW.lost_at IS NULL THEN NEW.lost_at=now(); END IF;
  IF NEW.outcome='rejected' AND NEW.rejected_at IS NULL THEN NEW.rejected_at=now(); END IF;
 ELSE
  NEW.closed_at=NULL;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER pipeline_metadata BEFORE INSERT OR UPDATE ON crm_lh.records FOR EACH ROW EXECUTE FUNCTION crm_lh.pipeline_metadata();

CREATE FUNCTION crm_lh.capture_stage_history() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE actor uuid; source_name text; previous_at timestamptz; previous_stage text; previous_temp text; previous_outcome text; previous_owner uuid;
BEGIN
 IF NEW.type<>'potential' THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' AND NEW.status IS NOT DISTINCT FROM OLD.status AND NEW.data->>'temperature' IS NOT DISTINCT FROM OLD.data->>'temperature' AND NEW.outcome IS NOT DISTINCT FROM OLD.outcome AND NEW.owner_id IS NOT DISTINCT FROM OLD.owner_id THEN RETURN NEW; END IF;
 actor=coalesce(nullif(current_setting('crm.actor_id',true),'')::uuid,NEW.created_by);
 source_name=coalesce(nullif(current_setting('crm.source',true),''),'system');
 IF TG_OP='UPDATE' THEN previous_at=OLD.stage_entered_at; previous_stage=OLD.status; previous_temp=OLD.data->>'temperature'; previous_outcome=OLD.outcome; previous_owner=OLD.owner_id; END IF;
 INSERT INTO crm_lh.stage_history(record_id,actor_id,from_stage,to_stage,from_temperature,to_temperature,from_outcome,to_outcome,from_owner,to_owner,source,reason,previous_entered_at,elapsed_seconds,sla_hours)
 VALUES(NEW.id,actor,previous_stage,NEW.status,previous_temp,coalesce(NEW.data->>'temperature','Cold'),previous_outcome,NEW.outcome,previous_owner,NEW.owner_id,source_name,coalesce(nullif(current_setting('crm.reason',true),''),NEW.data->>'closureReason',''),previous_at,CASE WHEN previous_at IS NOT NULL THEN greatest(0,extract(epoch FROM now()-previous_at)::bigint) ELSE NULL END,NEW.stage_sla_hours);
 RETURN NEW;
END $$;
CREATE TRIGGER capture_stage_history AFTER INSERT OR UPDATE ON crm_lh.records FOR EACH ROW EXECUTE FUNCTION crm_lh.capture_stage_history();

CREATE TABLE crm_lh.backup_runs (
 id uuid PRIMARY KEY, backup_day date NOT NULL UNIQUE, status text NOT NULL CHECK(status IN ('running','completed','failed')),
 actor_id uuid REFERENCES crm_lh.users(id), started_at timestamptz NOT NULL DEFAULT now(), finished_at timestamptz,
 lease_until timestamptz NOT NULL, file_id uuid REFERENCES crm_lh.files(id), record_count integer,
 encrypted_bytes bigint, sha256 text, error_code text, format_version integer NOT NULL DEFAULT 1
);
