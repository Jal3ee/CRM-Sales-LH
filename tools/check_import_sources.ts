import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { homedir } from "node:os";
import { parseImport, importProfiles } from "../src/server/import-parser";
const results = [];
for (const [module, profile] of Object.entries(importProfiles)) {
  const parsed = await parseImport(
    module,
    await readFile(join(homedir(), "Downloads", profile.file)),
  );
  results.push({
    module,
    sheet: parsed.sheet,
    sha256: parsed.sha256,
    rows: parsed.rows.length,
    anchored: parsed.rows.filter(
      (r) => r.company && !r.errors.some((e) => e.includes("Identitas")),
    ).length,
    needsCorrection: parsed.rows.filter((r) => r.errors.length).length,
    templateSkipped: parsed.skipped,
  });
}
await writeFile(
  "docs/crm-sales/import-source-verification.json",
  JSON.stringify(
    {
      checkedAt: new Date().toISOString(),
      readOnly: true,
      formulasExecuted: false,
      results,
    },
    null,
    2,
  ) + "\n",
);
console.log(JSON.stringify(results));
