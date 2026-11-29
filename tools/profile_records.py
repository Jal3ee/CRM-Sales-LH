"""Counts business anchors separately from template/formula rows, read-only."""
from pathlib import Path
from collections import Counter
import json, sys, zipfile
import openpyxl
from xml.etree import ElementTree as ET
sys.stdout.reconfigure(encoding='utf-8')
profiles = json.loads(Path('.analysis/source-profile.private.json').read_text(encoding='utf-8'))
specs = {
 'Configuration': (1, ['A'], []),
 '(pake ini per w35) Request Docu': (1, ['B'], ['F','G','L','M']),
 'PAKAI Piutang 2026': (2, ['B'], ['E','F','J','K','N']),
 'Admin 2026': (1, ['B'], []),
 'All Deal Client 2026': (1, ['F'], ['H','J','AB','AD']),
 'Dashboard Ideation': (1, ['B'], ['I','N','Q']),
 'Dashboard BD': (2, ['C','D'], ['E','J','K']),
 'All Leads': (1, ['C'], ['E','J','K','L']),
 'Potential': (1, ['E'], ['F','G','V','W','Y','AN']),
}
public=[]
for p in profiles:
 path=Path(r'C:\Users\ACER\Downloads')/p['file']
 raw=openpyxl.load_workbook(path,read_only=True,data_only=False)
 cached=openpyxl.load_workbook(path,read_only=True,data_only=True)
 print('\nFILE',p['file'])
 ps={'file':p['file'],'sha256':p['sha256'],'sheets':[]}
 for s in p['sheets']:
  name=s['sheet']; header,anchors,categories=specs[name]
  counts={c:Counter() for c in categories}; actual=0; literal=0; ranges=[]; cached_errors=Counter(); gaps=Counter()
  raws=raw[name]; vals=cached[name]
  for rownum,(r,v) in enumerate(zip(raws.iter_rows(),vals.iter_rows()),1):
   if rownum<=header: continue
   bycol={c.column_letter:c for c in r if c.value is not None}; value={c.column_letter:c for c in v if c.value is not None}
   has_anchor=any(value.get(c) is not None and value[c].value not in (None,'') and value[c].data_type!='e' for c in anchors)
   has_literal=any(bycol.get(c) is not None and bycol[c].data_type!='f' and bycol[c].value not in (None,'') for c in anchors)
   if has_literal: literal+=1
   if has_anchor:
    actual+=1;ranges.append(rownum)
    for c in categories:
     x=value.get(c)
     if x and x.value not in (None,''): counts[c][str(x.value)]+=1
   for cell in v:
    if cell.data_type=='e':cached_errors[cell.value]+=1
  headers={c.coordinate:str(c.value).replace('\n',' ') for row in raws.iter_rows(min_row=1,max_row=header) for c in row if c.value is not None}
  info={'sheet':name,'header_rows':header,'headers':headers,'nonempty_rows_including_templates':s['nonempty_rows'],
   'anchor_columns':anchors,'cached_anchor_rows':actual,'literal_anchor_rows':literal,
   'first_anchor_row':min(ranges) if ranges else None,'last_anchor_row':max(ranges) if ranges else None,
   'formula_count':s['formula_count'],'cached_errors':dict(cached_errors),
   'category_top_n':35, 'categories':{c:dict(v.most_common(35)) for c,v in counts.items()}}
  ps['sheets'].append(info)
  print(json.dumps(info,ensure_ascii=False,indent=2))
  print('FORMULAS',json.dumps(s['first_formulas'],ensure_ascii=False))
 raw.close();cached.close();public.append(ps)
out=Path('docs/crm-sales');out.mkdir(parents=True,exist_ok=True)
(out/'source-inventory.json').write_text(json.dumps(public,ensure_ascii=False,indent=2),encoding='utf-8')
