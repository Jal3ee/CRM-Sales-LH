"""Produce an append-only migration from the original trigger definition."""
from pathlib import Path
source=Path('db/004_pipeline_operations.sql').read_text(encoding='utf-8')
start=source.index('CREATE FUNCTION crm_lh.pipeline_metadata()')
end=source.index('CREATE TRIGGER pipeline_metadata',start)
function=source[start:end].replace('CREATE FUNCTION crm_lh.pipeline_metadata()','CREATE OR REPLACE FUNCTION crm_lh.pipeline_metadata()')
function=function.replace("IF NEW.outcome='lost' AND NEW.lost_at IS NULL", "IF NEW.outcome='lost' AND (TG_OP='INSERT' OR NEW.outcome IS DISTINCT FROM OLD.outcome)")
function=function.replace("IF NEW.outcome='rejected' AND NEW.rejected_at IS NULL", "IF NEW.outcome='rejected' AND (TG_OP='INSERT' OR NEW.outcome IS DISTINCT FROM OLD.outcome)")
extra='''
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
'''
Path('db/008_closure_history.sql').write_text(function+extra,encoding='utf-8')
