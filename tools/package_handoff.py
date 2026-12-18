"""Package selected source only; reject configured secrets and private/runtime data."""
from pathlib import Path
from urllib.parse import urlparse, unquote
from zipfile import ZipFile, ZIP_DEFLATED
import hashlib, json, os

root=Path(__file__).resolve().parents[1]
server_env=Path(os.environ.get('CRM_ENV_FILE',Path.home()/'.config/crm-sales-lh/.env'))
secrets=[]
if server_env.exists():
    values=dict(line.split('=',1) for line in server_env.read_text(encoding='utf-8-sig').splitlines() if '=' in line and not line.startswith('#'))
    for key in ('DATABASE_URL','APP_ENCRYPTION_KEY','GOOGLE_CLIENT_SECRET','BACKUP_ENCRYPTION_KEY'):
        if values.get(key): secrets.append(values[key].encode())
    if values.get('DATABASE_URL'):
        password=urlparse(values['DATABASE_URL']).password
        if password: secrets.append(unquote(password).encode())
if os.environ.get('CRM_INITIAL_PASSWORD_FOR_SCAN'):
    secrets.append(os.environ['CRM_INITIAL_PASSWORD_FOR_SCAN'].encode())

# Implementation-only rewrite scripts are not operator commands or source dependencies.
excluded_tools={'generate_metadata_followup.py','harden_v03.py','migrate_controls.py','polish_v03.py','refactor_v03.py','refine_pipeline_ui.py','update_v03_test_fixtures.py'}
paths=[]
for directory in ('src','db','tools','tests','docs','.github','deploy','public'):
    for file in (root/directory).rglob('*'):
        if file.is_file() and file.suffix.lower() in ('.ts','.tsx','.css','.sql','.py','.ps1','.md','.json','.yml','.yaml','.sh','.service','.timer','.template','.example','.png','.jpg','.jpeg','.svg','.webp','.ico') and '__pycache__' not in file.parts and file.name not in excluded_tools:
            paths.append(file)
for name in ('README.md','package.json','package-lock.json','tsconfig.json','vite.config.ts','tsup.config.ts','render.yaml','playwright.config.ts','index.html','.env.example','.gitignore','.htaccess'):
    paths.append(root/name)
manifest=[]
for file in sorted(set(paths)):
    content=file.read_bytes()
    if any(secret in content for secret in secrets):
        raise SystemExit(f'Refusing archive: configured secret detected in {file.relative_to(root)}')
    manifest.append({'path':file.relative_to(root).as_posix(),'bytes':len(content),'sha256':hashlib.sha256(content).hexdigest()})

output=root/'.local';output.mkdir(exist_ok=True)
archive=output/'CRM-Sales-LH-v0.6-vps-source.zip'
with ZipFile(archive,'w',ZIP_DEFLATED) as package:
    for entry in manifest: package.write(root/entry['path'],entry['path'])
    package.writestr('SOURCE_MANIFEST.json',json.dumps({'version':'0.6.0+opportunity-health','configuredSecretsIncluded':False,'runtimeDataIncluded':False,'files':manifest},indent=2))
with ZipFile(archive) as check:
    assert check.testzip() is None
    assert not any(name.startswith(('.local/','.analysis/','node_modules/','dist/')) or name.endswith(('/.env','.env.local')) for name in check.namelist())
report={'archive':archive.name,'files':len(manifest),'bytes':archive.stat().st_size,'sha256':hashlib.sha256(archive.read_bytes()).hexdigest(),'configuredSecretMatches':0,'runtimeDataIncluded':False}
(output/'archive-report.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
print(json.dumps(report))
