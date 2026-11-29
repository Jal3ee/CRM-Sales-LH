"""Remove replaced code paths after the new implementations typecheck."""
from pathlib import Path
import re
p=Path('src/server/app.ts');text=p.read_text(encoding='utf-8')
text=re.sub(r'  /\* legacy implementation retained only in earlier source versions.*?  \*/\n','',text,flags=re.S)
text=re.sub(r'  /\* previous aggregate implementation.*?  \*/\n','',text,flags=re.S)
p.write_text(text,encoding='utf-8')
p=Path('src/client/records.tsx');text=p.read_text(encoding='utf-8')
if ') : false ? (' in text:
    start=text.index(') : false ? (')
    end=text.index(') : (\n          <>',start)
    text=text[:start]+text[end:]
p.write_text(text,encoding='utf-8')
