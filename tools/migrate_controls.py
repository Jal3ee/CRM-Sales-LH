"""One-time component codemod. Native inputs remain only inside the controls boundary."""
from pathlib import Path
for name in ('records.tsx','imports.tsx','admin.tsx','auth.tsx','main.tsx'):
    file=Path('src/client')/name
    text=file.read_text(encoding='utf-8')
    text=text.replace('<select','<Select').replace('</select>','</Select>').replace('<input','<Input')
    text=text.replace('<form ', '<form noValidate ')
    if "from './controls'" not in text:
        text="import { Input,Select } from './controls';\n"+text
    file.write_text(text,encoding='utf-8')
