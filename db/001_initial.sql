CREATE SCHEMA IF NOT EXISTS crm_lh;
CREATE TABLE IF NOT EXISTS crm_lh.migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now());
CREATE SEQUENCE IF NOT EXISTS crm_lh.record_codes START 1;
CREATE TABLE crm_lh.users (
 id uuid PRIMARY KEY, username text NOT NULL, name text NOT NULL, email text,
 role text NOT NULL CHECK(role IN ('QL','CL','BD','Lead','Admin','Analyst','Manager')),
 password_hash text, active boolean NOT NULL DEFAULT true,
 mfa_secret text, mfa_enabled boolean NOT NULL DEFAULT false, mfa_last_counter bigint,
 recovery_hashes jsonb NOT NULL DEFAULT '[]', auth_version integer NOT NULL DEFAULT 1,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_username_unique ON crm_lh.users(lower(username));
CREATE UNIQUE INDEX users_email_unique ON crm_lh.users(lower(email)) WHERE email IS NOT NULL;
CREATE TABLE crm_lh.sessions (
 id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES crm_lh.users(id), token_hash text NOT NULL UNIQUE,
 auth_version integer NOT NULL, csrf_token text NOT NULL, portal text NOT NULL CHECK(portal IN ('user','admin')),
 mfa_verified_at timestamptz, elevated_at timestamptz, pending_mfa_secret text,
 last_seen_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sessions_user ON crm_lh.sessions(user_id);
CREATE TABLE crm_lh.auth_attempts (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, key_hash text NOT NULL, occurred_at timestamptz NOT NULL DEFAULT now(), succeeded boolean NOT NULL
);
CREATE INDEX auth_attempts_lookup ON crm_lh.auth_attempts(key_hash,occurred_at);
CREATE TABLE crm_lh.invitations (
 id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES crm_lh.users(id), token_hash text NOT NULL UNIQUE,
 purpose text NOT NULL CHECK(purpose IN ('activate','reset')), expires_at timestamptz NOT NULL,
 used_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE crm_lh.records (
 id uuid PRIMARY KEY, code text NOT NULL UNIQUE,
 type text NOT NULL CHECK(type IN ('leads','outbound','potential','tracking','ideation','bd','documents','deals','deal-admin','receivables')),
 title text NOT NULL, company text NOT NULL DEFAULT '', status text NOT NULL, outcome text NOT NULL DEFAULT 'open' CHECK(outcome IN ('open','won','lost','rejected','transferred')),
 amount numeric(18,2) CHECK(amount IS NULL OR amount>=0), currency text NOT NULL DEFAULT 'IDR' CHECK(currency='IDR'),
 owner_id uuid NOT NULL REFERENCES crm_lh.users(id), lead_id uuid REFERENCES crm_lh.records(id),
 opportunity_id uuid REFERENCES crm_lh.records(id), deal_id uuid REFERENCES crm_lh.records(id),
 due_on date, data jsonb NOT NULL DEFAULT '{}', version integer NOT NULL DEFAULT 1,
 created_by uuid NOT NULL REFERENCES crm_lh.users(id), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(type NOT IN ('potential','ideation','bd') OR lead_id IS NOT NULL),
 CHECK(type NOT IN ('tracking','documents','deals') OR opportunity_id IS NOT NULL),
 CHECK(type NOT IN ('deal-admin','receivables') OR deal_id IS NOT NULL)
);
CREATE UNIQUE INDEX one_deal_per_potential ON crm_lh.records(opportunity_id) WHERE type='deals';
CREATE UNIQUE INDEX one_admin_per_deal ON crm_lh.records(deal_id) WHERE type='deal-admin';
CREATE INDEX records_listing ON crm_lh.records(type,updated_at DESC,id);
CREATE INDEX records_owner ON crm_lh.records(owner_id,type,outcome);
CREATE INDEX records_lead ON crm_lh.records(lead_id);
CREATE INDEX records_potential ON crm_lh.records(opportunity_id);
CREATE INDEX records_deal ON crm_lh.records(deal_id);
CREATE INDEX records_due ON crm_lh.records(type,due_on);
CREATE TABLE crm_lh.record_events (
 id uuid PRIMARY KEY, record_id uuid NOT NULL REFERENCES crm_lh.records(id), actor_id uuid REFERENCES crm_lh.users(id),
 action text NOT NULL, summary text NOT NULL, version integer NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX record_events_timeline ON crm_lh.record_events(record_id,created_at DESC);
CREATE TABLE crm_lh.invoices (
 record_id uuid PRIMARY KEY REFERENCES crm_lh.records(id), invoice_number text NOT NULL UNIQUE,
 issued_on date, voided_at timestamptz, CHECK(voided_at IS NULL OR issued_on IS NOT NULL)
);
CREATE TABLE crm_lh.payments (
 id uuid PRIMARY KEY, reference text NOT NULL UNIQUE, amount numeric(18,2) NOT NULL CHECK(amount>0),
 received_on date NOT NULL, evidence_file_id uuid, actor_id uuid NOT NULL REFERENCES crm_lh.users(id),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE crm_lh.allocations (
 id uuid PRIMARY KEY, payment_id uuid NOT NULL REFERENCES crm_lh.payments(id), invoice_id uuid NOT NULL REFERENCES crm_lh.invoices(record_id),
 amount numeric(18,2) NOT NULL CHECK(amount<>0), reversal_of uuid UNIQUE REFERENCES crm_lh.allocations(id),
 reason text, actor_id uuid NOT NULL REFERENCES crm_lh.users(id), created_at timestamptz NOT NULL DEFAULT now(),
 CHECK((reversal_of IS NULL AND amount>0) OR (reversal_of IS NOT NULL AND amount<0))
);
CREATE INDEX allocations_invoice ON crm_lh.allocations(invoice_id);
CREATE TABLE crm_lh.files (
 id uuid PRIMARY KEY, record_id uuid REFERENCES crm_lh.records(id), drive_id text NOT NULL UNIQUE, name text NOT NULL,
 mime_type text NOT NULL, byte_size bigint NOT NULL, sha256 text NOT NULL, category text NOT NULL,
 actor_id uuid NOT NULL REFERENCES crm_lh.users(id), created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE crm_lh.payments ADD CONSTRAINT payment_evidence_fk FOREIGN KEY(evidence_file_id) REFERENCES crm_lh.files(id);
CREATE INDEX files_record ON crm_lh.files(record_id);
CREATE TABLE crm_lh.action_logs (
 id uuid PRIMARY KEY, request_id uuid NOT NULL, actor_id uuid REFERENCES crm_lh.users(id), actor_role text,
 action text NOT NULL, module text NOT NULL, target_id text, result text NOT NULL,
 source text NOT NULL DEFAULT 'api', detail jsonb NOT NULL DEFAULT '{}', duration_ms integer,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX action_logs_time ON crm_lh.action_logs(created_at DESC,id);
CREATE INDEX action_logs_actor ON crm_lh.action_logs(actor_id,created_at DESC);
CREATE INDEX action_logs_module ON crm_lh.action_logs(module,action,created_at DESC);
CREATE FUNCTION crm_lh.block_log_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Action logs are append-only'; END; $$;
CREATE TRIGGER logs_append_only BEFORE UPDATE OR DELETE ON crm_lh.action_logs FOR EACH ROW EXECUTE FUNCTION crm_lh.block_log_mutation();
CREATE TABLE crm_lh.settings (
 key text PRIMARY KEY, value jsonb NOT NULL, version integer NOT NULL DEFAULT 1, updated_by uuid REFERENCES crm_lh.users(id), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE crm_lh.setting_versions (
 id uuid PRIMARY KEY, key text NOT NULL REFERENCES crm_lh.settings(key), value jsonb NOT NULL, version integer NOT NULL,
 reason text NOT NULL, actor_id uuid NOT NULL REFERENCES crm_lh.users(id), created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(key,version)
);
CREATE TABLE crm_lh.integrations (
 provider text PRIMARY KEY, encrypted_credentials text NOT NULL, metadata jsonb NOT NULL DEFAULT '{}', updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE crm_lh.oauth_states (
 state_hash text PRIMARY KEY, actor_id uuid NOT NULL REFERENCES crm_lh.users(id), session_id uuid NOT NULL REFERENCES crm_lh.sessions(id), expires_at timestamptz NOT NULL
);
CREATE TABLE crm_lh.notifications (
 id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES crm_lh.users(id), title text NOT NULL, body text NOT NULL,
 record_id uuid REFERENCES crm_lh.records(id), read_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_inbox ON crm_lh.notifications(user_id,created_at DESC);
CREATE TABLE crm_lh.command_keys (
 actor_id uuid NOT NULL REFERENCES crm_lh.users(id), key text NOT NULL, scope text NOT NULL, payload_hash text NOT NULL,
 result jsonb, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(actor_id,scope,key)
);
CREATE FUNCTION crm_lh.validate_record_links() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE linked_type text;
BEGIN
 IF NEW.lead_id IS NOT NULL THEN
  SELECT type INTO linked_type FROM crm_lh.records WHERE id=NEW.lead_id;
  IF linked_type IS DISTINCT FROM 'leads' THEN RAISE EXCEPTION 'Invalid lead relation'; END IF;
 END IF;
 IF NEW.opportunity_id IS NOT NULL THEN
  SELECT type INTO linked_type FROM crm_lh.records WHERE id=NEW.opportunity_id;
  IF linked_type IS DISTINCT FROM 'potential' THEN RAISE EXCEPTION 'Invalid opportunity relation'; END IF;
 END IF;
 IF NEW.deal_id IS NOT NULL THEN
  SELECT type INTO linked_type FROM crm_lh.records WHERE id=NEW.deal_id;
  IF linked_type IS DISTINCT FROM 'deals' THEN RAISE EXCEPTION 'Invalid deal relation'; END IF;
 END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER record_relations BEFORE INSERT OR UPDATE OF lead_id,opportunity_id,deal_id ON crm_lh.records FOR EACH ROW EXECUTE FUNCTION crm_lh.validate_record_links();
