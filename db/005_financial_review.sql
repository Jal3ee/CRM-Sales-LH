ALTER TABLE crm_lh.records ADD CONSTRAINT bant_meaningful CHECK(type<>'potential' OR coalesce(data->>'temperature','Cold') NOT IN ('Warm','Hot') OR (
 lower(btrim(coalesce(data->>'authority',''))) NOT IN ('','-','n/a','na','unknown','belum') AND
 lower(btrim(coalesce(data->>'needs',''))) NOT IN ('','-','n/a','na','unknown','belum') AND
 lower(btrim(coalesce(data->>'timeline',''))) NOT IN ('','-','n/a','na','unknown','belum')
)) NOT VALID;
ALTER TABLE crm_lh.records ADD CONSTRAINT terminal_outcome CHECK(type<>'potential' OR
 (status NOT IN ('Deal','Lost Deal','Rejected')) OR
 (status='Deal' AND outcome='won') OR (status='Lost Deal' AND outcome='lost') OR (status='Rejected' AND outcome='rejected')) NOT VALID;
CREATE TABLE crm_lh.deal_amendments (
 id uuid PRIMARY KEY,deal_id uuid NOT NULL REFERENCES crm_lh.records(id),actor_id uuid NOT NULL REFERENCES crm_lh.users(id),
 previous_value jsonb NOT NULL,new_value jsonb NOT NULL,reason text NOT NULL,created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER deal_amendments_append_only BEFORE UPDATE OR DELETE ON crm_lh.deal_amendments FOR EACH ROW EXECUTE FUNCTION crm_lh.block_log_mutation();
