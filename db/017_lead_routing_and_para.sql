CREATE TABLE IF NOT EXISTS crm_lh.lead_routings (
  id uuid PRIMARY KEY,
  record_id uuid NOT NULL UNIQUE REFERENCES crm_lh.records(id) ON DELETE CASCADE,
  from_team text NOT NULL DEFAULT 'Marketing',
  destination text NOT NULL CHECK (destination IN ('Sales', 'Partnership', 'Marketing')),
  segment text NOT NULL DEFAULT 'B2B' CHECK (segment IN ('B2B', 'B2C', 'Community/Institution')),
  status text NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Sent', 'Accepted', 'Returned', 'Rerouted', 'Rejected', 'Nurture')),
  routed_by uuid NOT NULL REFERENCES crm_lh.users(id),
  routed_at timestamptz NOT NULL DEFAULT now(),
  sla_due_at timestamptz NOT NULL DEFAULT (now() + interval '24 hours'),
  assigned_to uuid REFERENCES crm_lh.users(id),
  acted_by uuid REFERENCES crm_lh.users(id),
  acted_at timestamptz,
  reason text,
  notes text,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS lead_routings_status_idx ON crm_lh.lead_routings(status, destination, routed_at DESC);
CREATE INDEX IF NOT EXISTS lead_routings_assigned_idx ON crm_lh.lead_routings(assigned_to, status);

CREATE TABLE IF NOT EXISTS crm_lh.lead_routing_events (
  id uuid PRIMARY KEY,
  routing_id uuid NOT NULL REFERENCES crm_lh.lead_routings(id) ON DELETE CASCADE,
  record_id uuid NOT NULL REFERENCES crm_lh.records(id) ON DELETE CASCADE,
  action text NOT NULL CHECK (action IN ('route', 'accept', 'reroute', 'return', 'reject', 'nurture')),
  from_destination text,
  to_destination text,
  from_status text,
  to_status text NOT NULL,
  actor_id uuid NOT NULL REFERENCES crm_lh.users(id),
  assigned_to uuid REFERENCES crm_lh.users(id),
  reason text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS lead_routing_events_routing_idx ON crm_lh.lead_routing_events(routing_id, created_at DESC);
CREATE INDEX IF NOT EXISTS lead_routing_events_record_idx ON crm_lh.lead_routing_events(record_id, created_at DESC);

ALTER TABLE crm_lh.files
  ADD COLUMN IF NOT EXISTS para_category text NOT NULL DEFAULT 'Projects',
  ADD COLUMN IF NOT EXISTS para_path text NOT NULL DEFAULT 'Projects/General',
  ADD COLUMN IF NOT EXISTS department_scope text NOT NULL DEFAULT 'Shared',
  ADD COLUMN IF NOT EXISTS para_tags jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS archived_at timestamptz,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'files_para_category_check'
  ) THEN
    ALTER TABLE crm_lh.files
      ADD CONSTRAINT files_para_category_check
      CHECK (para_category IN ('Projects', 'Areas', 'Resources', 'Archives'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS files_para_idx ON crm_lh.files(para_category, para_path, created_at DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON crm_lh.lead_routings TO crm_sales_lh_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON crm_lh.lead_routing_events TO crm_sales_lh_app;
