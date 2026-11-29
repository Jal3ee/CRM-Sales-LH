CREATE TABLE crm_lh.import_batches (
 id uuid PRIMARY KEY, module text NOT NULL, actor_id uuid NOT NULL REFERENCES crm_lh.users(id),
 filename text NOT NULL, sha256 text NOT NULL, sheet text NOT NULL,
 status text NOT NULL DEFAULT 'preview' CHECK(status IN ('preview','committed')),
 archive_file_id uuid REFERENCES crm_lh.files(id), report_file_id uuid REFERENCES crm_lh.files(id),
 summary jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now(), committed_at timestamptz
);
CREATE TABLE crm_lh.import_rows (
 batch_id uuid NOT NULL REFERENCES crm_lh.import_batches(id), source_row integer NOT NULL,
 payload jsonb NOT NULL, record_id uuid REFERENCES crm_lh.records(id), decision text NOT NULL,
 PRIMARY KEY(batch_id,source_row)
);
CREATE TABLE crm_lh.import_keys (
 module text NOT NULL, file_hash text NOT NULL, sheet text NOT NULL, source_row integer NOT NULL,
 record_id uuid REFERENCES crm_lh.records(id), batch_id uuid NOT NULL REFERENCES crm_lh.import_batches(id),
 PRIMARY KEY(module,file_hash,sheet,source_row)
);
CREATE TABLE crm_lh.legacy_catalog (
 category text NOT NULL, label text NOT NULL, batch_id uuid NOT NULL REFERENCES crm_lh.import_batches(id),
 PRIMARY KEY(category,label)
);
CREATE INDEX import_batches_actor ON crm_lh.import_batches(actor_id,created_at DESC);
