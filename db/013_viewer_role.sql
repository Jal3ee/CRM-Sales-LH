DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'crm_lh'
      AND t.relname = 'users'
      AND c.contype = 'c'
      AND c.conname <> 'intern_access'
      AND pg_get_constraintdef(c.oid) ILIKE '%role%'
  LOOP
    EXECUTE format('ALTER TABLE crm_lh.users DROP CONSTRAINT %I', r.conname);
  END LOOP;
END $$;

ALTER TABLE crm_lh.users
  ADD CONSTRAINT users_role_check
  CHECK (role IN ('QL','CL','BD','Lead','Admin','Analyst','Manager','Viewer'));
