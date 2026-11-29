CREATE TABLE crm_lh.user_daily_usage (
 user_id uuid NOT NULL REFERENCES crm_lh.users(id),
 usage_day date NOT NULL,
 active_seconds integer NOT NULL DEFAULT 0 CHECK(active_seconds>=0),
 interaction_count integer NOT NULL DEFAULT 0 CHECK(interaction_count>=0),
 first_active_at timestamptz NOT NULL DEFAULT now(),
 last_active_at timestamptz NOT NULL DEFAULT now(),
 module_breakdown jsonb NOT NULL DEFAULT '{}',
 PRIMARY KEY(user_id, usage_day)
);
CREATE INDEX user_daily_usage_day ON crm_lh.user_daily_usage(usage_day DESC, user_id);
