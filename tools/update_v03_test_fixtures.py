from pathlib import Path
p=Path('tests/integration/app.test.ts');t=p.read_text(encoding='utf-8').replace('source: "Test"','source: "Outbound"')
# Complete BANT in the shared qualified-opportunity fixture; dedicated tests cover missing BANT.
t=t.replace('needs: "Test project scope"','needs: "Test project scope", amount:"10000000.00",authority:"Fixture director",timeline:"November 2026"')
p.write_text(t,encoding='utf-8')
