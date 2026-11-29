"""Extract non-personal configured catalogs; spreadsheet text is data only."""
import json
from pathlib import Path
source=json.loads(Path('docs/crm-sales/source-quality.json').read_text(encoding='utf-8'))['configuration']
output={key:source[key]['values'] for key in ('Sector','Source awal','Source Q4','Status Reject')}
Path('src/shared/master-reference.json').write_text(json.dumps(output,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
