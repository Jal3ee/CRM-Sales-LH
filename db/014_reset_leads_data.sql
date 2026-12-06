-- 1. Relax documents opportunity_id check so documents can link directly via lead_id
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'crm_lh'
      AND t.relname = 'records'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%documents%'
      AND pg_get_constraintdef(c.oid) ILIKE '%opportunity_id%'
  LOOP
    EXECUTE format('ALTER TABLE crm_lh.records DROP CONSTRAINT %I', r.conname);
  END LOOP;
END $$;

ALTER TABLE crm_lh.records
  ADD CONSTRAINT records_opportunity_required_check
  CHECK (type NOT IN ('tracking','deals') OR opportunity_id IS NOT NULL);

ALTER TABLE crm_lh.records
  ADD CONSTRAINT records_documents_parent_check
  CHECK (type <> 'documents' OR lead_id IS NOT NULL OR opportunity_id IS NOT NULL);

-- 2. Wipe existing All Leads records and dependent linked records cleanly
DO $$
DECLARE target_ids uuid[];
BEGIN
  -- Detach outbound records pointing to leads so outbound prospects remain intact if independent
  UPDATE crm_lh.records
  SET lead_id = NULL
  WHERE type = 'outbound' AND lead_id IS NOT NULL;

  -- Gather all lead records and any downstream records tied to those leads
  WITH RECURSIVE linked AS (
    SELECT id FROM crm_lh.records WHERE type = 'leads'
    UNION
    SELECT r.id
    FROM crm_lh.records r
    JOIN linked l ON r.lead_id = l.id OR r.opportunity_id = l.id OR r.deal_id = l.id
  )
  SELECT coalesce(array_agg(id), ARRAY[]::uuid[]) INTO target_ids FROM linked;

  IF array_length(target_ids, 1) IS NOT NULL THEN
    ALTER TABLE crm_lh.stage_history DISABLE TRIGGER stage_history_append_only;
    ALTER TABLE crm_lh.deal_amendments DISABLE TRIGGER deal_amendments_append_only;
    ALTER TABLE crm_lh.handover_history DISABLE TRIGGER handover_append_only;

    UPDATE crm_lh.allocations SET reversal_of = NULL WHERE invoice_id = ANY(target_ids);
    DELETE FROM crm_lh.allocations WHERE invoice_id = ANY(target_ids);
    DELETE FROM crm_lh.invoices WHERE record_id = ANY(target_ids);
    DELETE FROM crm_lh.deal_amendments WHERE deal_id = ANY(target_ids);
    DELETE FROM crm_lh.meetings WHERE record_id = ANY(target_ids);
    DELETE FROM crm_lh.proposals WHERE record_id = ANY(target_ids);
    DELETE FROM crm_lh.handover_history WHERE record_id = ANY(target_ids);
    DELETE FROM crm_lh.stage_history WHERE record_id = ANY(target_ids);
    DELETE FROM crm_lh.record_events WHERE record_id = ANY(target_ids);
    DELETE FROM crm_lh.import_keys WHERE record_id = ANY(target_ids);

    UPDATE crm_lh.files SET record_id = NULL WHERE record_id = ANY(target_ids);
    UPDATE crm_lh.notifications SET record_id = NULL WHERE record_id = ANY(target_ids);
    UPDATE crm_lh.import_rows SET record_id = NULL WHERE record_id = ANY(target_ids);

    -- Clear internal cross-links among target_ids before deleting records
    ALTER TABLE crm_lh.records DISABLE TRIGGER USER;
    DELETE FROM crm_lh.records WHERE id = ANY(target_ids);
    ALTER TABLE crm_lh.records ENABLE TRIGGER USER;

    ALTER TABLE crm_lh.stage_history ENABLE TRIGGER stage_history_append_only;
    ALTER TABLE crm_lh.deal_amendments ENABLE TRIGGER deal_amendments_append_only;
    ALTER TABLE crm_lh.handover_history ENABLE TRIGGER handover_append_only;
  END IF;
END $$;
