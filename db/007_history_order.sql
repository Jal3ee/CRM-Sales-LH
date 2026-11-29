ALTER TABLE crm_lh.stage_history ADD COLUMN record_version integer NOT NULL DEFAULT 0;
ALTER TABLE crm_lh.stage_history ADD COLUMN previous_sla_hours integer;
CREATE FUNCTION crm_lh.stage_history_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 SELECT version INTO NEW.record_version FROM crm_lh.records WHERE id=NEW.record_id;
 SELECT sla_hours INTO NEW.previous_sla_hours FROM crm_lh.stage_history WHERE record_id=NEW.record_id ORDER BY record_version DESC,occurred_at DESC,id DESC LIMIT 1;
 RETURN NEW;
END $$;
CREATE TRIGGER stage_history_version BEFORE INSERT ON crm_lh.stage_history FOR EACH ROW EXECUTE FUNCTION crm_lh.stage_history_version();
CREATE INDEX stage_history_versions ON crm_lh.stage_history(record_id,record_version DESC);
