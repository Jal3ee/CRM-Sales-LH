from pathlib import Path
p=Path('src/client/main.tsx');t=p.read_text(encoding='utf-8-sig').replace('\ufeff','')
if 'function LegacyReportsPage() {' in t:
    start=t.index('function LegacyReportsPage() {');end=t.index('function SecurityPage()',start);t=t[:start]+t[end:]
t=t.replace('createRoot(document.getElementById("root")!).render(<App />);',"const crmRootWindow=window as typeof window & {__crmReactRoot?:ReturnType<typeof createRoot>};\nconst crmRoot=crmRootWindow.__crmReactRoot||createRoot(document.getElementById('root')!);\ncrmRootWindow.__crmReactRoot=crmRoot;\ncrmRoot.render(<App/>);")
t=t.replace('<main id="main-content" tabIndex={-1}>','<main id="main-content" tabIndex={-1}>\n          {user?.accountType===\'intern\'&&<div className="intern-banner" role="status">Akun magang · akses terbatas pada data sendiri · berakhir {date(user.accessExpiresAt,true)}</div>}')
p.write_text(t,encoding='utf-8')
p=Path('tests/e2e/pipeline-live.spec.ts');t=p.read_text(encoding='utf-8')
t=t.replace("await expect(page.getByRole('dialog',{name:/Detail potential/i})).toBeVisible().catch(async()=>{await expect(page.getByRole('button',{name:'Edit',exact:true})).toBeVisible();});","await expect(page.getByRole('button',{name:'Edit',exact:true})).toBeVisible();")
t=t.replace("detail.getByRole('button',{name:/Deal|Won/}).filter({hasText:/Deal|Won/}).first()","detail.getByRole('button',{name:'Setujui deal',exact:true})")
p.write_text(t,encoding='utf-8')
p=Path('src/server/app.ts');t=p.read_text(encoding='utf-8').replace('ORDER BY h.occurred_at DESC,h.id DESC LIMIT 200','ORDER BY h.record_version DESC,h.occurred_at DESC,h.id DESC LIMIT 200');p.write_text(t,encoding='utf-8')
p=Path('src/client/pipeline.tsx');t=p.read_text(encoding='utf-8').replace('const signature=filters.toString(),q=',"const clean=new URLSearchParams(filters);clean.delete('record');clean.delete('page');\n const signature=clean.toString(),q=")
t=t.replace("effective.delete('page');","effective.delete('page');effective.delete('record');")
p.write_text(t,encoding='utf-8')
