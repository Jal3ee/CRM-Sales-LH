"""Generate header contracts from the read-only, previously verified inventory."""
import json
from pathlib import Path
inventory = json.loads(Path('docs/crm-sales/source-inventory.json').read_text(encoding='utf-8'))
modules = ['configuration', 'documents', 'receivables', 'deal-admin', 'deals', 'ideation', 'bd', 'leads', 'potential']
profiles = {}
for module, item in zip(modules, inventory):
    sheet = item['sheets'][0]
    headers = sheet['headers']
    if module == 'receivables':
        headers = {k:v for k,v in headers.items() if k.endswith('2')}
    profiles[module] = {'module': module, 'file': item['file'], 'sheet': sheet['sheet'], 'headerRow': sheet['header_rows'], 'headers': headers}
Path('src/shared/import-profiles.json').write_text(json.dumps(profiles, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
