"""Aggregate-only migration evidence; personal contact data is not emitted."""
import json, sys
from pathlib import Path
from collections import Counter
import openpyxl
sys.stdout.reconfigure(encoding='utf-8')
root=Path(r'C:\Users\ACER\Downloads')
def rows(name,skip=1):
 b=openpyxl.load_workbook(root/name,read_only=True,data_only=True)
 out=list(b.active.iter_rows(min_row=skip+1,values_only=True));b.close();return out
def val(r,i):return r[i] if len(r)>i else None
def norm(x):return ' '.join(str(x or '').strip().casefold().split())
leads=[r for r in rows('CRM Sales 2026 - All Leads.xlsx') if val(r,2)]
potential=[r for r in rows('CRM Sales 2026 - Potential (1).xlsx') if val(r,4)]
deals=[r for r in rows('Sales Deals - All Deal Client 2026.xlsx') if val(r,5)]
lc=Counter(norm(val(r,2)) for r in leads)
pc=Counter(norm(val(r,4)) for r in potential)
quality={
 'all_leads':{'anchored_rows':len(leads),'distinct_normalized_company_names':len(lc),'repeated_name_groups':sum(n>1 for n in lc.values()),'missing_source':sum(not val(r,9) for r in leads),'missing_entered_date':sum(not val(r,13) for r in leads)},
 'potential':{'anchored_rows':len(potential),'distinct_normalized_company_names':len(pc),'repeated_name_groups':sum(n>1 for n in pc.values()),'company_name_matches_one_all_leads_row':sum(lc[norm(val(r,4))]==1 for r in potential),'company_name_ambiguous_in_all_leads':sum(lc[norm(val(r,4))]>1 for r in potential),'company_name_missing_in_all_leads':sum(lc[norm(val(r,4))]==0 for r in potential),'missing_company_id_cache':sum(not val(r,3) for r in potential),'multi_status_values':sum(',' in str(val(r,21) or '') for r in potential),'cs_mou_deal_exact':sum(val(r,21)=='CS/MoU - Deal' for r in potential)},
 'sales_deals':{'anchored_rows':len(deals),'missing_planting_date':sum(not val(r,14) for r in deals),'missing_value':sum(val(r,16) is None for r in deals)},
 'configuration':{},
}
b=openpyxl.load_workbook(root/'CRM Sales 2026 - Configuration.xlsx',read_only=True,data_only=True)
allrows=list(b.active.iter_rows(values_only=True))
for i,label in enumerate(allrows[0]):
 values=[val(r,i) for r in allrows[1:] if val(r,i) not in (None,'')]
 quality['configuration'][label]={'count':len(values)}
 if label not in ('Person','Closer'):quality['configuration'][label]['values']=values
b.close()
Path('docs/crm-sales/source-quality.json').write_text(json.dumps(quality,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps(quality,ensure_ascii=False,indent=2))
