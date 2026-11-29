-- Stage and intensity are independent. BANT constraints remain in force.
DROP TRIGGER pipeline_00qualification ON crm_lh.records;
ALTER TABLE crm_lh.records ADD COLUMN entered_on date;
ALTER TABLE crm_lh.records ADD COLUMN entered_week text;
ALTER TABLE crm_lh.records ADD COLUMN entered_week_year integer;
UPDATE crm_lh.records SET entered_on=(entered_at AT TIME ZONE 'Asia/Makassar')::date,
 entered_week=to_char(entered_at AT TIME ZONE 'Asia/Makassar','"W"IW'),
 entered_week_year=extract(isoyear FROM entered_at AT TIME ZONE 'Asia/Makassar');
CREATE FUNCTION crm_lh.record_entry_metadata() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE zone text; moment timestamp;
BEGIN
 IF TG_OP='INSERT' THEN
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
CREATE TRIGGER entry_metadata BEFORE INSERT OR UPDATE ON crm_lh.records FOR EACH ROW EXECUTE FUNCTION crm_lh.record_entry_metadata();
CREATE TABLE crm_lh.meetings (
 id uuid PRIMARY KEY, record_id uuid NOT NULL REFERENCES crm_lh.records(id), purpose text NOT NULL CHECK(purpose IN ('Initial Meeting','Negotiation Meeting','Follow-up','Closing')),
 title text NOT NULL, client_name text NOT NULL, starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL CHECK(ends_at>starts_at), timezone text NOT NULL,
 location text NOT NULL DEFAULT '', notes text NOT NULL DEFAULT '', attendees jsonb NOT NULL DEFAULT '[]',
 status text NOT NULL DEFAULT 'Scheduled' CHECK(status IN ('Scheduled','Completed','Cancelled')),
 calendar_state text NOT NULL DEFAULT 'local' CHECK(calendar_state IN ('local','synced','error')),
 calendar_event_id text NOT NULL UNIQUE, calendar_link text, sync_error text,
 completed_at timestamptz, cancelled_at timestamptz,
 version integer NOT NULL DEFAULT 1, created_by uuid NOT NULL REFERENCES crm_lh.users(id), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX meetings_record ON crm_lh.meetings(record_id,starts_at);
CREATE TABLE crm_lh.proposals (
 id uuid PRIMARY KEY, record_id uuid NOT NULL REFERENCES crm_lh.records(id), kind text NOT NULL CHECK(kind IN ('Proposal','LoI')),
 requested_on date NOT NULL, notes text NOT NULL DEFAULT '', file_id uuid REFERENCES crm_lh.files(id), sent_at timestamptz,
 status text NOT NULL DEFAULT 'Draft' CHECK(status IN ('Draft','Sent','Cancelled')), version integer NOT NULL DEFAULT 1,
 created_by uuid NOT NULL REFERENCES crm_lh.users(id), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(status<>'Sent' OR (file_id IS NOT NULL AND sent_at IS NOT NULL))
);
CREATE INDEX proposals_record ON crm_lh.proposals(record_id,created_at);
CREATE TABLE crm_lh.handover_history (
 id uuid PRIMARY KEY, record_id uuid NOT NULL REFERENCES crm_lh.records(id), closer_id uuid REFERENCES crm_lh.users(id), status text NOT NULL CHECK(status IN ('Belum','Partial','Full')),
 reason text NOT NULL, actor_id uuid NOT NULL REFERENCES crm_lh.users(id), occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER handover_append_only BEFORE UPDATE OR DELETE ON crm_lh.handover_history FOR EACH ROW EXECUTE FUNCTION crm_lh.block_log_mutation();
ALTER TABLE crm_lh.oauth_states ADD COLUMN provider text NOT NULL DEFAULT 'google_drive';
