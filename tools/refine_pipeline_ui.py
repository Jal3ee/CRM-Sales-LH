from pathlib import Path
p=Path('src/client/pipeline.tsx');text=p.read_text(encoding='utf-8')
text=text.replace("stages.filter(s=>!['Lost Deal','Rejected'].includes(s)).map",'stages.map')
start=text.index("  if(JSON.stringify(values)!==")
end=text.index("  if(stage==='Deal')",start)
text=text[:start]+"  if(stage==='Deal'&&missingBant({amount:values.amount,data:values}).length===0)record=await api(`/api/v1/record/${r.id}`,{method:'PATCH',body:JSON.stringify({version:r.version,...values})});\n"+text[end:]
text=text.replace('{version:record.version,stage,temperature,reason});complete(changed,stage);','{version:record.version,stage,temperature,reason,bant:values});complete(changed,stage);')
p.write_text(text,encoding='utf-8')
