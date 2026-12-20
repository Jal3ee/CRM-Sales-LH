UPDATE crm_lh.files
SET para_category = 'Archives',
    para_path = 'Archives/' || EXTRACT(YEAR FROM created_at)::int::text,
    department_scope = 'Shared',
    archived_at = COALESCE(archived_at, created_at),
    updated_at = now()
WHERE (category = 'backup' OR category LIKE 'export:%')
  AND para_category = 'Projects'
  AND para_path = 'Projects/General';

UPDATE crm_lh.files
SET para_category = 'Areas',
    para_path = 'Areas/Finance & Admin',
    department_scope = 'Shared',
    updated_at = now()
WHERE category LIKE 'report:%'
  AND para_category = 'Projects'
  AND para_path = 'Projects/General';
