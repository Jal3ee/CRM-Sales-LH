-- Durable leases work with transaction-pooling PostgreSQL endpoints too.
CREATE TABLE crm_lh.import_leases (
 module text NOT NULL, file_hash text NOT NULL, owner uuid NOT NULL, expires_at timestamptz NOT NULL,
 PRIMARY KEY(module,file_hash)
);
