CREATE TABLE IF NOT EXISTS crm_lh.saved_views (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES crm_lh.users(id) ON DELETE CASCADE,
  module text NOT NULL,
  name text NOT NULL,
  filters jsonb NOT NULL DEFAULT '{}',
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS saved_views_user_module
  ON crm_lh.saved_views(user_id, module, created_at);
