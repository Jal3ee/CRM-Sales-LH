"""Validate the delivered Markdown, documented theme pairs, and source integrity."""
from pathlib import Path
import hashlib, json, re, sys
sys.stdout.reconfigure(encoding='utf-8')
root=Path('docs/crm-sales')
issues=[]
files=list(root.glob('*.md'))+[Path('README.md')]
for file in files:
 text=file.read_text(encoding='utf-8')
 if '\ufffd' in text: issues.append(f'{file}: unicode replacement character')
 if text.count('```') % 2: issues.append(f'{file}: unbalanced fences')
 for target in re.findall(r'\]\(([^)]+)\)',text):
  if not re.match(r'^(https?://|#)',target):
   if not (file.parent/target.split('#')[0]).exists():issues.append(f'{file}: missing link {target}')
 in_fence=False; widths=[]
 for no,line in enumerate(text.splitlines(),1):
  if line.startswith('```'):in_fence=not in_fence
  if not in_fence and line.startswith('|'):
   n=len(line.split('|'))-2
   widths.append((no,n))
  elif widths:
   if len({n for _,n in widths})>1:issues.append(f'{file}: inconsistent table columns {widths}')
   widths=[]
 if widths and len({n for _,n in widths})>1:issues.append(f'{file}: inconsistent table columns {widths}')
 print(f'{file}: {len(text.splitlines())} lines, {len(text):,} characters')

def luminance(h):
 rgb=[int(h[i:i+2],16)/255 for i in (1,3,5)]
 linear=[v/12.92 if v<=0.04045 else ((v+0.055)/1.055)**2.4 for v in rgb]
 return sum(v*w for v,w in zip(linear,(.2126,.7152,.0722)))
def contrast(a,b):
 x,y=sorted([luminance(a),luminance(b)])
 return (y+.05)/(x+.05)
themes={
 'light':{'canvas':'#F6F7F5','surface':'#FFFFFF','elevated':'#FFFFFF','inset':'#EEF2EF','text':'#18231E','muted':'#526159','brand':'#176B52','brand-hover':'#10563F','on-brand':'#FFFFFF','selected':'#E4F2EA','selected-text':'#15583F','control':'#7B8B80','focus':'#225AA4','success':('#186245','#E7F4EC'),'warning':('#895000','#FFF2D8'),'danger':('#B42332','#FCEAEC'),'info':('#225AA4','#E9F1FE')},
 'dark':{'canvas':'#111714','surface':'#19221D','elevated':'#202C24','inset':'#141C17','text':'#EDF3EE','muted':'#ACBCAF','brand':'#8CD8B5','brand-hover':'#AFE7CA','on-brand':'#102519','selected':'#243F30','selected-text':'#BCEBCD','control':'#718678','focus':'#A7CAFF','success':('#A8E2BC','#1C3827'),'warning':('#F5D18F','#3C301A'),'danger':('#FFB2BA','#40232A'),'info':('#B9D5FF','#20334D')}
}
ratios=[]
for theme,t in themes.items():
 pairs=[(fg,bg,t[fg],t[bg],4.5) for fg in ('text','muted') for bg in ('canvas','surface','elevated','inset')]
 pairs += [('on-brand',bg,t['on-brand'],t[bg],4.5) for bg in ('brand','brand-hover')]
 pairs += [('selected-text','selected',t['selected-text'],t['selected'],4.5)]
 pairs += [(name+'-text',name+'-bg',*t[name],4.5) for name in ('success','warning','danger','info')]
 pairs += [(fg,bg,t[fg],t[bg],3) for fg in ('control','focus') for bg in ('canvas','surface','elevated','inset')]
 for fg,bg,a,b,minimum in pairs:
  value=contrast(a,b);ratios.append({'theme':theme,'pair':f'{fg}/{bg}','ratio':round(value,2),'minimum':minimum,'pass':value>=minimum})
  if value<minimum:issues.append(f'{theme} {fg}/{bg}: {value:.2f} below {minimum}')

inventory=json.loads((root/'source-inventory.json').read_text(encoding='utf-8'))
hashes=[]
for source in inventory:
 path=Path(r'C:\Users\ACER\Downloads')/source['file']
 actual=hashlib.sha256(path.read_bytes()).hexdigest()
 ok=actual==source['sha256'];hashes.append({'file':source['file'],'unchanged':ok})
 if not ok:issues.append(f'source changed: {path}')
report={'validated_on':'2026-10-19','markdown_files':len(files),'source_hashes':hashes,'contrast_pairs':ratios,'issues':issues,'scope':'Static document/link/table/theme validation only; runtime verification is documented separately in IMPLEMENTATION.md and IMPORT.md.'}
(root/'validation-report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
print(f'{len(ratios)} contrast pairs; {len(hashes)} source hashes; {len(issues)} issues')
for issue in issues:print(issue)
sys.exit(1 if issues else 0)
